import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { isAllowedZhihuUrl } from "@/lib/roundtable/seat-token";
import { createZhihuClient } from "@/lib/zhihu/client";

const DECISION_HOT_HINT =
  /(要不要|该不该|值不值得|怎么选|二选一|考研|读博|考公|辞职|裸辞|大厂|国企|买房|留学|跳槽|转行|offer)/i;

const TRIVIA_EXCLUDE = /(为什么|是真的吗|怎么回事|啥意思)/i;

const GOSSIP_EXCLUDE =
  /(明星|综艺|演唱会|票房|官宣恋情|离婚瓜|出轨|绯闻|NBA|CBA|欧冠|英超|国足|乒乓球|金牌|电竞战队|LOL|王者荣耀|剧透|大结局|首映|红毯)/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const HOT_LIST_COOLDOWN_MS = 60_000;

interface HotDilemmasCooldownState {
  until: number;
  source: "zhihu_hot_list_empty" | "degraded";
}

const globalForHotDilemmas = globalThis as unknown as {
  __jiujieHotDilemmasCooldown?: HotDilemmasCooldownState;
};

export async function GET(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "hot_dilemmas", 60, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { items: [], source: "rate_limited" },
      { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const zhihu = createZhihuClient();
  if (!zhihu.isConfigured) {
    return NextResponse.json({ items: [], source: "unconfigured" }, { headers: NO_STORE_HEADERS });
  }

  const cooldown = globalForHotDilemmas.__jiujieHotDilemmasCooldown;
  if (cooldown && cooldown.until > Date.now()) {
    return NextResponse.json(
      { items: [], source: cooldown.source },
      { headers: NO_STORE_HEADERS }
    );
  }

  try {
    const data = await zhihu.getHotList(30);
    const rawItems = Array.isArray(data?.Items) ? data.Items : [];
    const allItems = rawItems.filter(
      (item) =>
        Boolean(item) &&
        typeof item.Title === "string" &&
        item.Title.trim().length > 0 &&
        isAllowedZhihuUrl(item.Url)
    );

    const choiceItems = allItems
      .filter(
        (item) =>
          DECISION_HOT_HINT.test(item.Title) &&
          !TRIVIA_EXCLUDE.test(item.Title) &&
          !GOSSIP_EXCLUDE.test(`${item.Title} ${item.Summary ?? ""}`)
      )
      .slice(0, 2)
      .map((item) => ({
        title: item.Title,
        url: item.Url,
        summary: typeof item.Summary === "string" ? item.Summary : "",
        kind: "choice" as const,
      }));

    const seenUrls = new Set(choiceItems.map((i) => i.url));
    const debateItems = allItems
      .filter(
        (item) =>
          !seenUrls.has(item.Url) &&
          !GOSSIP_EXCLUDE.test(`${item.Title} ${item.Summary ?? ""}`) &&
          item.Title.length >= 8
      )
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
      return NextResponse.json(
        { items: [], source: "zhihu_hot_list_empty" },
        { headers: NO_STORE_HEADERS }
      );
    }

    delete globalForHotDilemmas.__jiujieHotDilemmasCooldown;
    return NextResponse.json(
      {
        items,
        source: "zhihu_hot_list",
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
        },
      }
    );
  } catch (err) {
    globalForHotDilemmas.__jiujieHotDilemmasCooldown = {
      until: Date.now() + HOT_LIST_COOLDOWN_MS,
      source: "degraded",
    };
    console.error("[/api/hot-dilemmas] degraded:", err instanceof Error ? err.message : err);
    return NextResponse.json({ items: [], source: "degraded" }, { headers: NO_STORE_HEADERS });
  }
}
