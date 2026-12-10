"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { toast } from "@/components/ToastHost";
import type { DraftRestoreSignal } from "@/components/minutes/MinutesComposer";
import {
  classifyShockReaction,
  pickClashSeatIndices,
  type SeatShockTag,
} from "./bias-mirror";
import { CITATION_SPLIT } from "./constants";
import {
  getLoadedPresetById,
  isKnownStarterId,
  loadPresetById,
  STARTER_DILEMMAS,
} from "./presets-meta";
import type { RoundtableState } from "./roundtable-reducer";
import { enrichSeatSimilarity } from "./similarity";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "./types";
import { extractZhihuQuestionUrl } from "./url";
import { formatUserProfileSummary, getUserProfileSnapshot } from "./user-profile";
import {
  executeRoundtableOpenStream,
  executeRoundtableTurnStream,
  type TurnStreamPayload,
} from "./useRoundtableStream";
import {
  createTimedFetchSignal,
  isTimeoutAbortError,
  type UseSessionStoreReturn,
} from "./useSessionStore";

export interface OpenStarterOptions {
  preserveContext?: boolean;
  initialLeaningValue?: number;
  initialShock?: {
    id: string;
    title: string;
    prompt: string;
  };
}

export interface NextTurnMeta {
  shockTitle?: string | null;
  clashPair?: { fromIdx: number; toIdx: number; label?: string } | null;
  displayContent?: string;
  onSeatTurnDone?: (turn: RoundtableTurn) => void;
  source?: "composer" | "chip" | "action";
  toneMode?: "calm" | "warm_night";
}

const ANALYZE_TIMEOUT_MS = 20_000;
const CONVENE_TIMEOUT_MS = 25_000;
const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
const CLIENT_CACHE_MAX_ENTRIES = 16;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const analyzeClientCache = new Map<string, CacheEntry<DilemmaBreakdown>>();
const conveneClientCache = new Map<string, CacheEntry<Record<string, unknown>>>();

function readClientCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  map.delete(key);
  map.set(key, entry);
  return entry.value;
}

function writeClientCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= CLIENT_CACHE_MAX_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, value });
}

