import { connection, NextResponse } from "next/server";
import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient, getZhihuCacheStats } from "@/lib/zhihu/client";

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const includeQuota = url.searchParams.get("quota") === "1";

  const zhihu = createZhihuClient();
  const llm = createLlmClient();
  let quotaSummary: Array<{
    apiId: string;
    remaining: number;
    total: number;
  }> | null = null;

  if (includeQuota && zhihu.isConfigured) {
    try {
      const items = await zhihu.getQuota([
        "zhihu_search",
        "hot_list",
        "question_discovery",
        "zhida_openai",
      ]);
      quotaSummary = items.map((q) => ({
        apiId: q.APIID,
        remaining: q.RemainingQuota,
        total: q.TotalQuota,
      }));
    } catch {
      quotaSummary = null;
    }
  }

  return NextResponse.json({
    ok: true,
    service: "jiujie-roundtable",
    capabilities: {
      zhihuAccessSecret: zhihu.isConfigured,
      zhihuOAuth: Boolean(
        process.env.ZHIHU_OAUTH_APP_ID?.trim() && process.env.ZHIHU_OAUTH_APP_KEY?.trim()
      ),
      llmApi: llm.isConfigured,
      llmFallback: llm.hasFallback,
    },
    cache: getZhihuCacheStats(),
    runtime: {
      uptimeSec: Math.round(process.uptime()),
      topology: "single-node-recommended",
    },
    ...(includeQuota ? { quota: quotaSummary } : {}),
  });
}
