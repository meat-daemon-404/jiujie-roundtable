import { connection, NextResponse } from "next/server";
import { loadWithEdgeCache, resolveEdgeCacheOrigin } from "@/lib/cache/edge-cache";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizeBreakdownInput,
} from "@/lib/http/request-guard";
import { conveneRoundtable } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafetyFields } from "@/lib/roundtable/safety";
import { signRoundtableSeats } from "@/lib/roundtable/seat-token";
import { saveServerRoundtableSession } from "@/lib/roundtable/session-store";
import { enrichSeatSimilarity } from "@/lib/roundtable/similarity";

const CONVENE_CACHE_FRESH_MS = 30 * 60 * 1000;
const CONVENE_CACHE_STALE_MS = 60 * 60 * 1000;

export async function POST(request: Request) {
  await connection();
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
  const rl = checkRequestRateLimit(request, "convene", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `召集过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = await readJsonWithLimit<{
    breakdown?: unknown;
    followUpNote?: unknown;
    preferPresetId?: unknown;
  }>(request, 32 * 1024);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;

  try {
    const sanitizedBreakdown = sanitizeBreakdownInput(body.breakdown);
    if (!sanitizedBreakdown) {
      return NextResponse.json({ error: "缺少有效的纠结拆解结构。" }, { status: 400 });
    }

    const followUpNote =
      typeof body.followUpNote === "string" ? body.followUpNote.trim().slice(0, 400) : "";
    const preferPresetId =
      typeof body.preferPresetId === "string" ? body.preferPresetId.trim().slice(0, 64) : undefined;

    const safety = checkDilemmaSafetyFields([
      sanitizedBreakdown.rawInput,
      sanitizedBreakdown.summary,
      followUpNote,
      ...sanitizedBreakdown.options,
      ...sanitizedBreakdown.searchQueries,
      sanitizedBreakdown.userProfile.background,
      ...(sanitizedBreakdown.userProfile.constraints ?? []),
    ]);
    if (!safety.safe) {
      return NextResponse.json(
        { error: safety.guidance || "当前内容触发安全保护提醒，请优先寻求专业支持。", safety },
        { status: 400 }
      );
    }

    if (preferPresetId) {
      const result = await conveneRoundtable(sanitizedBreakdown, followUpNote || undefined, {
        preferPresetId,
        signal: request.signal,
      });
      return NextResponse.json(result, { headers: { "X-Edge-Cache": "PRESET" } });
    }

    const cacheKey = sanitizedBreakdown.sourceQuestionUrl
      ? `url|${sanitizedBreakdown.sourceQuestionUrl.toLowerCase()}|${sanitizedBreakdown.options.join(",")}|${sanitizedBreakdown.topicKind ?? ""}`
      : [
          sanitizedBreakdown.summary.toLowerCase().replace(/\s+/g, " "),
          sanitizedBreakdown.options.join(",").toLowerCase(),
          sanitizedBreakdown.searchQueries.join(",").toLowerCase(),
          sanitizedBreakdown.topicKind ?? "",
        ].join("|");

    const { value: cachedResult, cacheStatus } = await loadWithEdgeCache(
      {
        namespace: "convene_v1",
        key: cacheKey,
        freshTtlMs: CONVENE_CACHE_FRESH_MS,
        staleTtlMs: CONVENE_CACHE_STALE_MS,
        origin: resolveEdgeCacheOrigin(request),
        shouldCache: (res) => !res.degraded && res.seats.length > 0,
      },
      () =>
        conveneRoundtable(sanitizedBreakdown, followUpNote || undefined, {
          signal: request.signal,
        })
    );

    if (cacheStatus === "MISS") {
      return NextResponse.json(cachedResult, { headers: { "X-Edge-Cache": cacheStatus } });
    }

    // Re-score qualitative similarity for this user's followUpNote and issue fresh v2 HMAC + session in <1ms
    const enrichedSeats = enrichSeatSimilarity(cachedResult.seats, sanitizedBreakdown, {
      followUpNote: followUpNote || undefined,
      hasUserBackground: true,
    });
    const refreshed = {
      ...cachedResult,
      seats: enrichedSeats,
      seatSignature: signRoundtableSeats(enrichedSeats, sanitizedBreakdown),
      sessionId: saveServerRoundtableSession(enrichedSeats, sanitizedBreakdown),
    };
    return NextResponse.json(refreshed, { headers: { "X-Edge-Cache": cacheStatus } });
  } catch (err) {
    console.error("[/api/roundtable/convene] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "召集知乎过来人失败，请稍后重试。" }, { status: 500 });
  }
}
