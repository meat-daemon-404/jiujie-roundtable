import { connection, NextResponse } from "next/server";
import { loadWithEdgeCache, resolveEdgeCacheOrigin } from "@/lib/cache/edge-cache";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/http/request-guard";
import { analyzeDilemma } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafety, checkDilemmaSafetyFields } from "@/lib/roundtable/safety";
import type { DilemmaBreakdown } from "@/lib/roundtable/types";

const ANALYZE_CACHE_FRESH_MS = 60 * 60 * 1000;
const ANALYZE_CACHE_STALE_MS = 2 * 60 * 60 * 1000;

function getBreakdownSafetyFields(breakdown: DilemmaBreakdown): Array<string | undefined> {
  return [
    breakdown.summary,
    ...breakdown.options,
    ...breakdown.searchQueries,
    ...breakdown.followUpQuestions,
    ...(breakdown.shockScenarios ?? []),
    breakdown.userProfile.background,
    ...(breakdown.userProfile.constraints ?? []),
  ];
}

export async function POST(request: Request) {
  await connection();
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
  const rl = checkRequestRateLimit(request, "analyze", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = await readJsonWithLimit<{
    rawInput?: unknown;
    questionUrl?: unknown;
    preferredTopicKind?: unknown;
  }>(request, 16 * 1024);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;
  try {
    const rawInput = typeof body.rawInput === "string" ? body.rawInput.trim() : "";
    const questionUrl = typeof body.questionUrl === "string" ? body.questionUrl.trim() : undefined;
    const preferredTopicKind =
      body.preferredTopicKind === "public_debate" || body.preferredTopicKind === "personal_choice"
        ? body.preferredTopicKind
        : undefined;

    if (rawInput.length < 4) {
      return NextResponse.json(
        { error: "请至少用 4 个字简单描述一下你的纠结，或直接粘贴一条知乎问题链接。" },
        { status: 400 }
      );
    }

    if (rawInput.length > 800) {
      return NextResponse.json(
        { error: "描述请控制在 800 字以内，便于刘看山快速提炼核心分歧。" },
        { status: 400 }
      );
    }

    const safety = checkDilemmaSafety(rawInput);
    if (!safety.safe) {
      return NextResponse.json({
        safe: false,
        safety,
      });
    }

    const normalizedKey = [
      rawInput.toLowerCase().replace(/\s+/g, " "),
      (questionUrl ?? "").toLowerCase(),
      preferredTopicKind ?? "",
    ].join("|");

    const { value: analyzed, cacheStatus } = await loadWithEdgeCache(
      {
        namespace: "analyze_v1",
        key: normalizedKey,
        freshTtlMs: ANALYZE_CACHE_FRESH_MS,
        staleTtlMs: ANALYZE_CACHE_STALE_MS,
        origin: resolveEdgeCacheOrigin(request),
        shouldCache: (res) =>
          res.mode === "llm" && checkDilemmaSafetyFields(getBreakdownSafetyFields(res.breakdown)).safe,
      },
      () =>
        analyzeDilemma(rawInput, questionUrl, preferredTopicKind, {
          signal: request.signal,
        })
    );

    const { breakdown, mode } = analyzed;
    const postSafety = checkDilemmaSafetyFields(getBreakdownSafetyFields(breakdown));
    if (!postSafety.safe) {
      return NextResponse.json({
        safe: false,
        safety: postSafety,
      });
    }
    return NextResponse.json(
      {
        safe: true,
        mode,
        breakdown,
      },
      { headers: { "X-Edge-Cache": cacheStatus } }
    );
  } catch (err) {
    console.error("[/api/roundtable/analyze] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "拆解纠结时发生异常，请稍后重试。" }, { status: 500 });
  }
}
