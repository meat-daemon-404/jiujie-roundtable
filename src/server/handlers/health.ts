import {
  getCloudflareEdgeCache,
  getEdgeStoreKvWriteCount,
  loadWithEdgeStore,
} from "@/lib/cache/edge-store";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { NO_STORE_HEADERS } from "@/lib/http/request-guard";
import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient, getZhihuCacheStats } from "@/lib/zhihu/client";
import { getZhihuOAuthConfig } from "@/lib/zhihu/oauth";
import type { RuntimeContext } from "../runtime";

interface QuotaSummaryItem {
  apiId: string;
  remaining: number;
  total: number;
}

const QUOTA_CACHE_TTL_MS = 60_000;
const QUOTA_ERROR_CACHE_TTL_MS = 15_000;

async function getCachedQuotaSummary(
  zhihu: ReturnType<typeof createZhihuClient>,
  rt: RuntimeContext,
  callerSignal: AbortSignal
): Promise<QuotaSummaryItem[] | null> {
  try {
    const { value } = await loadWithEdgeStore<QuotaSummaryItem[] | null>(
      {
        namespace: "health_quota",
        key: "v1",
        freshTtlMs: QUOTA_CACHE_TTL_MS,
        useKv: false,
        callerSignal,
        rt,
        resolveTtlMs: (val) => (val !== null ? QUOTA_CACHE_TTL_MS : QUOTA_ERROR_CACHE_TTL_MS),
      },
      async (sharedSignal) => {
        try {
          const items = await zhihu.getQuota(
            ["zhihu_search", "hot_list", "question_discovery", "zhida_openai"],
            sharedSignal
          );
          return items.map((q) => ({
            apiId: q.APIID,
            remaining: q.RemainingQuota,
            total: q.TotalQuota,
          }));
        } catch {
          return null;
        }
      }
    );
    return value;
  } catch {
    return null;
  }
}

export async function handleHealth(request: Request, rt: RuntimeContext): Promise<Response> {
  const url = new URL(request.url);
  const includeQuota = url.searchParams.get("quota") === "1";

  if (includeQuota) {
    const rl = checkRequestRateLimit(request, "health-quota", 6, 60_000);
    if (!rl.allowed) {
      return Response.json(
        { error: `配额查询过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(rl.retryAfterSec),
          },
        }
      );
    }
  }

  const zhihu = createZhihuClient(rt);
  const llm = createLlmClient(rt);
  let quotaSummary: QuotaSummaryItem[] | null = null;

  if (includeQuota && zhihu.isConfigured) {
    quotaSummary = await getCachedQuotaSummary(zhihu, rt, request.signal);
  }

  const isCloudflareEdge = Boolean(rt.isEdge || getCloudflareEdgeCache());
  const uptimeSec =
    typeof process !== "undefined" && typeof process.uptime === "function"
      ? Math.round(process.uptime())
      : 0;

  return Response.json(
    {
      ok: true,
      service: "jiujie-roundtable",
      capabilities: {
        zhihuAccessSecret: zhihu.isConfigured,
        zhihuOAuth: Boolean(getZhihuOAuthConfig(rt)),
        llmApi: llm.isConfigured,
        llmFallback: llm.hasFallback,
      },
      cache: {
        ...getZhihuCacheStats(),
        kvBound: Boolean(rt.kv),
        kvWritesToday: getEdgeStoreKvWriteCount(),
      },
      runtime: {
        uptimeSec,
        topology: isCloudflareEdge ? "cloudflare-edge" : "node",
      },
      ...(includeQuota ? { quota: quotaSummary } : {}),
    },
    { headers: NO_STORE_HEADERS }
  );
}
