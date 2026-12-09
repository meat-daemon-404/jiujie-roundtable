"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { KanshanMood } from "@/components/KanshanHost";
import type { CategoryFilter } from "@/components/LandingView";
import type { SourceModalPayload } from "@/components/SourceDialog";
import {
  buildListeningMirror,
  classifyShockReaction,
  deriveShockScenarios,
  detectConfirmationBias,
  pickClashSeatIndices,
  type SeatShockTag,
} from "@/lib/roundtable/bias-mirror";
import { CITATION_SPLIT } from "@/lib/roundtable/constants";
import { buildShareDeepLink, copyTextToClipboard } from "@/lib/roundtable/clipboard";
import {
  deriveActiveQuote,
  deriveKanshanMood,
  derivePromptChips,
  deriveSpokenSeatIds,
} from "@/lib/roundtable/roundtable-view-model";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";
import {
  appendReturnCheckIn,
  buildCardWithReturnCheckIn,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  restoreSavedRoundtable,
  saveRoundtableCard,
  subscribeRoundtableHistory,
  updateSavedCardActionsById,
} from "@/lib/roundtable/history";
import {
  getLoadedPresetById,
  isKnownStarterId,
  loadPresetById,
  STARTER_DILEMMAS,
} from "@/lib/roundtable/presets-meta";
import { deriveReverseQuestion } from "@/lib/roundtable/reverse-question";
import {
  INITIAL_ROUNDTABLE_STATE,
  roundtableReducer,
  type RoundtableStageKey,
  type RoundtableState,
} from "@/lib/roundtable/roundtable-reducer";
import {
  clearActiveSession,
  getActiveSessionSnapshot,
  getServerActiveSessionSnapshot,
  subscribeActiveSession,
} from "@/lib/roundtable/session";
import { enrichSeatSimilarity } from "@/lib/roundtable/similarity";
import type {
  DecisionCard,
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";
import { extractZhihuQuestionUrl } from "@/lib/roundtable/url";
import { formatUserProfileSummary, getUserProfileSnapshot } from "@/lib/roundtable/user-profile";
import { useRoundtableEffects } from "@/lib/roundtable/useRoundtableEffects";
import {
  buildCompactAuthBody,
  executeRoundtableTurnStream,
  type TurnStreamPayload,
} from "@/lib/roundtable/useRoundtableStream";
import { useRoundtableVoice } from "@/lib/roundtable/useRoundtableVoice";

export type { RoundtableStageKey };

export interface OpenStarterOptions {
  preserveContext?: boolean;
  initialLeaningValue?: number;
  initialShock?: {
    id: string;
    title: string;
    prompt: string;
  };
}

const ANALYZE_TIMEOUT_MS = 20_000;
const CONVENE_TIMEOUT_MS = 25_000;
const CARD_TIMEOUT_MS = 30_000;
const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
const CLIENT_CACHE_MAX_ENTRIES = 16;
const CONTEXT_ENRICH_DEBOUNCE_MS = 160;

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
  // Refresh LRU recency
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

function createTimedFetchSignal(userController: AbortController, timeoutMs: number): {
  signal: AbortSignal;
  isTimedOut: () => boolean;
  cleanup: () => void;
} {
  if (
    typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function" &&
    typeof AbortSignal.any === "function"
  ) {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([userController.signal, timeoutSignal]);
    return {
      signal,
      isTimedOut: () => timeoutSignal.aborted && !userController.signal.aborted,
      cleanup: () => {},
    };
  }

  let timedOut = false;
  const linked = new AbortController();
  const onUserAbort = () => linked.abort(userController.signal.reason);
  if (userController.signal.aborted) {
    linked.abort(userController.signal.reason);
  } else {
    userController.signal.addEventListener("abort", onUserAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    linked.abort(new DOMException("请求超时", "TimeoutError"));
  }, timeoutMs);

  return {
    signal: linked.signal,
    isTimedOut: () => timedOut && !userController.signal.aborted,
    cleanup: () => {
      clearTimeout(timer);
      userController.signal.removeEventListener("abort", onUserAbort);
    },
  };
}

function isTimeoutAbortError(err: unknown, timedOut: boolean): boolean {
  if (timedOut) return true;
  return err instanceof DOMException && err.name === "TimeoutError";
}

function deriveContextChips(bd: DilemmaBreakdown | null): string[] {
  if (!bd) return [];
  if (Array.isArray(bd.quickContextChips) && bd.quickContextChips.length > 0) {
    return bd.quickContextChips.slice(0, 4);
  }
  const isDebate = bd.topicKind === "public_debate";
  const fromFactors = (bd.keyFactors || [])
    .slice(0, 2)
    .map((f) => (isDebate ? `更关注「${f.slice(0, 10)}」` : `最看重「${f.slice(0, 10)}」`));
  const extras = isDebate
    ? ["想听一线从业者实话", "想看反方质疑论据"]
    : ["更怕试错成本太高", "想先低成本验证几个月"];
  return Array.from(new Set([...fromFactors, ...extras])).slice(0, 4);
}

/**
 * Top-level client orchestration hook backed by the atomic `roundtableReducer` FSM.
 * Delegates SSE streaming to `useRoundtableStream` and lifecycle side-effects to `useRoundtableEffects`.
 */
export function useRoundtableController(options?: { isExternalModalOpen?: boolean }) {
  const [state, dispatch] = useReducer(roundtableReducer, INITIAL_ROUNDTABLE_STATE);
  const {
    demoMode,
    stage,
    categoryFilter,
    rawInput,
    selectedStarterId,
    userContext,
    breakdown,
    safetyBlock,
    seats,
    seatSignature,
    serverSessionId,
    sources,
    evidenceAudit,
    degradedReason,
    fallbackTopicMismatch,
    runtimeMode,
    turns,
    resonatedMap,
    streamingTurnId,
    preparingSpeaker,
    speakingSpeakerType,
    speakingSeatId,
    roundIndex,
    userFollowUp,
    targetSeatId,
    includeZhida,
    leaning,
    leaningTouched,
    card,
    isCardDrafting,
    sourceModal,
    hotDilemmas,
    loadingText,
    isConvening,
    pendingStream,
    activeSavedRecordId,
    showContextDrawer,
    errorMsg,
    authNotice,
    zhihuUser,
    linkCopied,
    activeShockTitle,
    clashPair,
    dismissedBiasKeys,
    seatShockTags,
    testedShocks,
  } = state;

  const savedHistory = useSyncExternalStore(
    subscribeRoundtableHistory,
    getRoundtableHistorySnapshot,
    getServerHistorySnapshot
  );
  const activeSession = useSyncExternalStore(
    subscribeActiveSession,
    getActiveSessionSnapshot,
    getServerActiveSessionSnapshot
  );

  const followUpInputRef = useRef<HTMLInputElement>(null);
  const sessionEpochRef = useRef(0);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const conveneAbortRef = useRef<AbortController | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const cardAbortRef = useRef<AbortController | null>(null);
  const linkCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contextEnrichTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userContextRef = useRef(userContext);
  const leaningRef = useRef(leaning);
  const userTurnSeqRef = useRef(0);
  const deepLinkAppliedRef = useRef(false);
  const authAutoResumedRef = useRef(false);
  const openStarterRef = useRef<(starterId: string, directConvene: boolean) => void>(() => {});
  const interruptStreamRef = useRef<() => void>(() => {});
  const voice = useRoundtableVoice();
  const voiceModeRef = useRef(false);
  const voiceStopRef = useRef(voice.stop);

  useEffect(() => {
    voiceModeRef.current = voice.voiceMode;
    voiceStopRef.current = voice.stop;
  }, [voice.voiceMode, voice.stop]);

  useEffect(() => {
    return () => {
      sessionEpochRef.current += 1;
      analyzeAbortRef.current?.abort();
      conveneAbortRef.current?.abort();
      streamAbortRef.current?.abort();
      cardAbortRef.current?.abort();
      if (linkCopyTimerRef.current) clearTimeout(linkCopyTimerRef.current);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      if (contextEnrichTimerRef.current) clearTimeout(contextEnrichTimerRef.current);
      voiceStopRef.current();
    };
  }, []);

  useEffect(() => {
    userContextRef.current = userContext;
  }, [userContext]);

  useEffect(() => {
    leaningRef.current = leaning;
  }, [leaning]);

  useRoundtableEffects({
    state,
    dispatch,
    voiceSpeakingTurnId: voice.speakingTurnId,
    voiceStopRef,
    onInterruptStreamRef: interruptStreamRef,
    deepLinkAppliedRef,
    openStarterRef,
    isExternalModalOpen: options?.isExternalModalOpen,
  });

  const beginNewSessionEpoch = () => {
    sessionEpochRef.current += 1;
    analyzeAbortRef.current?.abort();
    analyzeAbortRef.current = null;
    conveneAbortRef.current?.abort();
    conveneAbortRef.current = null;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    cardAbortRef.current?.abort();
    cardAbortRef.current = null;
    voice.stop();
    return sessionEpochRef.current;
  };

  const detectedQuestionUrl = useMemo(() => extractZhihuQuestionUrl(rawInput), [rawInput]);
  const sourceMap = useMemo(() => new Map(sources.map((s) => [s.sourceId, s])), [sources]);
  const seatIndexMap = useMemo(() => new Map(seats.map((s, idx) => [s.seatId, idx])), [seats]);

  const spokenSeatIds = useMemo(
    () => deriveSpokenSeatIds(turns, streamingTurnId),
    [turns, streamingTurnId]
  );

  const activePromptChips = useMemo(() => derivePromptChips(breakdown), [breakdown]);

  const voiceActiveTurn = useMemo(
    () => (voice.speakingTurnId ? turns.find((item) => item.turnId === voice.speakingTurnId) : undefined),
    [voice.speakingTurnId, turns]
  );

  const effectiveSpeakingSpeakerType: "host" | "seat" | null =
    speakingSpeakerType ??
    (voiceActiveTurn && voiceActiveTurn.speakerType !== "user"
      ? voiceActiveTurn.speakerType
      : null);

  const effectiveSpeakingSeatId: string | null = speakingSeatId ?? voiceActiveTurn?.seatId ?? null;

  const filteredStarters = useMemo(
    () =>
      categoryFilter === "ALL"
        ? STARTER_DILEMMAS
        : STARTER_DILEMMAS.filter((s) => s.category === categoryFilter),
    [categoryFilter]
  );

  const isBusy =
    Boolean(loadingText) ||
    isConvening ||
    pendingStream ||
    Boolean(streamingTurnId) ||
    isCardDrafting;

  // Auto-resume active roundtable session smoothly after returning from Zhihu OAuth (?auth=ok)
  useEffect(() => {
    if (
      !authNotice?.ok ||
      authAutoResumedRef.current ||
      stage !== "input" ||
      !activeSession ||
      activeSession.seats.length === 0 ||
      isBusy
    ) {
      return;
    }
    authAutoResumedRef.current = true;
    sessionEpochRef.current += 1;
    analyzeAbortRef.current?.abort();
    analyzeAbortRef.current = null;
    conveneAbortRef.current?.abort();
    conveneAbortRef.current = null;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    cardAbortRef.current?.abort();
    cardAbortRef.current = null;
    voiceStopRef.current();
    userContextRef.current = activeSession.followUpNote;
    leaningRef.current = activeSession.leaning;
    userTurnSeqRef.current = activeSession.turns.length;
    dispatch({ type: "RESUME_SESSION", session: activeSession });
    toast.success("知乎账号已登录，已自动为你续接刚才的圆桌");
  }, [authNotice?.ok, stage, activeSession, isBusy]);

  const kanshanMood: KanshanMood = useMemo(
    () =>
      deriveKanshanMood({
        loadingText,
        isConvening,
        streamingTurnId,
        speakingSeatId,
        stage,
        isCardDrafting,
      }),
    [loadingText, isConvening, streamingTurnId, speakingSeatId, stage, isCardDrafting]
  );

  const activeQuote = useMemo(() => deriveActiveQuote(turns), [turns]);

  const toggleResonate = useCallback((turn: RoundtableTurn) => {
    dispatch({ type: "TOGGLE_RESONATE", turn });
  }, []);

  const handleInterruptStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    voice.stop();
    dispatch({ type: "STREAM_END" });
    toast("已暂停当前发言，可随时插话追问");
    followUpInputRef.current?.focus();
  };

  useEffect(() => {
    interruptStreamRef.current = handleInterruptStream;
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
      sessionEpochRef,
      streamAbortRef,
      userContextRef,
      voiceModeRef,
      voiceEnqueue: voice.enqueue,
      voiceStop: voice.stop,
      onAssistantTurn: callbacks?.onAssistantTurn,
      onSeatTurnDone: callbacks?.onSeatTurnDone,
    });

  const contextChips = useMemo(() => deriveContextChips(breakdown), [breakdown]);
  const selectedContextParts = useMemo(
    () =>
      userContext
        .split(/[；;]\s*/)
        .map((s) => s.trim())
        .filter(Boolean),
    [userContext]
  );

  const applyUserContext = (nextNote: string, immediate = false) => {
    userContextRef.current = nextNote;
    dispatch({ type: "PATCH", patch: { userContext: nextNote } });
    if (contextEnrichTimerRef.current) {
      clearTimeout(contextEnrichTimerRef.current);
      contextEnrichTimerRef.current = null;
    }
    if (breakdown && seats.length > 0) {
      const runEnrich = () => {
        const trimmed = userContextRef.current.trim();
        const updated = enrichSeatSimilarity(seats, breakdown, {
          followUpNote: trimmed,
          hasUserBackground:
            trimmed.length >= 2 || (!selectedStarterId && breakdown.rawInput.length >= 10),
        });
        dispatch({ type: "UPDATE_SEATS_LIVE", seats: updated });
      };
      if (immediate || nextNote.trim().length === 0) {
        runEnrich();
      } else {
        contextEnrichTimerRef.current = setTimeout(() => {
          contextEnrichTimerRef.current = null;
          runEnrich();
        }, CONTEXT_ENRICH_DEBOUNCE_MS);
      }
    }
  };

  const toggleContextChip = (chip: string) => {
    const parts = userContext
      .split(/[；;]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.includes(chip);
    const nextParts = exists ? parts.filter((p) => p !== chip) : [...parts, chip];
    applyUserContext(nextParts.join("；"), true);
  };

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
    conveneAbortRef.current?.abort();
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    conveneAbortRef.current = controller;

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
            followUpNote: userContextRef.current,
            preferPresetId: opts?.preferPresetId,
          }),
          signal: timed.signal,
        });
        timed.cleanup();
        convened = (await conveneResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (epoch !== sessionEpochRef.current || controller.signal.aborted) return;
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

      const latestNote = userContextRef.current.trim();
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
          leaning: leaningRef.current ?? opts?.initialLeaning,
        },
        [],
        epoch
      );
      if (
        !streamRes.aborted &&
        !streamRes.safetyBlocked &&
        streamRes.turns.length > 0 &&
        epoch === sessionEpochRef.current
      ) {
        dispatch({ type: "INCREMENT_ROUND" });
      }
    } catch (err) {
      timed.cleanup();
      const didTimeout = isTimeoutAbortError(err, timed.isTimedOut());
      if (
        (!didTimeout && err instanceof DOMException && err.name === "AbortError") ||
        epoch !== sessionEpochRef.current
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
      if (conveneAbortRef.current === controller) {
        conveneAbortRef.current = null;
        if (epoch === sessionEpochRef.current) {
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
    analyzeAbortRef.current = controller;

    const savedProfileNote = formatUserProfileSummary(getUserProfileSnapshot());
    userContextRef.current = savedProfileNote;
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
      let bd: DilemmaBreakdown;

      if (cachedBreakdown) {
        timed.cleanup();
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
          signal: timed.signal,
        });
        timed.cleanup();
        const data = await resp.json().catch(() => ({}));
        if (epoch !== sessionEpochRef.current || controller.signal.aborted) return;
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
      leaningRef.current = initialLeaning;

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
        epoch !== sessionEpochRef.current
      ) {
        return;
      }
      dispatch({
        type: "PATCH",
        patch: {
          errorMsg: didTimeout
            ? "议题拆解响应超时（20秒），请稍后重试或点击下方预置议题秒开"
            : err instanceof Error
              ? err.message
              : "请求失败",
          loadingText: null,
        },
      });
    } finally {
      timed.cleanup();
      if (analyzeAbortRef.current === controller) {
        analyzeAbortRef.current = null;
      }
    }
  };

  /**
   * True 0ms Preset Fast-Path: opens static real-Zhihu packs immediately on client
   * and starts streaming `/api/roundtable/turn` directly with `presetId`, skipping
   * the redundant `/api/roundtable/convene` round-trip completely.
   */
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
      if (epoch !== sessionEpochRef.current) return;
    }
    if (!pack || !starter) {
      if (starter) await handleAnalyze(starter.prompt, starter.id);
      return;
    }

    const keepContext = Boolean(opts?.preserveContext);
    const savedProfileNote = formatUserProfileSummary(getUserProfileSnapshot());
    const activeNote = keepContext ? userContextRef.current.trim() : savedProfileNote;
    if (!keepContext) {
      userContextRef.current = savedProfileNote;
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
      keepContext && leaningRef.current && !hasExplicitLeaning
        ? leaningRef.current
        : defaultLeaning;
    leaningRef.current = initialLeaning;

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
          turnId: `user_${(userTurnSeqRef.current += 1)}`,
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
        },
        initialTurns,
        epoch,
        initialShock
          ? {
              onSeatTurnDone: (completedTurn) => {
                if (epoch !== sessionEpochRef.current) return;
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
        epoch === sessionEpochRef.current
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
        epoch !== sessionEpochRef.current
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
    openStarterRef.current = (starterId: string, directConvene: boolean) => {
      void handleOpenStarter(starterId, directConvene);
    };
  });

  const handleCopyInviteLink = async (): Promise<boolean> => {
    const text =
      buildShareDeepLink({
        origin: window.location.origin,
        stage,
        selectedStarterId,
        breakdown,
        card,
      }) ?? window.location.origin;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      dispatch({ type: "PATCH", patch: { linkCopied: true } });
      if (linkCopyTimerRef.current) clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = setTimeout(
        () => dispatch({ type: "PATCH", patch: { linkCopied: false } }),
        2000
      );
    }
    return ok;
  };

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

  const activePresetAuthId =
    selectedStarterId && runtimeMode === "preset_instant" ? selectedStarterId : undefined;

  const handleNextTurn = async (
    customMessage?: string,
    turnMode: "normal" | "clash" | "shock" = "normal",
    overrideTargetSeatId?: string,
    stageMeta?: {
      shockTitle?: string | null;
      clashPair?: { fromIdx: number; toIdx: number; label?: string } | null;
      displayContent?: string;
      onSeatTurnDone?: (turn: RoundtableTurn) => void;
    }
  ): Promise<{ turns: RoundtableTurn[]; aborted: boolean; safetyBlocked: boolean } | null> => {
    if (!breakdown || seats.length === 0 || isBusy) return null;
    const epoch = sessionEpochRef.current;
    const priorTurns = turns;
    const draftFromInput = !customMessage ? userFollowUp : "";
    const msg = (customMessage ?? userFollowUp).trim();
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
            turnId: `user_${(userTurnSeqRef.current += 1)}`,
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
      if (streamRes.safetyBlocked && epoch === sessionEpochRef.current) {
        dispatch({
          type: "PATCH",
          patch: {
            turns: priorTurns,
            ...(draftFromInput ? { userFollowUp: draftFromInput } : {}),
          },
        });
      } else if (
        !streamRes.aborted &&
        !streamRes.safetyBlocked &&
        streamRes.turns.length > nextHistory.length &&
        epoch === sessionEpochRef.current
      ) {
        dispatch({ type: "INCREMENT_ROUND", clearTarget: true });
      }
      return streamRes;
    } catch (err) {
      if (epoch === sessionEpochRef.current) {
        dispatch({
          type: "PATCH",
          patch: {
            pendingStream: false,
            errorMsg: err instanceof Error ? err.message : "生成失败",
            ...(!hasNewAssistantTurn
              ? {
                  turns: priorTurns,
                  ...(draftFromInput ? { userFollowUp: draftFromInput } : {}),
                }
              : {}),
          },
        });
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

  const handleTriggerShock = async (scenario: { id: string; title: string; prompt: string }) => {
    if (!breakdown || seats.length === 0 || isBusy) return;
    const epoch = sessionEpochRef.current;
    const priorCount = turns.length + 1;
    const streamRes = await handleNextTurn(scenario.prompt, "shock", "", {
      shockTitle: scenario.title,
      displayContent: `现实变数推演：如果遇到「${scenario.title}」？`,
      clashPair: null,
      onSeatTurnDone: (completedTurn) => {
        if (epoch !== sessionEpochRef.current) return;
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
    if (!streamRes || streamRes.aborted || streamRes.safetyBlocked || epoch !== sessionEpochRef.current) {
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

  const handleGenerateCard = async () => {
    if (!breakdown || isBusy) return;
    const epoch = sessionEpochRef.current;
    cardAbortRef.current?.abort();
    const controller = new AbortController();
    cardAbortRef.current = controller;

    voice.stop();

    const resonatedPoints = Object.values(resonatedMap);
    const baseLeaningHistory = leaning?.history?.length
      ? leaning.history.filter((m) => m.label !== "散会")
      : leaning
        ? [{ label: "开桌前", value: leaning.initialValue }]
        : [];
    const finalLeaning: UserLeaningSnapshot | undefined = leaning
      ? {
          ...leaning,
          history: [...baseLeaningHistory, { label: "散会", value: leaning.currentValue }],
        }
      : undefined;

    const listeningMirror = buildListeningMirror({
      seats,
      turns,
      resonatedMap,
      leaning: finalLeaning,
      topicKind: breakdown.topicKind,
    });

    // Option A Local-First Drafting Sheet: transition to Stage 3 in 0ms with verified local context
    const draftCard: DecisionCard = {
      dilemmaTitle: breakdown.summary,
      topicKind: breakdown.topicKind,
      topFactors: breakdown.keyFactors,
      optionFits: [],
      commonPitfalls: [],
      hostNote: "",
      sources,
      leaning: finalLeaning,
      resonatedPoints: resonatedPoints.length > 0 ? resonatedPoints : undefined,
      listeningMirror,
      participatingSeatCount: spokenSeatIds.size,
      totalSeatCount: seats.length,
      ...(testedShocks.length > 0 ? { testedShocks } : {}),
      generatedAt: new Date().toISOString(),
    };

    dispatch({ type: "START_CARD_DRAFTING", draftCard });

    const timed = createTimedFetchSignal(controller, CARD_TIMEOUT_MS);
    try {
      const sendCardRequest = (forceStatelessHmac: boolean) =>
        fetch("/api/roundtable/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            breakdown,
            ...buildCompactAuthBody(
              {
                presetId: activePresetAuthId,
                sessionId: serverSessionId,
                seats,
                seatSignature,
              },
              forceStatelessHmac
            ),
            history: turns,
            includeZhida,
            leaning: finalLeaning,
            resonatedPoints,
            ...(testedShocks.length > 0 ? { testedShocks } : {}),
            userContext: userContextRef.current.trim() || undefined,
          }),
          signal: timed.signal,
        });

      let resp = await sendCardRequest(false);
      let data = await resp.json().catch(() => ({}));
      if (
        resp.status === 403 &&
        data?.code === "SESSION_EXPIRED" &&
        !activePresetAuthId &&
        serverSessionId &&
        seatSignature &&
        seats.length > 0
      ) {
        dispatch({ type: "PATCH", patch: { serverSessionId: undefined } });
        resp = await sendCardRequest(true);
        data = await resp.json().catch(() => ({}));
      } else if (resp.status === 403 && data?.code === "SESSION_EXPIRED") {
        dispatch({ type: "PATCH", patch: { serverSessionId: undefined } });
      }
      timed.cleanup();

      if (epoch !== sessionEpochRef.current || controller.signal.aborted) return;
      if (!resp.ok) {
        if (data.safety && data.safety.safe === false) {
          dispatch({
            type: "PATCH",
            patch: {
              safetyBlock: data.safety,
              loadingText: null,
              isCardDrafting: false,
              card: null,
              stage: "roundtable",
            },
          });
          return;
        }
        throw new Error(data.error || "决策卡生成失败");
      }
      const generated = data.card as DecisionCard;
      const cardWithMirror: DecisionCard = {
        ...generated,
        listeningMirror,
        ...(testedShocks.length > 0 ? { testedShocks } : {}),
      };
      const savedEntry = saveRoundtableCard({
        card: cardWithMirror,
        options: breakdown.options,
        seatCount: seats.length,
      });
      if (!savedEntry) {
        toast.warning("决策卡已生成，但本地存储已满，未能自动归档");
      }
      clearActiveSession();
      dispatch({
        type: "CARD_READY",
        card: cardWithMirror,
        savedRecordId: savedEntry?.id ?? null,
      });
    } catch (err) {
      timed.cleanup();
      const didTimeout = isTimeoutAbortError(err, timed.isTimedOut());
      if (
        (!didTimeout && err instanceof DOMException && err.name === "AbortError") ||
        epoch !== sessionEpochRef.current
      ) {
        return;
      }
      const errMsg = didTimeout
        ? "决策卡提炼超时（30秒），已为你保留圆桌记录，请点击重试"
        : err instanceof Error
          ? err.message
          : "决策卡生成失败";
      toast.error(errMsg);
      dispatch({ type: "CARD_DRAFT_FAILED", error: errMsg });
    } finally {
      timed.cleanup();
      if (cardAbortRef.current === controller) {
        cardAbortRef.current = null;
      }
    }
  };

  const handleBackToRoundtable = () => {
    cardAbortRef.current?.abort();
    cardAbortRef.current = null;
    dispatch({
      type: "PATCH",
      patch: {
        isCardDrafting: false,
        ...(isCardDrafting ? { card: null } : {}),
        stage: "roundtable",
      },
    });
  };

  const handleResumeActiveSession = () => {
    if (!activeSession || isBusy) return;
    beginNewSessionEpoch();
    userContextRef.current = activeSession.followUpNote;
    leaningRef.current = activeSession.leaning;
    userTurnSeqRef.current = activeSession.turns.length;
    dispatch({ type: "RESUME_SESSION", session: activeSession });
    toast.success("已续接上次未散场的圆桌");
  };

  const handleEditDilemma = () => {
    beginNewSessionEpoch();
    clearActiveSession();
    dispatch({ type: "EDIT_DILEMMA" });
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(
      () => document.getElementById("dilemma-input")?.focus(),
      40
    );
  };

  const handleRestart = () => {
    beginNewSessionEpoch();
    clearActiveSession();
    userContextRef.current = "";
    leaningRef.current = undefined;
    dispatch({ type: "RESET_ALL" });
  };

  const setDemoMode = useCallback((val: boolean) => dispatch({ type: "PATCH", patch: { demoMode: val } }), []);
  const setStage = useCallback((next: RoundtableStageKey) => dispatch({ type: "PATCH", patch: { stage: next } }), []);
  const setCategoryFilter = useCallback(
    (cat: CategoryFilter) => dispatch({ type: "PATCH", patch: { categoryFilter: cat } }),
    []
  );
  const setUserFollowUp = useCallback(
    (val: string) => dispatch({ type: "PATCH", patch: { userFollowUp: val } }),
    []
  );
  const setTargetSeatId = useCallback(
    (id: string) => dispatch({ type: "PATCH", patch: { targetSeatId: id } }),
    []
  );
  const setIncludeZhida = useCallback(
    (val: boolean) => dispatch({ type: "PATCH", patch: { includeZhida: val } }),
    []
  );
  const setSourceModal = useCallback(
    (payload: SourceModalPayload | null) =>
      dispatch({ type: "PATCH", patch: { sourceModal: payload } }),
    []
  );
  const setAuthNotice = useCallback(
    (notice: { ok: boolean; text: string } | null) =>
      dispatch({ type: "PATCH", patch: { authNotice: notice } }),
    []
  );

  const handleChangeRawInput = useCallback(
    (value: string) => dispatch({ type: "CHANGE_RAW_INPUT", value }),
    []
  );
  const handleOpenSavedCard = (savedCard: DecisionCard, recordId?: string) => {
    beginNewSessionEpoch();
    const resolvedId =
      recordId ??
      savedHistory.find((h) => h.card.generatedAt === savedCard.generatedAt)?.id ??
      null;
    dispatch({
      type: "OPEN_SAVED_CARD",
      card: savedCard,
      savedRecordId: resolvedId,
    });
  };
  const handleChangeInitialLeaning = useCallback(
    (value: number) => dispatch({ type: "SET_INITIAL_LEANING", value }),
    []
  );
  const handleChangeLiveLeaning = useCallback(
    (value: number) => dispatch({ type: "SET_LIVE_LEANING", value }),
    []
  );
  const handleSelectSeat = useCallback(
    (seatId: string) => dispatch({ type: "TOGGLE_SELECT_SEAT", seatId }),
    []
  );
  const handleToggleContextDrawer = useCallback(
    () => dispatch({ type: "PATCH", patch: { showContextDrawer: !showContextDrawer } }),
    [showContextDrawer]
  );
  const handleAskWithWeights = (prompt: string, topSeatId?: string) => {
    void handleNextTurn(prompt, "normal", topSeatId);
  };
  const handleToggleCardAction = (indices: number[]) => {
    if (!card || !activeSavedRecordId) return;
    updateSavedCardActionsById(activeSavedRecordId, indices);
  };
  const handleRecordReturnCheckIn = (val: number) => {
    if (!card || !card.leaning) return;
    if (activeSavedRecordId) {
      const persisted = appendReturnCheckIn(activeSavedRecordId, val);
      if (persisted) {
        dispatch({ type: "PATCH", patch: { card: persisted } });
        toast.success("复盘倾向已记录，心路曲线已更新");
      } else {
        dispatch({ type: "PATCH", patch: { card: buildCardWithReturnCheckIn(card, val) } });
        toast.error("本地存储空间不足，未能保存复盘记录");
      }
    } else {
      dispatch({ type: "PATCH", patch: { card: buildCardWithReturnCheckIn(card, val) } });
      toast.success("复盘倾向已记录，心路曲线已更新");
    }
  };
  const handleDeleteSavedRoundtable = (id: string) => {
    const removed = savedHistory.find((item) => item.id === id);
    deleteSavedRoundtable(id);
    toast.success("已删除该圆桌档案", {
      action: {
        label: "撤销",
        onClick: () => {
          if (removed && restoreSavedRoundtable(removed)) {
            toast.success("已恢复该圆桌档案");
          }
        },
      },
    });
  };
  const handleCheckInSavedCard = (id: string, value: number) => {
    const updated = appendReturnCheckIn(id, value);
    if (updated) {
      toast.success("复盘倾向已记录，心路曲线已更新");
    } else {
      toast.error("本地存储空间不足，未能保存复盘记录");
    }
    return updated;
  };
  const handleReopenTopic = (title: string) => {
    const topicKind = card?.topicKind;
    handleRestart();
    void handleAnalyze(title, undefined, undefined, topicKind);
  };
  const handleStepClick = (key: "input" | "roundtable" | "card") => {
    if (key === "input") {
      if (stage === "card") handleRestart();
      else handleEditDilemma();
    } else if (key === "roundtable" && stage === "card") {
      handleBackToRoundtable();
    } else {
      setStage(key);
    }
  };

  const modeLabel =
    runtimeMode === "live_question_url"
      ? "知乎原问题直连 · 4 席"
      : runtimeMode === "live_question_hybrid"
        ? "原问题答主 + 站内延伸"
        : runtimeMode === "live_llm"
          ? "知乎实时检索 · 智能编排"
          : runtimeMode === "preset_instant"
            ? "真实知乎原帖包 · 秒开"
            : runtimeMode === "live_heuristic"
              ? "知乎实时检索"
              : "预置真实示例降级";

  const containerWidth = stage === "roundtable" ? "max-w-7xl" : "max-w-5xl";
  const stageKeys: Array<"input" | "roundtable" | "card"> = ["input", "roundtable", "card"];
  const currentStepIdx = stage === "input" ? 0 : stage === "card" ? 2 : 1;
  const resonatedCount = Object.keys(resonatedMap).length;
  const handleAuthChange = useCallback(
    (user: ZhihuUserProfile | null) => dispatch({ type: "PATCH", patch: { zhihuUser: user } }),
    []
  );

  const challengeTurnRef = useRef(handleChallengeTurn);
  useEffect(() => {
    challengeTurnRef.current = handleChallengeTurn;
  });
  const stableChallengeTurn = useCallback((turn: RoundtableTurn) => {
    challengeTurnRef.current(turn);
  }, []);

  const shockScenarios = useMemo(() => deriveShockScenarios(breakdown), [breakdown]);
  const rawBiasNudge = useMemo(
    () =>
      isBusy
        ? null
        : detectConfirmationBias({
            seats,
            turns,
            resonatedMap,
            leaning,
            breakdown,
          }),
    [isBusy, seats, turns, resonatedMap, leaning, breakdown]
  );
  const biasNudge =
    rawBiasNudge && !dismissedBiasKeys.includes(rawBiasNudge.key) ? rawBiasNudge : null;

  const reverseQuestion = useMemo(
    () => (isBusy ? null : deriveReverseQuestion(breakdown, seats, turns)),
    [isBusy, breakdown, seats, turns]
  );

  const showLeaningNudge = Boolean(
    leaning &&
      roundIndex >= 1 &&
      leaning.currentValue === leaning.initialValue &&
      !leaningTouched &&
      !isBusy &&
      !biasNudge
  );

  const handleDismissBiasNudge = () => {
    if (!biasNudge) return;
    dispatch({ type: "DISMISS_BIAS_NUDGE", key: biasNudge.key });
  };

  const handleAcceptBiasNudge = (prompt: string, seatId: string) => {
    if (biasNudge) {
      dispatch({ type: "DISMISS_BIAS_NUDGE", key: biasNudge.key });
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

  const shareDeepLink = useMemo(
    () =>
      typeof window === "undefined"
        ? undefined
        : buildShareDeepLink({
            origin: window.location.origin,
            stage,
            selectedStarterId,
            breakdown,
            card,
          }),
    [stage, selectedStarterId, breakdown, card]
  );

  const clearError = useCallback(() => dispatch({ type: "PATCH", patch: { errorMsg: null } }), []);
  const clearSafetyBlock = useCallback(
    () => dispatch({ type: "PATCH", patch: { safetyBlock: null } }),
    []
  );

  const initialCompletedActions = card
    ? ((activeSavedRecordId
        ? savedHistory.find((h) => h.id === activeSavedRecordId)?.completedActionIndices
        : undefined) ??
      savedHistory.find((h) => h.card.generatedAt === card.generatedAt)?.completedActionIndices ??
      savedHistory.find((h) => h.dilemmaTitle === card.dilemmaTitle)?.completedActionIndices ??
      [])
    : [];

  return {
    demoMode,
    setDemoMode,
    stage,
    setStage,
    categoryFilter,
    setCategoryFilter,
    rawInput,
    selectedStarterId,
    userContext,
    breakdown,
    safetyBlock,
    seats,
    evidenceAudit,
    degradedReason,
    fallbackTopicMismatch,
    turns,
    resonatedMap,
    resonatedCount,
    streamingTurnId,
    preparingSpeaker,
    roundIndex,
    userFollowUp,
    setUserFollowUp,
    targetSeatId,
    setTargetSeatId,
    includeZhida,
    setIncludeZhida,
    leaning,
    card,
    isCardDrafting,
    activeSavedRecordId,
    savedHistory,
    activeSession,
    sourceModal,
    setSourceModal,
    hotDilemmas,
    loadingText,
    isConvening,
    pendingStream,
    showContextDrawer,
    errorMsg,
    clearError,
    clearSafetyBlock,
    authNotice,
    setAuthNotice,
    zhihuUser,
    handleAuthChange,
    linkCopied,
    activeShockTitle,
    clashPair,
    seatShockTags,
    shockScenarios,
    biasNudge,
    reverseQuestion,
    shareDeepLink,
    handleDismissBiasNudge,
    handleAcceptBiasNudge,
    handleTriggerShock,
    followUpInputRef,
    voice,
    detectedQuestionUrl,
    sourceMap,
    seatIndexMap,
    spokenSeatIds,
    activePromptChips,
    effectiveSpeakingSpeakerType,
    effectiveSpeakingSeatId,
    filteredStarters,
    isBusy,
    kanshanMood,
    activeQuote,
    contextChips,
    selectedContextParts,
    modeLabel,
    containerWidth,
    stageKeys,
    currentStepIdx,
    showLeaningNudge,
    initialCompletedActions,
    handleAnalyze,
    handleOpenStarter,
    handleConvene,
    handleNextTurn,
    handleChallengeTurn: stableChallengeTurn,
    handleGenerateCard,
    handleBackToRoundtable,
    handleResumeActiveSession,
    handleEditDilemma,
    handleRestart,
    handleInterruptStream,
    toggleResonate,
    applyUserContext,
    toggleContextChip,
    handleCopyInviteLink,
    handleRandomStarter,
    handleChangeRawInput,
    handleOpenSavedCard,
    handleChangeInitialLeaning,
    handleChangeLiveLeaning,
    handleSelectSeat,
    handleToggleContextDrawer,
    handleAskWithWeights,
    handleToggleCardAction,
    handleRecordReturnCheckIn,
    handleReopenTopic,
    handleStepClick,
    clearActiveSession,
    deleteSavedRoundtable: handleDeleteSavedRoundtable,
    appendReturnCheckIn: handleCheckInSavedCard,
  };
}
