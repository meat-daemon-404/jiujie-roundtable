import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { NO_STORE_HEADERS } from "@/lib/http/request-guard";
import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient, getZhihuCacheStats } from "@/lib/zhihu/client";
import { getZhihuOAuthConfig } from "@/lib/zhihu/oauth";

interface QuotaSummaryItem {
  apiId: string;
  remaining: number;
  total: number;
}

const QUOTA_CACHE_TTL_MS = 60_000;
const QUOTA_ERROR_CACHE_TTL_MS = 15_000;

interface HealthQuotaState {
  quotaCache: { value: QuotaSummaryItem[] | null; expiresAt: number } | null;
  inFlightQuotaFetch: Promise<QuotaSummaryItem[] | null> | null;
}

const globalForHealth = globalThis as unknown as {
  __jiujieHealthQuotaState?: HealthQuotaState;
};

function getHealthQuotaState(): HealthQuotaState {
  if (!globalForHealth.__jiujieHealthQuotaState) {
    globalForHealth.__jiujieHealthQuotaState = {
      quotaCache: null,
      inFlightQuotaFetch: null,
    };
  }
  return globalForHealth.__jiujieHealthQuotaState;
}

async function getCachedQuotaSummary(
  zhihu: ReturnType<typeof createZhihuClient>
): Promise<QuotaSummaryItem[] | null> {
  const state = getHealthQuotaState();
  const now = Date.now();
  if (state.quotaCache && state.quotaCache.expiresAt > now) {
    return state.quotaCache.value;
  }

  if (state.inFlightQuotaFetch) {
    return state.inFlightQuotaFetch;
  }

  state.inFlightQuotaFetch = (async () => {
    try {
      const items = await zhihu.getQuota([
        "zhihu_search",
        "hot_list",
        "question_discovery",
        "zhida_openai",
      ]);
      const summary = items.map((q) => ({
        apiId: q.APIID,
        remaining: q.RemainingQuota,
        total: q.TotalQuota,
      }));
      state.quotaCache = { value: summary, expiresAt: Date.now() + QUOTA_CACHE_TTL_MS };
      return summary;
    } catch {
      state.quotaCache = { value: null, expiresAt: Date.now() + QUOTA_ERROR_CACHE_TTL_MS };
      return null;
    } finally {
      state.inFlightQuotaFetch = null;
    }
  })();

  return state.inFlightQuotaFetch;
}

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const includeQuota = url.searchParams.get("quota") === "1";

  if (includeQuota) {
    const rl = checkRequestRateLimit(request, "health-quota", 6, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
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

  const zhihu = createZhihuClient();
  const llm = createLlmClient();
  let quotaSummary: QuotaSummaryItem[] | null = null;

  if (includeQuota && zhihu.isConfigured) {
    quotaSummary = await getCachedQuotaSummary(zhihu);
  }

  return NextResponse.json(
    {
      ok: true,
      service: "jiujie-roundtable",
      capabilities: {
        zhihuAccessSecret: zhihu.isConfigured,
        zhihuOAuth: Boolean(getZhihuOAuthConfig()),
        llmApi: llm.isConfigured,
        llmFallback: llm.hasFallback,
      },
      cache: getZhihuCacheStats(),
      runtime: {
        uptimeSec: Math.round(process.uptime()),
        topology: "single-node-recommended",
      },
      ...(includeQuota ? { quota: quotaSummary } : {}),
    },
    { headers: NO_STORE_HEADERS }
  );
}
