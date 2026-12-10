import { loadWithEdgeStore } from "@/lib/cache/edge-store";
import { createZhihuClient } from "@/lib/zhihu/client";
import type { ZhihuSearchItem } from "@/lib/zhihu/types";
import type { RuntimeContext } from "@/server/runtime";
import { getPresetById, STARTER_DILEMMAS } from "../presets";
import { checkDilemmaSafety, checkDilemmaSafetyFields } from "../safety";
import { signRoundtableSeats } from "../seat-token";
import { enrichSeatSimilarity } from "../similarity";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  RoundtableSeat,
  SafetyCheckResult,
  SourceReference,
} from "../types";
import { extractZhihuQuestionUrl, stripZhihuUrls } from "../url";
import { analyzeDilemma } from "./analyze";
import { conveneRoundtable } from "./convene";
import {
  buildEvidenceAudit,
  heuristicBreakdown,
  type RoundtableStreamEvent,
} from "./shared";
import { streamRoundtableTurns } from "./turn";

const ANALYZE_CACHE_FRESH_MS = 60 * 60 * 1000;
const ANALYZE_CACHE_STALE_MS = 2 * 60 * 60 * 1000;
const CONVENE_CACHE_FRESH_MS = 30 * 60 * 1000;
const CONVENE_CACHE_STALE_MS = 60 * 60 * 1000;

export type OpenStreamEvent =
  | { type: "safety_block"; safety: SafetyCheckResult }
  | {
      type: "breakdown_ready";
      breakdown: DilemmaBreakdown;
      mode: "llm" | "heuristic" | "preset";
      edgeCache: string;
    }
  | {
      type: "seats_ready";
      seats: RoundtableSeat[];
      sources: SourceReference[];
      seatSignature: string;
      evidenceAudit: EvidenceAudit;
      mode: string;
      degraded: boolean;
      degradedReason?: string;
      fallbackTopicMismatch?: boolean;
    }
  | Exclude<RoundtableStreamEvent, { type: "done" | "safety_block" | "error" }>
  | { type: "done"; roundIndex: number; mode?: "llm" | "heuristic" }
  | { type: "error"; message: string };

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