function buildAnalyzeCacheKey(
  rawInput: string,
  questionUrl?: string,
  preferredTopicKind?: string
): string {
  return `${preferredTopicKind ?? ""}|${questionUrl ?? ""}|${rawInput.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function buildConveneCacheKey(bd: DilemmaBreakdown, preferPresetId?: string): string {
  return `${preferPresetId ?? ""}|${bd.sourceQuestionUrl ?? ""}|${bd.summary.trim().toLowerCase()}|${bd.options.join(",")}`;
}

export interface UseTurnEngineDeps {
  store: UseSessionStoreReturn;
  voiceModeRef: MutableRefObject<boolean>;
  voiceEnqueueRef: MutableRefObject<
    (item: { turnId: string; speakerType: "host" | "seat"; seatIndex?: number; text: string }) => void
  >;
  voiceStopRef: MutableRefObject<() => void>;
  toneModeRef?: MutableRefObject<"calm" | "warm_night" | undefined>;
  spokenSeatIds: ReadonlySet<string>;
  biasNudgeKey: string | null;
}

export function useTurnEngine({
  store,
  voiceModeRef,
  voiceEnqueueRef,
  voiceStopRef,
  toneModeRef,
  spokenSeatIds,
  biasNudgeKey,
}: UseTurnEngineDeps) {
  const {
    state,
    dispatch,
    refs,
    isBusy,
    activePresetAuthId,
    beginNewSessionEpoch,
    setAnalyzeAbort,
    clearAnalyzeAbortIf,
    setConveneAbort,
    clearConveneAbortIf,
    abortStreamNow,
    syncUserContextRef,
    syncLeaningRef,
    nextUserTurnId,
    bindOpenStarter,
    bindInterruptStream,
  } = store;
  const {
    rawInput,
    selectedStarterId,
    breakdown,
    seats,
    seatSignature,
    serverSessionId,
    turns,
    roundIndex,
    userFollowUp,
    targetSeatId,
    leaning,
  } = state;

  const [draftRestore, setDraftRestore] = useState<DraftRestoreSignal | null>(null);
  const draftRestoreSeqRef = useRef(0);

  const emitDraftRestore = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    draftRestoreSeqRef.current += 1;
    setDraftRestore({ seq: draftRestoreSeqRef.current, text: trimmed });
  }, []);

  const handleInterruptStream = () => {
    abortStreamNow();
    voiceStopRef.current();
    dispatch({ type: "STREAM_END" });
    toast("已暂停当前发言，可随时插话追问");
    refs.followUpInputRef.current?.focus();
  };

  useEffect(() => {
    bindInterruptStream(handleInterruptStream);
  });

  const consumeTurnStream = (
    payload: TurnStreamPayload,
    baseTurns: RoundtableTurn[],
    expectedEpoch: number,
    callbacks?: {
      onAssistantTurn?: () => void;
      onSeatTurnDone?: (turn: RoundtableTurn) => void;
    }
  ) =>
    executeRoundtableTurnStream(payload, baseTurns, expectedEpoch, {
      dispatch,
      sessionEpochRef: refs.sessionEpochRef,
      streamAbortRef: refs.streamAbortRef,
      userContextRef: refs.userContextRef,
      voiceModeRef,
      voiceEnqueue: (item) => voiceEnqueueRef.current(item),
      voiceStop: () => voiceStopRef.current(),
      onAssistantTurn: callbacks?.onAssistantTurn,
      onSeatTurnDone: callbacks?.onSeatTurnDone,
    });

  const runConveneAndStream = async (
    bd: DilemmaBreakdown,
    opts?: {
      preferPresetId?: string;
      initialLeaning?: UserLeaningSnapshot;
      epoch?: number;
      bypassCache?: boolean;
    }
  ) => {
    const epoch = opts?.epoch ?? beginNewSessionEpoch();
    const controller = new AbortController();
    setConveneAbort(controller);

    dispatch({ type: "START_CONVENING" });
    const timed = createTimedFetchSignal(controller, CONVENE_TIMEOUT_MS);

    try {
      const conveneCacheKey = buildConveneCacheKey(bd, opts?.preferPresetId);
      const cachedConvened = opts?.bypassCache
        ? null
        : readClientCache(conveneClientCache, conveneCacheKey);

      let convened: Record<string, unknown>;
      if (cachedConvened) {
        timed.cleanup();
        convened = cachedConvened;
      } else {
        const conveneResp = await fetch("/api/roundtable/convene", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            breakdown: bd,
            followUpNote: refs.userContextRef.current,
            preferPresetId: opts?.preferPresetId,
          }),
          signal: timed.signal,
        });
        timed.cleanup();
        convened = (await conveneResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (epoch !== refs.sessionEpochRef.current || controller.signal.aborted) return;
        const safetyObj = convened?.safety as { safe?: boolean } | undefined;
        if (safetyObj?.safe === false) {
          dispatch({
            type: "PATCH",
            patch: {
              safetyBlock: convened.safety as RoundtableState["safetyBlock"],
              isConvening: false,
              loadingText: null,
            },
          });
          return;
        }
        if (!conveneResp.ok) {
          throw new Error(typeof convened.error === "string" ? convened.error : "召集失败");
        }
        if (!convened.degraded && !convened.fallbackTopicMismatch) {
          writeClientCache(conveneClientCache, conveneCacheKey, convened);
        }
      }

      const latestNote = refs.userContextRef.current.trim();
      const rawSeats = (convened.seats as RoundtableSeat[] | undefined) || [];
      const enrichedSeats = enrichSeatSimilarity(rawSeats, bd, {
        followUpNote: latestNote,
        hasUserBackground:
          latestNote.length >= 2 || (!opts?.preferPresetId && bd.rawInput.trim().length >= 10),
      });

      dispatch({
        type: "SEATS_READY",
        seats: enrichedSeats,
        seatSignature: (convened.seatSignature as string | undefined) || undefined,
        serverSessionId: (convened.sessionId as string | undefined) || undefined,
        sources: (convened.sources as RoundtableState["sources"]) || [],
        evidenceAudit: (convened.evidenceAudit as RoundtableState["evidenceAudit"]) ?? null,
        degradedReason: convened.degraded ? ((convened.degradedReason as string | null) ?? null) : null,
        fallbackTopicMismatch: Boolean(convened.fallbackTopicMismatch),
        runtimeMode: (convened.mode as string | undefined) || "",
      });

      const streamRes = await consumeTurnStream(
        {
          breakdown: bd,
          seats: enrichedSeats,
          presetId: convened.mode === "preset_instant" ? opts?.preferPresetId : undefined,
          sessionId: (convened.sessionId as string | undefined) || undefined,
          seatSignature: (convened.seatSignature as string | undefined) || undefined,
          history: [],
          roundIndex: 0,
          leaning: refs.leaningRef.current ?? opts?.initialLeaning,
          toneMode: toneModeRef?.current,
        },
        [],
        epoch
      );
      if (
        !streamRes.aborted &&
        !streamRes.safetyBlocked &&
        streamRes.turns.length > 0 &&
        epoch === refs.sessionEpochRef.current
      ) {
        dispatch({ type: "INCREMENT_ROUND" });
      }
    } catch (err) {
      timed.cleanup();
      const didTimeout = isTimeoutAbortError(err, timed.isTimedOut());
      if (
        (!didTimeout && err instanceof DOMException && err.name === "AbortError") ||
        epoch !== refs.sessionEpochRef.current
      ) {
        return;
      }
      dispatch({
        type: "CONVENE_FAILED",
        error: didTimeout
          ? "召集知乎过来人响应超时（25秒），请点击重试或先选预置议题"
          : err instanceof Error
            ? err.message
            : "召集失败",
      });
    } finally {
      timed.cleanup();
      if (refs.conveneAbortRef.current === controller) {
        clearConveneAbortIf(controller);
        if (epoch === refs.sessionEpochRef.current) {
          dispatch({ type: "PATCH", patch: { isConvening: false, loadingText: null } });
        }
      }
    }
  };

  const handleAnalyze = async (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string,
    preferredTopicKind?: "personal_choice" | "public_debate"
  ) => {
    const text = (inputOverride ?? rawInput).trim();
    if (text.length < 4) {
      dispatch({
        type: "PATCH",
        patch: { errorMsg: "请先写下你的纠结（至少 4 个字），或者直接粘贴一条知乎问题链接。" },
      });
      return;
    }
    const epoch = beginNewSessionEpoch();
    const controller = new AbortController();
    setAnalyzeAbort(controller);

    const savedProfileNote = formatUserProfileSummary(getUserProfileSnapshot());
    syncUserContextRef(savedProfileNote);
    const qUrl = explicitQuestionUrl || extractZhihuQuestionUrl(text) || undefined;
    dispatch({
      type: "START_ANALYZE",
      rawInput: text,
      starterId,
      loadingText: qUrl
        ? "刘看山正在直连读取该知乎问题并召集答主入座…"
        : "刘看山正在拆解你的问题并准备组局…",
    });
    if (savedProfileNote) {
      dispatch({ type: "PATCH", patch: { userContext: savedProfileNote } });
    }

    const timed = createTimedFetchSignal(controller, ANALYZE_TIMEOUT_MS);
    try {
      const analyzeCacheKey = buildAnalyzeCacheKey(text, qUrl, preferredTopicKind);
      const cachedBreakdown = readClientCache(analyzeClientCache, analyzeCacheKey);

      // Fused single-stream SSE DAG (`POST /api/roundtable/open`) for fresh custom dilemmas / hot-list topics
      if (!cachedBreakdown && (Boolean(qUrl) || text.length >= 8)) {
        timed.cleanup();
        let activeBreakdown: DilemmaBreakdown | null = null;
        const openRes = await executeRoundtableOpenStream(
          {
            rawInput: text,
            questionUrl: qUrl,
            preferredTopicKind,
            followUpNote: savedProfileNote || undefined,
            preferPresetId: starterId,
            toneMode: toneModeRef?.current,
          },
          epoch,
          {
            dispatch,
            sessionEpochRef: refs.sessionEpochRef,
            streamAbortRef: refs.streamAbortRef,
            userContextRef: refs.userContextRef,
            voiceModeRef,
            voiceEnqueue: (item) => voiceEnqueueRef.current(item),
            voiceStop: () => voiceStopRef.current(),
            onBreakdownReady: ({ breakdown: bd }) => {
              const hasSearchQueries =
                Array.isArray(bd.searchQueries) &&
                bd.searchQueries.some((q) => typeof q === "string" && q.trim().length > 0);
              if (!starterId && !hasSearchQueries) {
                const hint =
                  bd.summary?.trim() ||
                  "暂未读到该知乎链接的公开回答，请补充一句话说明你的纠结";
                dispatch({
                  type: "PATCH",
                  patch: {
                    stage: "input",
                    errorMsg: hint,
                    loadingText: null,
                    isConvening: false,
                  },
                });
                toast.info(hint);
                return false;
              }

              activeBreakdown = bd;
              if (hasSearchQueries) {
                writeClientCache(analyzeClientCache, analyzeCacheKey, bd);
              }
              const initialLeaning: UserLeaningSnapshot = {
                initialValue: 50,
                currentValue: 50,
                leftOption: bd.options[0] || "路径 A",
                rightOption: bd.options[1] || "路径 B",
                history: [{ label: "开桌前", value: 50 }],
              };
              syncLeaningRef(initialLeaning);
              dispatch({ type: "ANALYZE_READY", breakdown: bd, leaning: initialLeaning });
              dispatch({ type: "START_CONVENING" });
              return true;
            },
            onSeatsReady: (ev) => {
              const bd = activeBreakdown;
              const latestNote = refs.userContextRef.current.trim();
              const enrichedSeats = bd
                ? enrichSeatSimilarity(ev.seats, bd, {
                    followUpNote: latestNote,
                    hasUserBackground:
                      latestNote.length >= 2 || (!starterId && bd.rawInput.trim().length >= 10),
                  })
                : ev.seats;

              if (bd && !ev.degraded && !ev.fallbackTopicMismatch) {
                const conveneCacheKey = buildConveneCacheKey(bd, starterId);
                writeClientCache(conveneClientCache, conveneCacheKey, {
                  seats: enrichedSeats,
                  sources: ev.sources,
                  seatSignature: ev.seatSignature,
                  evidenceAudit: ev.evidenceAudit,
                  mode: ev.mode,
                  degraded: ev.degraded,
                  degradedReason: ev.degradedReason ?? null,
                  fallbackTopicMismatch: Boolean(ev.fallbackTopicMismatch),
                });
              }

              dispatch({
                type: "SEATS_READY",
                seats: enrichedSeats,
                seatSignature: ev.seatSignature || undefined,
                sources: ev.sources || [],
                evidenceAudit: ev.evidenceAudit ?? null,
                degradedReason: ev.degraded ? (ev.degradedReason ?? null) : null,
                fallbackTopicMismatch: Boolean(ev.fallbackTopicMismatch),
                runtimeMode: ev.mode || "",
              });
              return enrichedSeats;
            },
          }
        );

        if (!openRes.fallbackRequired) {
          if (epoch === refs.sessionEpochRef.current) {
            dispatch({ type: "PATCH", patch: { isConvening: false, loadingText: null } });
            if (!openRes.aborted && !openRes.safetyBlocked && openRes.turns.length > 0) {
              dispatch({ type: "INCREMENT_ROUND" });
            }
          }
          return;
        }
        // Fallback path when `/api/roundtable/open` returns 404/network error: proceed to legacy /analyze -> /convene -> /turn
      }

      const legacyTimed = createTimedFetchSignal(controller, ANALYZE_TIMEOUT_MS);
      let bd: DilemmaBreakdown;

      try {
        if (cachedBreakdown) {
          legacyTimed.cleanup();
          bd = cachedBreakdown;
        } else {
          const resp = await fetch("/api/roundtable/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              rawInput: text,
              questionUrl: qUrl,
              preferredTopicKind,
            }),
            signal: legacyTimed.signal,
          });
          legacyTimed.cleanup();
          const data = await resp.json().catch(() => ({}));
          if (epoch !== refs.sessionEpochRef.current || controller.signal.aborted) return;
          if (!resp.ok) throw new Error(data.error || "拆解失败");

          if (data.safe === false) {
            dispatch({ type: "PATCH", patch: { safetyBlock: data.safety, loadingText: null } });
            return;
          }

          bd = data.breakdown as DilemmaBreakdown;
          if (Array.isArray(bd?.searchQueries) && bd.searchQueries.length > 0) {
            writeClientCache(analyzeClientCache, analyzeCacheKey, bd);
          }
        }
      } finally {
        legacyTimed.cleanup();
      }

      const hasSearchQueries =
        Array.isArray(bd.searchQueries) &&
        bd.searchQueries.some((q) => typeof q === "string" && q.trim().length > 0);
      if (!starterId && !hasSearchQueries) {
        const hint =
          bd.summary?.trim() || "暂未读到该知乎链接的公开回答，请补充一句话说明你的纠结";
        dispatch({
          type: "PATCH",
          patch: {
            stage: "input",
            errorMsg: hint,
            loadingText: null,
            isConvening: false,
          },
        });
        toast.info(hint);
        return;
      }

      const initialLeaning: UserLeaningSnapshot = {
        initialValue: 50,
        currentValue: 50,
        leftOption: bd.options[0] || "路径 A",
        rightOption: bd.options[1] || "路径 B",
        history: [{ label: "开桌前", value: 50 }],
      };
      syncLeaningRef(initialLeaning);

      if (!qUrl && text.length < 8) {
        dispatch({
          type: "ANALYZE_READY",
          breakdown: bd,
          leaning: initialLeaning,
          goToAgenda: true,
        });
        return;
      }

      dispatch({ type: "ANALYZE_READY", breakdown: bd, leaning: initialLeaning });
      await runConveneAndStream(bd, {
        preferPresetId: starterId,
        initialLeaning,
        epoch,
      });
    } catch (err) {
      timed.cleanup();
      const didTimeout = isTimeoutAbortError(err, timed.isTimedOut());
      if (
        (!didTimeout && err instanceof DOMException && err.name === "AbortError") ||
        epoch !== refs.sessionEpochRef.current
      ) {
        return;
      }
      if (epoch !== refs.sessionEpochRef.current) return;
      dispatch({
        type: "PATCH",
        patch: {
          errorMsg: didTimeout
            ? "议题拆解响应超时（20秒），请稍后重试或点击下方预置议题秒开"
            : err instanceof Error
              ? err.message
              : "请求失败",
          loadingText: null,
          isConvening: false,
        },
      });
    } finally {
      timed.cleanup();
      clearAnalyzeAbortIf(controller);
    }
  };

  const handleOpenStarter = async (
    starterId: string,
    directConvene: boolean,
    opts?: OpenStarterOptions
  ) => {
    const starter = STARTER_DILEMMAS.find((s) => s.id === starterId);
    let pack = getLoadedPresetById(starterId);
    const epoch = beginNewSessionEpoch();
    if (!pack && isKnownStarterId(starterId)) {
      pack = await loadPresetById(starterId);
      if (epoch !== refs.sessionEpochRef.current) return;
    }
    if (!pack || !starter) {
      if (starter) await handleAnalyze(starter.prompt, starter.id);
      return;
    }

    const keepContext = Boolean(opts?.preserveContext);
    const savedProfileNote = formatUserProfileSummary(getUserProfileSnapshot());
    const activeNote = keepContext ? refs.userContextRef.current.trim() : savedProfileNote;
    if (!keepContext) {
      syncUserContextRef(savedProfileNote);
    }
    const hasExplicitLeaning =
      typeof opts?.initialLeaningValue === "number" && Number.isFinite(opts.initialLeaningValue);
    const clampedLeaningValue = hasExplicitLeaning
      ? Math.round(Math.min(100, Math.max(0, opts.initialLeaningValue as number)))
      : 50;
    const defaultLeaning: UserLeaningSnapshot = {
      initialValue: clampedLeaningValue,
      currentValue: clampedLeaningValue,
      leftOption: pack.breakdown.options[0] || "路径 A",
      rightOption: pack.breakdown.options[1] || "路径 B",
      history: [{ label: "开桌前", value: clampedLeaningValue }],
    };
    const initialLeaning: UserLeaningSnapshot =
      keepContext && refs.leaningRef.current && !hasExplicitLeaning
        ? refs.leaningRef.current
        : defaultLeaning;
    syncLeaningRef(initialLeaning);

    if (!directConvene) {
      dispatch({
        type: "PREPARE_STARTER_AGENDA",
        rawInput: starter.prompt,
        starterId,
        breakdown: pack.breakdown,
        leaning: defaultLeaning,
      });
      return;
    }

    const enrichedSeats = enrichSeatSimilarity(pack.seats, pack.breakdown, {
      followUpNote: activeNote,
      hasUserBackground: activeNote.length >= 2,
    });
    const packSources = Array.from(
      new Map(
        enrichedSeats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))
      ).values()
    );
    dispatch({
      type: "OPEN_STARTER_OPTIMISTIC",
      rawInput: starter.prompt,
      starterId,
      breakdown: pack.breakdown,
      leaning: initialLeaning,
      seats: enrichedSeats,
      sources: packSources,
      preserveContext: keepContext,
      evidenceAudit: pack.evidenceAudit ?? {
        rawFetched: packSources.length,
        dedupOrFiltered: 0,
        candidatesKept: packSources.length,
        firstPersonCount: enrichedSeats
          .flatMap((s) => s.experiences)
          .filter((e) => e.isFirstPerson).length,
        seatSourceCount: packSources.length,
        totalVotes: packSources.reduce((sum, s) => sum + (s.voteUpCount || 0), 0),
      },
    });
    if (!keepContext && savedProfileNote) {
      dispatch({ type: "PATCH", patch: { userContext: savedProfileNote } });
    }

    const initialShock = opts?.initialShock;
    const shockUserTurn: RoundtableTurn | null = initialShock
      ? {
          turnId: nextUserTurnId(),
          speakerType: "user",
          speakerName: `你（砸入现实变数：${initialShock.title}）`,
          content: `现实变数推演：如果遇到「${initialShock.title}」？`,
          citedSourceIds: [],
        }
      : null;
    const initialTurns: RoundtableTurn[] = shockUserTurn ? [shockUserTurn] : [];
    const markLeaningTouched = hasExplicitLeaning && clampedLeaningValue !== 50;

    if (initialShock && shockUserTurn) {
      dispatch({
        type: "PATCH",
        patch: {
          activeShockTitle: initialShock.title,
          seatShockTags: {},
          pendingStream: true,
          ...(markLeaningTouched ? { leaningTouched: true } : {}),
        },
      });
      dispatch({ type: "SET_TURNS", turns: initialTurns });
    } else if (markLeaningTouched) {
      dispatch({ type: "PATCH", patch: { leaningTouched: true } });
    }

    try {
      const streamRes = await consumeTurnStream(
        {
          breakdown: pack.breakdown,
          seats: enrichedSeats,
          presetId: starterId,
          history: initialTurns,
          userMessage: initialShock ? initialShock.prompt : undefined,
          roundIndex: 0,
          mode: initialShock ? "shock" : "normal",
          shockTitle: initialShock ? initialShock.title : undefined,
          leaning: initialLeaning,
          toneMode: toneModeRef?.current,
        },
        initialTurns,
        epoch,
        initialShock
          ? {
              onSeatTurnDone: (completedTurn) => {
                if (epoch !== refs.sessionEpochRef.current) return;
                const attributedSeatId = completedTurn.seatId ?? completedTurn.originSeatId;
                if (!attributedSeatId) return;
                const classified = classifyShockReaction(
                  completedTurn.content,
                  completedTurn.downgradedToSpeculation
                );
                dispatch({
                  type: "UPSERT_SEAT_SHOCK_TAG",
                  seatId: attributedSeatId,
                  tag: classified,
                });
              },
            }
          : undefined
      );
      if (
        !streamRes.aborted &&
        !streamRes.safetyBlocked &&
        epoch === refs.sessionEpochRef.current
      ) {
        if (initialShock) {
          const newlyAddedSeatTurns = streamRes.turns
            .slice(initialTurns.length)
            .filter((t) => Boolean(t.seatId || t.originSeatId));
          if (newlyAddedSeatTurns.length > 0) {
            const nextTags: Record<string, SeatShockTag> = {};
            const reactions: Array<{
              seatLabel: string;
              badge: string;
              tone: "shield" | "warn" | "honest" | "neutral";
            }> = [];
            for (const st of newlyAddedSeatTurns) {
              const attributedSeatId = st.seatId ?? st.originSeatId;
              if (attributedSeatId) {
                const seatLabel =
                  enrichedSeats.find((s) => s.seatId === attributedSeatId)?.label ?? st.speakerName;
                const classified = classifyShockReaction(st.content, st.downgradedToSpeculation);
                nextTags[attributedSeatId] = classified;
                reactions.push({
                  seatLabel,
                  badge: classified.badge,
                  tone: classified.tone,
                });
              }
            }
            dispatch({
              type: "RECORD_SHOCK_RESULT",
              title: initialShock.title,
              seatShockTags: nextTags,
              reactions,
            });
          }
        }
        if (streamRes.turns.length > initialTurns.length) {
          dispatch({ type: "INCREMENT_ROUND" });
        }
      }
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        epoch !== refs.sessionEpochRef.current
      ) {
        return;
      }
      dispatch({
        type: "PATCH",
        patch: {
          errorMsg: err instanceof Error ? err.message : "开场发言失败",
        },
      });
    }
  };

  useEffect(() => {
    bindOpenStarter((starterId: string, directConvene: boolean) => {
      void handleOpenStarter(starterId, directConvene);
    });
  });

  const handleRandomStarter = () => {
    if (isBusy || STARTER_DILEMMAS.length === 0) return;
    const pick = STARTER_DILEMMAS[Math.floor(Math.random() * STARTER_DILEMMAS.length)];
    void handleOpenStarter(pick.id, true);
  };

  const handleConvene = async (forceLive = false) => {
    if (!breakdown) return;
    if (!forceLive && selectedStarterId && isKnownStarterId(selectedStarterId)) {
      await handleOpenStarter(selectedStarterId, true, { preserveContext: true });
      return;
    }
    await runConveneAndStream(breakdown, {
      preferPresetId: forceLive ? undefined : selectedStarterId,
      initialLeaning: leaning,
      bypassCache: forceLive,
    });
  };

  const handleNextTurn = async (
    customMessage?: string,
    turnMode: "normal" | "clash" | "shock" = "normal",
    overrideTargetSeatId?: string,
    stageMeta?: NextTurnMeta
  ): Promise<{ turns: RoundtableTurn[]; aborted: boolean; safetyBlocked: boolean } | null> => {
    if (!breakdown || seats.length === 0 || isBusy) return null;
    const epoch = refs.sessionEpochRef.current;
    const priorTurns = turns;
    const isFromComposer = stageMeta?.source === "composer";
    const msg = (customMessage ?? userFollowUp).trim();
    const restorableDraft = isFromComposer ? msg : !customMessage ? userFollowUp.trim() : "";
    const visibleMsg = (stageMeta?.displayContent ?? msg).trim();
    const effectiveTargetId = overrideTargetSeatId ?? targetSeatId;
    const clashIndices = turnMode === "clash" ? pickClashSeatIndices(seats) : null;
    const nextClashPair =
      stageMeta && "clashPair" in stageMeta
        ? (stageMeta.clashPair ?? null)
        : clashIndices
          ? { fromIdx: clashIndices[0], toIdx: clashIndices[1], label: "1v1 交锋" }
          : null;
    const nextShockTitle =
      stageMeta && "shockTitle" in stageMeta ? (stageMeta.shockTitle ?? null) : null;

    dispatch({
      type: "PATCH",
      patch: {
        errorMsg: null,
        pendingStream: true,
        clashPair: nextClashPair,
        activeShockTitle: nextShockTitle,
        seatShockTags: {},
      },
    });

    const nextHistory: RoundtableTurn[] = visibleMsg
      ? [
          ...turns,
          {
            turnId: nextUserTurnId(),
            speakerType: "user",
            speakerName: effectiveTargetId
              ? `你（点名追问：${seats.find((s) => s.seatId === effectiveTargetId)?.label ?? ""}）`
              : nextShockTitle
                ? `你（砸入现实变数：${nextShockTitle}）`
                : "你（圆桌插话）",
            content: visibleMsg,
            citedSourceIds: [],
          },
        ]
      : turns;

    if (visibleMsg) {
      dispatch({ type: "SET_TURNS", turns: nextHistory, clearFollowUp: true });
    }

    let hasNewAssistantTurn = false;
    try {
      const streamRes = await consumeTurnStream(
        {
          breakdown,
          seats,
          presetId: activePresetAuthId,
          sessionId: serverSessionId,
          seatSignature,
          history: nextHistory,
          userMessage: msg || undefined,
          targetSeatId: turnMode === "clash" ? undefined : effectiveTargetId || undefined,
          roundIndex,
          mode: turnMode,
          shockTitle: nextShockTitle ?? undefined,
          leaning,
          toneMode: stageMeta?.toneMode,
        },
        nextHistory,
        epoch,
        {
          onAssistantTurn: () => {
            hasNewAssistantTurn = true;
          },
          onSeatTurnDone: stageMeta?.onSeatTurnDone,
        }
      );
      if (streamRes.safetyBlocked && epoch === refs.sessionEpochRef.current) {
        dispatch({
          type: "PATCH",
          patch: {
            turns: priorTurns,
            ...(restorableDraft ? { userFollowUp: restorableDraft } : {}),
          },
        });
        if (restorableDraft) {
          emitDraftRestore(restorableDraft);
        }
      } else if (
        !streamRes.aborted &&
        !streamRes.safetyBlocked &&
        streamRes.turns.length > nextHistory.length &&
        epoch === refs.sessionEpochRef.current
      ) {
        dispatch({ type: "INCREMENT_ROUND", clearTarget: true });
      }
      return streamRes;
    } catch (err) {
      if (epoch === refs.sessionEpochRef.current) {
        dispatch({
          type: "PATCH",
          patch: {
            pendingStream: false,
            errorMsg: err instanceof Error ? err.message : "生成失败",
            ...(!hasNewAssistantTurn
              ? {
                  turns: priorTurns,
                  ...(restorableDraft ? { userFollowUp: restorableDraft } : {}),
                }
              : {}),
          },
        });
        if (!hasNewAssistantTurn && restorableDraft) {
          emitDraftRestore(restorableDraft);
        }
      }
      return null;
    }
  };

  const handleChallengeTurn = (turn: RoundtableTurn) => {
    if (isBusy || seats.length < 2) return;
    const currentSeat = seats.find((s) => s.seatId === turn.seatId);
    const currentSentiment = currentSeat?.experiences[0]?.outcomeSentiment;
    const others = seats.filter((s) => s.seatId !== turn.seatId);
    const opponent =
      others.find(
        (s) =>
          currentSentiment &&
          s.experiences[0]?.outcomeSentiment &&
          s.experiences[0]?.outcomeSentiment !== currentSentiment
      ) ??
      others.find((s) => s.stanceTag !== currentSeat?.stanceTag) ??
      others[0];
    if (!opponent) return;
    const fromIdx = seats.findIndex((s) => s.seatId === turn.seatId);
    const toIdx = seats.findIndex((s) => s.seatId === opponent.seatId);
    const clean = turn.content.replace(CITATION_SPLIT, "").trim();
    const snippet = clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
    void handleNextTurn(
      `针对刚才「${turn.speakerName}」说的“${snippet}”，你怎么看？请结合你的知乎亲历直接反驳或补充对方没提到的另一面代价。`,
      "normal",
      opponent.seatId,
      {
        shockTitle: null,
        displayContent: `针对「${turn.speakerName}」的观点“${snippet}”，请「${opponent.label}」说说另一面。`,
        clashPair:
          fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx
            ? { fromIdx, toIdx, label: "针锋相对" }
            : null,
      }
    );
  };

  const challengeTurnRef = useRef(handleChallengeTurn);
  useEffect(() => {
    challengeTurnRef.current = handleChallengeTurn;
  });
  const stableChallengeTurn = useCallback((turn: RoundtableTurn) => {
    challengeTurnRef.current(turn);
  }, []);

  const handleTriggerShock = async (scenario: { id: string; title: string; prompt: string }) => {
    if (!breakdown || seats.length === 0 || isBusy) return;
    const epoch = refs.sessionEpochRef.current;
    const priorCount = turns.length + 1;
    const streamRes = await handleNextTurn(scenario.prompt, "shock", "", {
      shockTitle: scenario.title,
      displayContent: `现实变数推演：如果遇到「${scenario.title}」？`,
      clashPair: null,
      onSeatTurnDone: (completedTurn) => {
        if (epoch !== refs.sessionEpochRef.current) return;
        const attributedSeatId = completedTurn.seatId ?? completedTurn.originSeatId;
        if (!attributedSeatId) return;
        const classified = classifyShockReaction(
          completedTurn.content,
          completedTurn.downgradedToSpeculation
        );
        dispatch({
          type: "UPSERT_SEAT_SHOCK_TAG",
          seatId: attributedSeatId,
          tag: classified,
        });
      },
    });
    if (
      !streamRes ||
      streamRes.aborted ||
      streamRes.safetyBlocked ||
      epoch !== refs.sessionEpochRef.current
    ) {
      return;
    }
    const newlyAddedSeatTurns = streamRes.turns
      .slice(priorCount)
      .filter((t) => Boolean(t.seatId || t.originSeatId));
    if (newlyAddedSeatTurns.length > 0) {
      const nextTags: Record<string, SeatShockTag> = {};
      const reactions: Array<{
        seatLabel: string;
        badge: string;
        tone: "shield" | "warn" | "honest" | "neutral";
      }> = [];
      for (const st of newlyAddedSeatTurns) {
        const attributedSeatId = st.seatId ?? st.originSeatId;
        if (attributedSeatId) {
          const seatLabel =
            seats.find((s) => s.seatId === attributedSeatId)?.label ?? st.speakerName;
          const classified = classifyShockReaction(st.content, st.downgradedToSpeculation);
          nextTags[attributedSeatId] = classified;
          reactions.push({
            seatLabel,
            badge: classified.badge,
            tone: classified.tone,
          });
        }
      }
      dispatch({
        type: "RECORD_SHOCK_RESULT",
        title: scenario.title,
        seatShockTags: nextTags,
        reactions,
      });
    }
  };

  const handleAskWithWeights = (prompt: string, topSeatId?: string) => {
    void handleNextTurn(prompt, "normal", topSeatId);
  };

  const handleDismissBiasNudge = () => {
    if (!biasNudgeKey) return;
    dispatch({ type: "DISMISS_BIAS_NUDGE", key: biasNudgeKey });
  };

  const handleAcceptBiasNudge = (prompt: string, seatId: string) => {
    if (biasNudgeKey) {
      dispatch({ type: "DISMISS_BIAS_NUDGE", key: biasNudgeKey });
    }
    const toIdx = seats.findIndex((s) => s.seatId === seatId);
    const fromIdx = seats.findIndex((s) => s.seatId !== seatId && spokenSeatIds.has(s.seatId));
    void handleNextTurn(prompt, "normal", seatId, {
      shockTitle: null,
      clashPair:
        fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx
          ? { fromIdx, toIdx, label: "反方补位" }
          : null,
    });
  };

  return {
    draftRestore,
    handleAnalyze,
    handleOpenStarter,
    handleRandomStarter,
    handleConvene,
    handleNextTurn,
    handleChallengeTurn: stableChallengeTurn,
    handleTriggerShock,
    handleInterruptStream,
    handleAskWithWeights,
    handleDismissBiasNudge,
    handleAcceptBiasNudge,
  };
}
