import { loadWithEdgeStore } from "@/lib/cache/edge-store";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizeBreakdownInput,
} from "@/lib/http/request-guard";
import { conveneRoundtable } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafetyFields } from "@/lib/roundtable/safety";
import { signRoundtableSeats } from "@/lib/roundtable/seat-token";
import { enrichSeatSimilarity } from "@/lib/roundtable/similarity";
import type { DilemmaBreakdown } from "@/lib/roundtable/types";
import type { RuntimeContext } from "../runtime";

const CONVENE_CACHE_FRESH_MS = 30 * 60 * 1000;
const CONVENE_CACHE_STALE_MS = 60 * 60 * 1000;

export function buildConveneCacheKey(breakdown: DilemmaBreakdown, followUpNote: string): string {
  const normFollowUp = followUpNote.trim().toLowerCase().replace(/\s+/g, " ");
  const profileParts = [
    breakdown.userProfile.stage?.trim().toLowerCase() ?? "",
    breakdown.userProfile.background?.trim().toLowerCase() ?? "",
    (breakdown.userProfile.constraints ?? []).map((c) => c.trim().toLowerCase()).join(","),
  ].join(":");

  const baseKey = breakdown.sourceQuestionUrl
    ? `url|${breakdown.sourceQuestionUrl.toLowerCase()}|${breakdown.options.join(",")}|${breakdown.topicKind ?? ""}`
    : [
        breakdown.summary.toLowerCase().replace(/\s+/g, " "),
        breakdown.options.join(",").toLowerCase(),
        breakdown.searchQueries.join(",").toLowerCase(),
        breakdown.topicKind ?? "",
      ].join("|");

  return `${baseKey}|fu:${normFollowUp}|up:${profileParts}`;
}

export async function handleConvene(request: Request, rt: RuntimeContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
  const rl = checkRequestRateLimit(request, "convene", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return Response.json(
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
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;

  try {
    const sanitizedBreakdown = sanitizeBreakdownInput(body.breakdown);
    if (!sanitizedBreakdown) {
      return Response.json({ error: "缺少有效的纠结拆解结构。" }, { status: 400 });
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
      return Response.json(
        { error: safety.guidance || "当前内容触发安全保护提醒，请优先寻求专业支持。", safety },
        { status: 400 }
      );
    }

    if (preferPresetId) {
      const result = await conveneRoundtable(sanitizedBreakdown, followUpNote || undefined, {
        preferPresetId,
        signal: request.signal,
        rt,
      });
      return Response.json(result, { headers: { "X-Edge-Cache": "PRESET" } });
    }

    const cacheKey = buildConveneCacheKey(sanitizedBreakdown, followUpNote);

    const { value: cachedResult, cacheStatus } = await loadWithEdgeStore<
      Awaited<ReturnType<typeof conveneRoundtable>>
    >(
      {
        namespace: "convene_v1",
        key: cacheKey,
        freshTtlMs: CONVENE_CACHE_FRESH_MS,
        staleTtlMs: CONVENE_CACHE_STALE_MS,
        useKv: true,
        callerSignal: request.signal,
        rt,
        shouldCache: (res) => !res.degraded && res.seats.length > 0,
      },
      (sharedSignal) =>
        conveneRoundtable(sanitizedBreakdown, followUpNote || undefined, {
          signal: sharedSignal,
          rt,
        })
    );

    if (cacheStatus === "MISS") {
      return Response.json(cachedResult, { headers: { "X-Edge-Cache": cacheStatus } });
    }

    // Re-score qualitative similarity and issue fresh v2 HMAC for this breakdown
    const enrichedSeats = enrichSeatSimilarity(cachedResult.seats, sanitizedBreakdown, {
      followUpNote: followUpNote || undefined,
      hasUserBackground: true,
    });
    const refreshed = {
      ...cachedResult,
      seats: enrichedSeats,
      seatSignature: await signRoundtableSeats(enrichedSeats, sanitizedBreakdown, undefined, rt),
    };
    return Response.json(refreshed, { headers: { "X-Edge-Cache": cacheStatus } });
  } catch (err) {
    console.error("[/api/roundtable/convene] error:", err instanceof Error ? err.message : err);
    return Response.json({ error: "召集知乎过来人失败，请稍后重试。" }, { status: 500 });
  }
}