function buildConveneCacheKey(breakdown: DilemmaBreakdown, followUpNote: string): string {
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

/**
 * Fused single-stream SSE DAG (`POST /api/roundtable/open`):
 * - t=0ms: safety check -> preset 0ms fast-path OR parallel `[analyzeDilemma, speculative zhihuSearch]`
 * - t~1.2s: emit `breakdown_ready`
 * - t~2.0s: convene 4 seats (reusing speculative search pool) + v2 HMAC -> emit `seats_ready`
 * - t~2.0s+: launch Host + Seat 0 + Seat 1 concurrently -> yield turn events -> emit `done`
 */
export async function* streamOpenRoundtable(input: {
  rawInput: string;
  questionUrl?: string;
  preferredTopicKind?: "personal_choice" | "public_debate";
  followUpNote?: string;
  preferPresetId?: string;
  toneMode?: "calm" | "warm_night";
  rt?: RuntimeContext;
  signal?: AbortSignal;
}): AsyncGenerator<OpenStreamEvent, void, unknown> {
  const {
    questionUrl,
    preferredTopicKind,
    preferPresetId,
    toneMode,
    rt,
    signal,
  } = input;
  const rawInput = input.rawInput.trim();
  const followUpNote = input.followUpNote?.trim().slice(0, 400) || "";

  if (signal?.aborted) return;

  // 1. Pre-flight safety gate (<1ms)
  const preSafety = followUpNote
    ? checkDilemmaSafetyFields([rawInput, followUpNote])
    : checkDilemmaSafety(rawInput);
  if (!preSafety.safe) {
    yield { type: "safety_block", safety: preSafety };
    return;
  }

  const detectedUrl =
    (questionUrl ? extractZhihuQuestionUrl(questionUrl) : null) ??
    extractZhihuQuestionUrl(rawInput);

  // 2. Preset 0ms fast-path (explicit preferPresetId or exact starter prompt/title match)
  let matchedPreset = preferPresetId ? getPresetById(preferPresetId) : undefined;
  if (!matchedPreset && !detectedUrl) {
    const starter = STARTER_DILEMMAS.find(
      (s) => s.prompt.trim() === rawInput || s.title.trim() === rawInput
    );
    if (starter) {
      const candidate = getPresetById(starter.id);
      if (
        candidate &&
        (!preferredTopicKind ||
          (candidate.breakdown.topicKind ?? "personal_choice") === preferredTopicKind)
      ) {
        matchedPreset = candidate;
      }
    }
  }

  if (matchedPreset && matchedPreset.isRealZhihuPack && matchedPreset.seats.length > 0) {
    const breakdown: DilemmaBreakdown = {
      ...structuredClone(matchedPreset.breakdown),
      rawInput,
    };
    yield {
      type: "breakdown_ready",
      breakdown,
      mode: "preset",
      edgeCache: "PRESET",
    };

    if (signal?.aborted) return;

    const enrichedSeats = enrichSeatSimilarity(matchedPreset.seats, breakdown, {
      followUpNote: followUpNote || undefined,
      hasUserBackground: Boolean(followUpNote),
    });
    const sources: SourceReference[] = enrichedSeats.flatMap((s) =>
      s.experiences.map((e) => e.source)
    );
    const evidenceAudit: EvidenceAudit =
      matchedPreset.evidenceAudit ??
      buildEvidenceAudit(enrichedSeats, sources.length, 0, sources.length);
    const seatSignature = await signRoundtableSeats(enrichedSeats, breakdown, undefined, rt);

    yield {
      type: "seats_ready",
      seats: enrichedSeats,
      sources,
      seatSignature,
      evidenceAudit,
      mode: "preset_instant",
      degraded: false,
    };

    if (signal?.aborted) return;

    let turnMode: "llm" | "heuristic" = "heuristic";
    for await (const ev of streamRoundtableTurns({
      breakdown,
      seats: enrichedSeats,
      history: [],
      userContext: followUpNote || undefined,
      roundIndex: 0,
      mode: "normal",
      parallelOpeningSeats: true,
      toneMode,
      rt,
      signal,
    })) {
      if (signal?.aborted) return;
      if (ev.type === "done") {
        turnMode = ev.mode;
        continue;
      }
      if (ev.type === "safety_block") {
        yield ev;
        return;
      }
      if (ev.type === "error") {
        yield ev;
        return;
      }
      yield ev;
    }

    yield { type: "done", roundIndex: 0, mode: turnMode };
    return;
  }

  // 3. Cold-start fused DAG: launch speculative Zhihu search in parallel with analyzeDilemma
  const zhihu = createZhihuClient(rt);
  const speculativeQueries: string[] = [];
  let speculativeSearchPromise: Promise<ZhihuSearchItem[]> | null = null;

  if (zhihu.isConfigured && !detectedUrl) {
    const textForHeuristic = stripZhihuUrls(rawInput) || rawInput;
    const quickHeuristic = heuristicBreakdown(textForHeuristic);
    const firstQuery = quickHeuristic.searchQueries[0]?.trim();
    if (firstQuery && firstQuery.length >= 3) {
      speculativeQueries.push(firstQuery);
      speculativeSearchPromise = zhihu
        .zhihuSearch(firstQuery, 10, signal)
        .then((res) => (Array.isArray(res?.Items) ? res.Items : []))
        .catch(() => []);
    }
  }

  const analyzeKey = [
    rawInput.toLowerCase().replace(/\s+/g, " "),
    (questionUrl ?? "").toLowerCase(),
    preferredTopicKind ?? "",
  ].join("|");

  const { value: analyzed, cacheStatus: analyzeCacheStatus } = await loadWithEdgeStore<
    Awaited<ReturnType<typeof analyzeDilemma>>
  >(
    {
      namespace: "analyze_v1",
      key: analyzeKey,
      freshTtlMs: ANALYZE_CACHE_FRESH_MS,
      staleTtlMs: ANALYZE_CACHE_STALE_MS,
      useKv: true,
      callerSignal: signal,
      rt,
      shouldCache: (res) =>
        res.mode === "llm" &&
        checkDilemmaSafetyFields(getBreakdownSafetyFields(res.breakdown)).safe,
    },
    (sharedSignal) =>
      analyzeDilemma(rawInput, questionUrl, preferredTopicKind, {
        signal: sharedSignal,
        rt,
      })
  );

  if (signal?.aborted) return;

  const { breakdown, mode: analyzeMode } = analyzed;
  const postSafety = checkDilemmaSafetyFields(getBreakdownSafetyFields(breakdown));
  if (!postSafety.safe) {
    yield { type: "safety_block", safety: postSafety };
    return;
  }

  yield {
    type: "breakdown_ready",
    breakdown,
    mode: analyzeMode,
    edgeCache: analyzeCacheStatus,
  };

  if (signal?.aborted) return;

  // 4. Convene 4 seats (reusing speculative Zhihu search pool + EdgeStore cache)
  const preFetchedSearchItems = speculativeSearchPromise
    ? await speculativeSearchPromise
    : [];

  if (signal?.aborted) return;

  const conveneKey = buildConveneCacheKey(breakdown, followUpNote);
  const { value: convened, cacheStatus: conveneCacheStatus } = await loadWithEdgeStore<
    Awaited<ReturnType<typeof conveneRoundtable>>
  >(
    {
      namespace: "convene_v1",
      key: conveneKey,
      freshTtlMs: CONVENE_CACHE_FRESH_MS,
      staleTtlMs: CONVENE_CACHE_STALE_MS,
      useKv: true,
      callerSignal: signal,
      rt,
      shouldCache: (res) => !res.degraded && res.seats.length > 0,
    },
    (sharedSignal) =>
      conveneRoundtable(breakdown, followUpNote || undefined, {
        signal: sharedSignal,
        rt,
        ...(preFetchedSearchItems.length > 0
          ? { preFetchedSearchItems, preFetchedQueries: speculativeQueries }
          : {}),
      })
  );

  if (signal?.aborted) return;

  let finalSeats = convened.seats;
  let finalSignature = convened.seatSignature;
  if (conveneCacheStatus !== "MISS") {
    finalSeats = enrichSeatSimilarity(convened.seats, breakdown, {
      followUpNote: followUpNote || undefined,
      hasUserBackground: true,
    });
    finalSignature = await signRoundtableSeats(finalSeats, breakdown, undefined, rt);
  }

  yield {
    type: "seats_ready",
    seats: finalSeats,
    sources: convened.sources,
    seatSignature: finalSignature,
    evidenceAudit: convened.evidenceAudit,
    mode: convened.mode,
    degraded: convened.degraded,
    ...(convened.degradedReason ? { degradedReason: convened.degradedReason } : {}),
    ...(convened.fallbackTopicMismatch
      ? { fallbackTopicMismatch: convened.fallbackTopicMismatch }
      : {}),
  };

  if (signal?.aborted) return;

  // 5. Stream opening turns (Host + Seat 0 + Seat 1 launched concurrently!)
  let turnMode: "llm" | "heuristic" = "heuristic";
  for await (const ev of streamRoundtableTurns({
    breakdown,
    seats: finalSeats,
    history: [],
    userContext: followUpNote || undefined,
    roundIndex: 0,
    mode: "normal",
    parallelOpeningSeats: true,
    toneMode,
    rt,
    signal,
  })) {
    if (signal?.aborted) return;
    if (ev.type === "done") {
      turnMode = ev.mode;
      continue;
    }
    if (ev.type === "safety_block") {
      yield ev;
      return;
    }
    if (ev.type === "error") {
      yield ev;
      return;
    }
    yield ev;
  }

  yield { type: "done", roundIndex: 0, mode: turnMode };
}
