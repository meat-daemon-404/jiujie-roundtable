"use client";

import { useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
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
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";
import {
  appendReturnCheckIn,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  saveRoundtableCard,
  subscribeRoundtableHistory,
  updateSavedCardActionsById,
} from "@/lib/roundtable/history";
import { getPresetById, STARTER_DILEMMAS } from "@/lib/roundtable/presets";
import {
  INITIAL_ROUNDTABLE_STATE,
  roundtableReducer,
  type RoundtableStageKey,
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
import { useRoundtableEffects } from "@/lib/roundtable/useRoundtableEffects";
import {
  buildCompactAuthBody,
  executeRoundtableTurnStream,
  type TurnStreamPayload,
} from "@/lib/roundtable/useRoundtableStream";
import { useRoundtableVoice } from "@/lib/roundtable/useRoundtableVoice";

export type { RoundtableStageKey };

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
export function useRoundtableController() {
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
    runtimeMode,
    turns,
    resonatedMap,
    streamingTurnId,
    speakingSpeakerType,
    speakingSeatId,
    roundIndex,
    userFollowUp,
    targetSeatId,
    includeZhida,
    leaning,
    leaningTouched,
    card,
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

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);
  const sessionEpochRef = useRef(0);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const conveneAbortRef = useRef<AbortController | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const cardAbortRef = useRef<AbortController | null>(null);
  const linkCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userContextRef = useRef(userContext);
  const leaningRef = useRef(leaning);
  const userTurnSeqRef = useRef(0);
  const deepLinkAppliedRef = useRef(false);
  const openStarterRef = useRef<(starterId: string, directConvene: boolean) => void>(() => {});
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
    deepLinkAppliedRef,
    openStarterRef,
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

  const spokenSeatIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of turns) {
      if (item.seatId && item.turnId !== streamingTurnId) {
        ids.add(item.seatId);
      }
    }
    return ids;
  }, [turns, streamingTurnId]);

  const activePromptChips = useMemo(() => {
    if (!breakdown) {
      return [
        "你当时最难熬的瞬间是什么？",
        "如果重来一次，你会怎么调整选择？",
        "普通人最容易忽略什么隐性代价？",
      ];
    }
    const opt0 = breakdown.options[0] || "第一条路";
    const opt1 = breakdown.options[1] || "另一条路";
    const factor0 = breakdown.keyFactors[0] || "长期成本";
    if (breakdown.topicKind === "public_debate") {
      return [
        `支持「${opt0}」与质疑「${opt1}」的真正分歧焦点在哪？`,
        `关于「${factor0}」，一线从业者最容易忽略什么前提？`,
        "把时间拉长到三年后，哪种判断更可能被现实证伪？",
      ];
    }
    return [
      `先走「${opt0}」再转「${opt1}」，现实可行吗？`,
      `关于「${factor0}」，最容易忽略什么隐性代价？`,
      "如果时光倒流，你会给自己设什么止损线？",
    ];
  }, [breakdown]);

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
    Boolean(streamingTurnId);

  const kanshanMood: KanshanMood = useMemo(() => {
    if (loadingText || isConvening) return "laptop";
    if (streamingTurnId) return speakingSeatId ? "idle" : "sway";
    if (stage === "input") return "wave";
    if (stage === "breakdown") return "idle";
    if (stage === "card") return "dribble";
    return "sway";
  }, [loadingText, isConvening, streamingTurnId, speakingSeatId, stage]);

  const activeQuote = useMemo(() => {
    const latest = [...turns].reverse().find((item) => item.content.trim().length > 0);
    if (!latest) return undefined;
    const stripped = latest.content.replace(CITATION_SPLIT, "").trim();
    return stripped.length > 48 ? `${stripped.slice(0, 48)}…` : stripped;
  }, [turns]);

  const toggleResonate = (turn: RoundtableTurn) => {
    dispatch({ type: "TOGGLE_RESONATE", turn });
  };

  const handleInterruptStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    voice.stop();
    dispatch({ type: "STREAM_END" });
    followUpInputRef.current?.focus();
  };

  const consumeTurnStream = (
    payload: TurnStreamPayload,
    baseTurns: RoundtableTurn[],
    expectedEpoch: number
  ) =>
    executeRoundtableTurnStream(payload, baseTurns, expectedEpoch, {
      dispatch,
      sessionEpochRef,
      streamAbortRef,
      userContextRef,
      voiceModeRef,
      voiceEnqueue: voice.enqueue,
      voiceStop: voice.stop,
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

  const applyUserContext = (nextNote: string) => {
    userContextRef.current = nextNote;
    dispatch({ type: "PATCH", patch: { userContext: nextNote } });
    if (breakdown && seats.length > 0) {
      const trimmed = nextNote.trim();
      const updated = enrichSeatSimilarity(seats, breakdown, {
        followUpNote: trimmed,
        hasUserBackground: trimmed.length >= 2 || (!selectedStarterId && breakdown.rawInput.length >= 10),
      });
      dispatch({ type: "UPDATE_SEATS_LIVE", seats: updated });
    }
  };

  const toggleContextChip = (chip: string) => {
    const parts = userContext
      .split(/[；;]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.includes(chip);
    const nextParts = exists ? parts.filter((p) => p !== chip) : [...parts, chip];
    applyUserContext(nextParts.join("；"));
  };

  const runConveneAndStream = async (
    bd: DilemmaBreakdown,
    opts?: {
      preferPresetId?: string;
      initialLeaning?: UserLeaningSnapshot;
      epoch?: number;
    }
  ) => {
    const epoch = opts?.epoch ?? beginNewSessionEpoch();
    conveneAbortRef.current?.abort();
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    conveneAbortRef.current = controller;

    dispatch({ type: "START_CONVENING" });

    try {
      const conveneResp = await fetch("/api/roundtable/convene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown: bd,
          followUpNote: userContextRef.current,
          preferPresetId: opts?.preferPresetId,
        }),
        signal: controller.signal,
      });
      const convened = await conveneResp.json();
      if (epoch !== sessionEpochRef.current || controller.signal.aborted) return;
      if (!conveneResp.ok) throw new Error(convened.error || "召集失败");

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
        seatSignature: convened.seatSignature || undefined,
        serverSessionId: convened.sessionId || undefined,
        sources: convened.sources || [],
        evidenceAudit: convened.evidenceAudit ?? null,
        degradedReason: convened.degraded ? convened.degradedReason : null,
        runtimeMode: convened.mode || "",
      });

      const streamRes = await consumeTurnStream(
        {
          breakdown: bd,
          seats: enrichedSeats,
          presetId: convened.mode === "preset_instant" ? opts?.preferPresetId : undefined,
          sessionId: convened.sessionId || undefined,
          seatSignature: convened.seatSignature || undefined,
          history: [],
          roundIndex: 0,
          leaning: leaningRef.current ?? opts?.initialLeaning,
        },
        [],
        epoch
      );
      if (!streamRes.aborted && !streamRes.safetyBlocked && epoch === sessionEpochRef.current) {
        dispatch({ type: "INCREMENT_ROUND" });
      }
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        epoch !== sessionEpochRef.current
      ) {
        return;
      }
      dispatch({
        type: "CONVENE_FAILED",
        error: err instanceof Error ? err.message : "召集失败",
      });
    } finally {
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

    userContextRef.current = "";
    const qUrl = explicitQuestionUrl || extractZhihuQuestionUrl(text) || undefined;
    dispatch({
      type: "START_ANALYZE",
      rawInput: text,
      starterId,
      loadingText: qUrl
        ? "刘看山正在直连读取该知乎问题并召集答主入座…"
        : "刘看山正在拆解你的问题并准备组局…",
    });

    try {
      const resp = await fetch("/api/roundtable/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawInput: text,
          questionUrl: qUrl,
          preferredTopicKind,
        }),
        signal: controller.signal,
      });
      const data = await resp.json();
      if (epoch !== sessionEpochRef.current || controller.signal.aborted) return;
      if (!resp.ok) throw new Error(data.error || "拆解失败");

      if (data.safe === false) {
        dispatch({ type: "PATCH", patch: { safetyBlock: data.safety, loadingText: null } });
        return;
      }

      const bd = data.breakdown as DilemmaBreakdown;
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
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        epoch !== sessionEpochRef.current
      ) {
        return;
      }
      dispatch({
        type: "PATCH",
        patch: {
          errorMsg: err instanceof Error ? err.message : "请求失败",
          loadingText: null,
        },
      });
    } finally {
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
    opts?: { preserveContext?: boolean }
  ) => {
    const pack = getPresetById(starterId);
    const starter = STARTER_DILEMMAS.find((s) => s.id === starterId);
    if (!pack || !starter) {
      if (starter) await handleAnalyze(starter.prompt, starter.id);
      return;
    }

    const epoch = beginNewSessionEpoch();
    const keepContext = Boolean(opts?.preserveContext);
    const activeNote = keepContext ? userContextRef.current.trim() : "";
    if (!keepContext) {
      userContextRef.current = "";
    }
    const defaultLeaning: UserLeaningSnapshot = {
      initialValue: 50,
      currentValue: 50,
      leftOption: pack.breakdown.options[0] || "路径 A",
      rightOption: pack.breakdown.options[1] || "路径 B",
      history: [{ label: "开桌前", value: 50 }],
    };
    const initialLeaning: UserLeaningSnapshot =
      keepContext && leaningRef.current ? leaningRef.current : defaultLeaning;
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

    try {
      const streamRes = await consumeTurnStream(
        {
          breakdown: pack.breakdown,
          seats: enrichedSeats,
          presetId: starterId,
          history: [],
          roundIndex: 0,
          leaning: initialLeaning,
        },
        [],
        epoch
      );
      if (!streamRes.aborted && !streamRes.safetyBlocked && epoch === sessionEpochRef.current) {
        dispatch({ type: "INCREMENT_ROUND" });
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

  const handleCopyInviteLink = async () => {
    const shareUrl = new URL(window.location.origin);
    if (selectedStarterId) {
      shareUrl.searchParams.set("starter", selectedStarterId);
    } else if (breakdown?.sourceQuestionUrl) {
      shareUrl.searchParams.set("q", breakdown.sourceQuestionUrl);
    } else if (breakdown?.summary) {
      shareUrl.searchParams.set("q", breakdown.summary);
    }
    const text = shareUrl.toString();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    dispatch({ type: "PATCH", patch: { linkCopied: true } });
    if (linkCopyTimerRef.current) clearTimeout(linkCopyTimerRef.current);
    linkCopyTimerRef.current = setTimeout(
      () => dispatch({ type: "PATCH", patch: { linkCopied: false } }),
      2000
    );
  };

  const handleRandomStarter = () => {
    if (isBusy || STARTER_DILEMMAS.length === 0) return;
    const pick = STARTER_DILEMMAS[Math.floor(Math.random() * STARTER_DILEMMAS.length)];
    void handleOpenStarter(pick.id, true);
  };

  const handleConvene = async (forceLive = false) => {
    if (!breakdown) return;
    if (!forceLive && selectedStarterId && getPresetById(selectedStarterId)) {
      await handleOpenStarter(selectedStarterId, true, { preserveContext: true });
      return;
    }
    await runConveneAndStream(breakdown, {
      preferPresetId: forceLive ? undefined : selectedStarterId,
      initialLeaning: leaning,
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
    }
  ): Promise<{ turns: RoundtableTurn[]; aborted: boolean; safetyBlocked: boolean } | null> => {
    if (!breakdown || seats.length === 0 || isBusy) return null;
    const epoch = sessionEpochRef.current;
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
        epoch
      );
      if (!streamRes.aborted && !streamRes.safetyBlocked && epoch === sessionEpochRef.current) {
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
        displayContent: `⚡ 针对「${turn.speakerName}」的观点“${snippet}”，请「${opponent.label}」说说另一面。`,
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
      displayContent: `💥 现实变数推演：如果遇到「${scenario.title}」？`,
      clashPair: null,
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
    dispatch({
      type: "PATCH",
      patch: {
        errorMsg: null,
        loadingText:
          breakdown.topicKind === "public_debate"
            ? "刘看山正在把各方亲历观点整理成多方观点复盘卡…"
            : "刘看山正在把本场圆桌精华整理成你的个人决策卡…",
      },
    });

    try {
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
            userContext: userContextRef.current.trim() || undefined,
          }),
          signal: controller.signal,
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
        resp = await sendCardRequest(true);
        data = await resp.json().catch(() => ({}));
      }

      if (epoch !== sessionEpochRef.current || controller.signal.aborted) return;
      if (!resp.ok) {
        if (data.safety && data.safety.safe === false) {
          dispatch({ type: "PATCH", patch: { safetyBlock: data.safety, loadingText: null } });
          return;
        }
        throw new Error(data.error || "决策卡生成失败");
      }
      const generated = data.card as DecisionCard;
      const listeningMirror = buildListeningMirror({
        seats,
        turns,
        resonatedMap,
        leaning: finalLeaning,
        topicKind: breakdown.topicKind,
      });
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
      clearActiveSession();
      dispatch({
        type: "CARD_READY",
        card: cardWithMirror,
        savedRecordId: savedEntry?.id ?? null,
      });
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
          errorMsg: err instanceof Error ? err.message : "决策卡生成失败",
          loadingText: null,
        },
      });
    } finally {
      if (cardAbortRef.current === controller) {
        cardAbortRef.current = null;
      }
    }
  };

  const handleResumeActiveSession = () => {
    if (!activeSession || isBusy) return;
    beginNewSessionEpoch();
    userContextRef.current = activeSession.followUpNote;
    leaningRef.current = activeSession.leaning;
    userTurnSeqRef.current = activeSession.turns.length;
    dispatch({ type: "RESUME_SESSION", session: activeSession });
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

  const setDemoMode = (val: boolean) => dispatch({ type: "PATCH", patch: { demoMode: val } });
  const setStage = (next: RoundtableStageKey) => dispatch({ type: "PATCH", patch: { stage: next } });
  const setCategoryFilter = (cat: CategoryFilter) =>
    dispatch({ type: "PATCH", patch: { categoryFilter: cat } });
  const setUserFollowUp = (val: string) => dispatch({ type: "PATCH", patch: { userFollowUp: val } });
  const setTargetSeatId = (id: string) => dispatch({ type: "PATCH", patch: { targetSeatId: id } });
  const setIncludeZhida = (val: boolean) => dispatch({ type: "PATCH", patch: { includeZhida: val } });
  const setSourceModal = (payload: SourceModalPayload | null) =>
    dispatch({ type: "PATCH", patch: { sourceModal: payload } });
  const setAuthNotice = (notice: { ok: boolean; text: string } | null) =>
    dispatch({ type: "PATCH", patch: { authNotice: notice } });

  const handleChangeRawInput = (value: string) => dispatch({ type: "CHANGE_RAW_INPUT", value });
  const handleOpenSavedCard = (savedCard: DecisionCard, recordId?: string) => {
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
  const handleChangeInitialLeaning = (value: number) =>
    dispatch({ type: "SET_INITIAL_LEANING", value });
  const handleChangeLiveLeaning = (value: number) => dispatch({ type: "SET_LIVE_LEANING", value });
  const handleSelectSeat = (seatId: string) => dispatch({ type: "TOGGLE_SELECT_SEAT", seatId });
  const handleToggleContextDrawer = () =>
    dispatch({ type: "PATCH", patch: { showContextDrawer: !showContextDrawer } });
  const handleAskWithWeights = (prompt: string, topSeatId?: string) => {
    void handleNextTurn(prompt, "normal", topSeatId);
  };
  const handleToggleCardAction = (indices: number[]) => {
    if (!card || !activeSavedRecordId) return;
    updateSavedCardActionsById(activeSavedRecordId, indices);
  };
  const handleRecordReturnCheckIn = (val: number) => {
    if (!card || !activeSavedRecordId) return;
    const updated = appendReturnCheckIn(activeSavedRecordId, val);
    if (updated) dispatch({ type: "PATCH", patch: { card: updated } });
  };
  const handleReopenTopic = (title: string) => {
    handleRestart();
    void handleAnalyze(title);
  };
  const handleStepClick = (key: "input" | "roundtable" | "card") => {
    if (key === "input") {
      if (stage === "card") handleRestart();
      else handleEditDilemma();
    } else {
      setStage(key);
    }
  };

  const modeLabel =
    runtimeMode === "live_question_url"
      ? "🔗 知乎原问题直连 · 4 席"
      : runtimeMode === "live_question_hybrid"
        ? "🔗 原问题答主 + 站内延伸"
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
  const handleAuthChange = (user: ZhihuUserProfile | null) =>
    dispatch({ type: "PATCH", patch: { zhihuUser: user } });

  const shockScenarios = useMemo(() => deriveShockScenarios(breakdown), [breakdown]);
  const rawBiasNudge = useMemo(
    () =>
      detectConfirmationBias({
        seats,
        turns,
        resonatedMap,
        leaning,
        breakdown,
      }),
    [seats, turns, resonatedMap, leaning, breakdown]
  );
  const biasNudge =
    rawBiasNudge && !dismissedBiasKeys.includes(rawBiasNudge.key) ? rawBiasNudge : null;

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

  const shareDeepLink = useMemo(() => {
    if (typeof window === "undefined") return undefined;
    const shareUrl = new URL(window.location.origin);
    if (stage === "card" && card && !breakdown && !selectedStarterId) {
      shareUrl.searchParams.set("q", card.dilemmaTitle);
      return shareUrl.toString();
    }
    if (selectedStarterId) {
      shareUrl.searchParams.set("starter", selectedStarterId);
      return shareUrl.toString();
    }
    if (breakdown?.sourceQuestionUrl) {
      shareUrl.searchParams.set("q", breakdown.sourceQuestionUrl);
      return shareUrl.toString();
    }
    const topic = card?.dilemmaTitle || breakdown?.summary;
    if (topic) {
      shareUrl.searchParams.set("q", topic);
      return shareUrl.toString();
    }
    return undefined;
  }, [stage, selectedStarterId, breakdown, card]);

  const clearError = () => dispatch({ type: "PATCH", patch: { errorMsg: null } });
  const clearSafetyBlock = () => dispatch({ type: "PATCH", patch: { safetyBlock: null } });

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
    turns,
    resonatedMap,
    resonatedCount,
    streamingTurnId,
    roundIndex,
    userFollowUp,
    setUserFollowUp,
    targetSeatId,
    setTargetSeatId,
    includeZhida,
    setIncludeZhida,
    leaning,
    card,
    savedHistory,
    activeSession,
    sourceModal,
    setSourceModal,
    hotDilemmas,
    loadingText,
    isConvening,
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
    shareDeepLink,
    handleDismissBiasNudge,
    handleAcceptBiasNudge,
    handleTriggerShock,
    transcriptEndRef,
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
    handleChallengeTurn,
    handleGenerateCard,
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
    deleteSavedRoundtable,
    appendReturnCheckIn,
  };
}
