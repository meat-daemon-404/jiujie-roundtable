import { loadWithEdgeStore } from "@/lib/cache/edge-store";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { isAllowedZhihuUrl } from "@/lib/roundtable/url";
import { createZhihuClient, ZhihuApiError } from "@/lib/zhihu/client";
import type { RuntimeContext } from "../runtime";

const DECISION_HOT_HINT =
  /(要不要|该不该|值不值得|怎么选|二选一|考研|读博|考公|辞职|裸辞|大厂|国企|买房|留学|跳槽|转行|offer)/i;

const TRIVIA_AND_NEWS_EXCLUDE =
  /(为什么|是真的吗|怎么回事|啥意思|航展|枪械|武器|导弹|战机|军演|地震|天气预报|气温|高温|降温|台风|首飞|火箭|去世|遇难|通报|辟谣|被查|落马|进球|夺冠|比分|票房|上映|官宣|预告)/i;

const GOSSIP_EXCLUDE =
  /(明星|综艺|演唱会|官宣恋情|离婚瓜|出轨|绯闻|NBA|CBA|欧冠|英超|国足|乒乓球|金牌|电竞战队|LOL|王者荣耀|剧透|大结局|首映|红毯)/i;

const DEBATE_PRIORITY_HINT =
  /(如何看待|怎么看|必然|选择|职场|工作|就业|教育|生活|经营|模式|年轻人|父母|婚|房|行业|AI|人工智能)/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const HOT_LIST_COOLDOWN_MS = 60_000;
const HOT_LIST_QUOTA_COOLDOWN_MS = 30 * 60_000;
const HOT_EDGE_NAMESPACE = "hot_dilemmas";
const HOT_EDGE_KEY = "v3";
const HOT_FRESH_TTL_MS = 3600 * 1000;
const HOT_STALE_TTL_MS = 23 * 3600 * 1000;
const HOT_ERROR_STALE_MS = 24 * 3600 * 1000;
const PUBLIC_HOT_CACHE_HEADER = "public, s-maxage=3600, stale-while-revalidate=7200";

interface HotDilemmaPayload {
  items: Array<{
    title: string;
    url: string;
    summary: string;
    kind: "choice" | "debate";
  }>;
  source: string;
}

interface HotDilemmasCooldownState {
  until: number;
  source: "zhihu_hot_list_empty" | "degraded";
}

const globalForHotDilemmas = globalThis as unknown as {
  __jiujieHotDilemmasCooldown?: HotDilemmasCooldownState;
};

async function fetchLiveHotDilemmas(
  zhihu: ReturnType<typeof createZhihuClient>,
  signal?: AbortSignal
): Promise<HotDilemmaPayload> {
  const data = await zhihu.getHotList(30, signal);
  const rawItems = Array.isArray(data?.Items) ? data.Items : [];
  const allItems = rawItems.filter(
    (item) =>
      Boolean(item) &&
      typeof item.Title === "string" &&
      item.Title.trim().length > 0 &&
      isAllowedZhihuUrl(item.Url)
  );

  const isEligibleHotTopic = (item: { Title: string; Summary?: string }) =>
    !TRIVIA_AND_NEWS_EXCLUDE.test(item.Title) &&
    !GOSSIP_EXCLUDE.test(`${item.Title} ${item.Summary ?? ""}`);

  const choiceItems = allItems
    .filter((item) => DECISION_HOT_HINT.test(item.Title) && isEligibleHotTopic(item))
    .slice(0, 2)
    .map((item) => ({
      title: item.Title,
      url: item.Url,
      summary: typeof item.Summary === "string" ? item.Summary : "",
      kind: "choice" as const,
    }));

  const seenUrls = new Set(choiceItems.map((i) => i.url));
  const debateCandidates = allItems.filter(
    (item) => !seenUrls.has(item.Url) && isEligibleHotTopic(item) && item.Title.length >= 8
  );
  debateCandidates.sort(
    (a, b) => Number(DEBATE_PRIORITY_HINT.test(b.Title)) - Number(DEBATE_PRIORITY_HINT.test(a.Title))
  );
  const debateItems = debateCandidates
    .slice(0, Math.max(0, 4 - choiceItems.length))
    .map((item) => ({
      title: item.Title,
      url: item.Url,
      summary: typeof item.Summary === "string" ? item.Summary : "",
      kind: "debate" as const,
    }));

  const items = [...choiceItems, ...debateItems].slice(0, 4);
  if (items.length === 0) {
    globalForHotDilemmas.__jiujieHotDilemmasCooldown = {
      until: Date.now() + HOT_LIST_COOLDOWN_MS,
      source: "zhihu_hot_list_empty",
    };
    return { items: [], source: "zhihu_hot_list_empty" };
  }

  delete globalForHotDilemmas.__jiujieHotDilemmasCooldown;
  return {
    items,
    source: "zhihu_hot_list",
  };
}

export async function handleHotDilemmas(request: Request, rt: RuntimeContext): Promise<Response> {
  const zhihu = createZhihuClient(rt);
  if (!zhihu.isConfigured) {
    return Response.json({ items: [], source: "unconfigured" }, { headers: NO_STORE_HEADERS });
  }

  let loaderAttempted = false;
  try {
    const { value, cacheStatus } = await loadWithEdgeStore<HotDilemmaPayload>(
      {
        namespace: HOT_EDGE_NAMESPACE,
        key: HOT_EDGE_KEY,
        freshTtlMs: HOT_FRESH_TTL_MS,
        staleTtlMs: HOT_STALE_TTL_MS,
        errorStaleTtlMs: HOT_ERROR_STALE_MS,
        useKv: true,
        callerSignal: request.signal,
        rt,
        shouldCache: (payload) => Array.isArray(payload.items) && payload.items.length > 0,
      },
      async (sharedSignal) => {
        loaderAttempted = true;
        // Rate-limit only uncached live fetches
        const rl = checkRequestRateLimit(request, "hot_dilemmas", 60, 10 * 60 * 1000);
        if (!rl.allowed) {
          throw Object.assign(new Error("RATE_LIMITED"), { retryAfterSec: rl.retryAfterSec });
        }
        const cooldown = globalForHotDilemmas.__jiujieHotDilemmasCooldown;
        if (cooldown && cooldown.until > Date.now()) {
          return { items: [], source: cooldown.source };
        }
        return fetchLiveHotDilemmas(zhihu, sharedSignal);
      }
    );

    if (value.items.length === 0) {
      return Response.json(value, { headers: NO_STORE_HEADERS });
    }

    return Response.json(value, {
      headers: {
        "Cache-Control": PUBLIC_HOT_CACHE_HEADER,
        "X-Edge-Cache": cacheStatus,
      },
    });
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === "RATE_LIMITED" &&
      "retryAfterSec" in err
    ) {
      return Response.json(
        { items: [], source: "rate_limited" },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String((err as { retryAfterSec: number }).retryAfterSec),
          },
        }
      );
    }

    if (loaderAttempted) {
      const isQuotaExceeded = err instanceof ZhihuApiError && err.code === 30002;
      globalForHotDilemmas.__jiujieHotDilemmasCooldown = {
        until: Date.now() + (isQuotaExceeded ? HOT_LIST_QUOTA_COOLDOWN_MS : HOT_LIST_COOLDOWN_MS),
        source: "degraded",
      };
    }
    console.error("[/api/hot-dilemmas] degraded:", err instanceof Error ? err.message : err);
    return Response.json({ items: [], source: "degraded" }, { headers: NO_STORE_HEADERS });
  }
}
