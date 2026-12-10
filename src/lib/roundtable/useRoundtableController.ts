"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { KanshanMood } from "@/components/KanshanHost";
import type { PendingVoiceAction, VoiceControllerApi } from "@/components/VoiceEngineBridge";
import { deriveShockScenarios, detectConfirmationBias } from "./bias-mirror";
import { buildShareDeepLink } from "./clipboard";
import { deriveReverseQuestion } from "./reverse-question";
import type { RoundtableStageKey } from "./roundtable-reducer";
import {
  deriveActiveQuote,
  deriveKanshanMood,
  derivePromptChips,
  deriveSpokenSeatIds,
} from "./roundtable-view-model";
import type { PlaybackSpeed, VoiceQueueItem, VoiceTonePreset } from "./useRoundtableVoice";
import { useCardActions } from "./useCardActions";
import { useRoundtableEffects } from "./useRoundtableEffects";
import { useSessionStore } from "./useSessionStore";
import { useTurnEngine, type OpenStarterOptions } from "./useTurnEngine";

export type { RoundtableStageKey, OpenStarterOptions };

function subscribeNoop() {
  return () => {};
}

function getSpeechSupportedSnapshot(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function getSpeechSupportedServerSnapshot(): boolean {
  return false;
}

/**
 * Slim top-level client orchestration hook composing:
 * - `useSessionStore` (FSM reducer, snapshots, clearVersion anti-resurrection, context)
 * - `useTurnEngine` (analyze, convene, 0ms preset fast-path, streaming turns, draftRestore)
 * - `useCardActions` (decision card synthesis, archive, return check-ins)
 * - Lazy-loaded `VoiceEngineBridge` (0 bytes of 796L voice hook until first audio click)
 */
export function useRoundtableController(options?: {
  isExternalModalOpen?: boolean;
  toneMode?: "calm" | "warm_night";
}) {
  const speechSupported = useSyncExternalStore(
    subscribeNoop,
    getSpeechSupportedSnapshot,
    getSpeechSupportedServerSnapshot
  );

  const [voiceEngineRequested, setVoiceEngineRequested] = useState(false);
  const [pendingVoiceAction, setPendingVoiceAction] = useState<PendingVoiceAction | null>(null);
  const [liveVoice, setLiveVoice] = useState<VoiceControllerApi | null>(null);

  const requestVoiceEngine = useCallback((action: PendingVoiceAction) => {
    setPendingVoiceAction(action);
    setVoiceEngineRequested(true);
  }, []);

  const noop = useCallback(() => {}, []);
  const voice: VoiceControllerApi = useMemo(() => {
    if (liveVoice) return liveVoice;
    return {
      supported: speechSupported,
      distinctVoiceCount: 0,
      availableVoices: [],
      selectedVoiceName: "auto",
      tonePreset: "natural" as VoiceTonePreset,
      voiceMode: false,
      speakingTurnId: null,
      playbackRate: 1 as PlaybackSpeed,
      queuedCount: 0,
      toggleVoiceMode: () => requestVoiceEngine({ kind: "toggleVoiceMode" }),
      cyclePlaybackRate: () => requestVoiceEngine({ kind: "cyclePlaybackRate" }),
      setPlaybackRate: (rate: PlaybackSpeed) =>
        requestVoiceEngine({ kind: "setPlaybackRate", rate }),
      setSelectedVoiceName: (voiceName: string) =>
        requestVoiceEngine({ kind: "setSelectedVoiceName", voiceName }),
      setTonePreset: (preset: VoiceTonePreset) =>
        requestVoiceEngine({ kind: "setTonePreset", preset }),
      stop: noop,
      skipNext: noop,
      enqueue: noop,
      speakNow: (item: VoiceQueueItem) => requestVoiceEngine({ kind: "speakNow", item }),
      playAll: (items: VoiceQueueItem[]) => requestVoiceEngine({ kind: "playAll", items }),
    };
  }, [liveVoice, speechSupported, requestVoiceEngine, noop]);

  const voiceModeRef = useRef(false);
  const voiceStopRef = useRef(voice.stop);
  const voiceEnqueueRef = useRef(voice.enqueue);
  const toneModeRef = useRef<"calm" | "warm_night" | undefined>(options?.toneMode);

  useEffect(() => {
    voiceModeRef.current = voice.voiceMode;
    voiceStopRef.current = voice.stop;
    voiceEnqueueRef.current = voice.enqueue;
  }, [voice.voiceMode, voice.stop, voice.enqueue]);

  useEffect(() => {
    toneModeRef.current = options?.toneMode;
  }, [options?.toneMode]);

  const store = useSessionStore(voiceStopRef);
  const { state, dispatch, refs, isBusy } = store;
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
  } = state;

  useRoundtableEffects({
    state,
    dispatch,
    voiceSpeakingTurnId: voice.speakingTurnId,
    voiceStopRef,
    onInterruptStreamRef: refs.interruptStreamRef,
    deepLinkAppliedRef: refs.deepLinkAppliedRef,
    openStarterRef: refs.openStarterRef,
    clearVersionRef: refs.clearVersionRef,
    isExternalModalOpen: options?.isExternalModalOpen,
  });

  const spokenSeatIds = useMemo(
    () => deriveSpokenSeatIds(turns, streamingTurnId),
    [turns, streamingTurnId]
  );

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

  const turnEngine = useTurnEngine({
    store,
    voiceModeRef,
    voiceEnqueueRef,
    voiceStopRef,
    toneModeRef,
    spokenSeatIds,
    biasNudgeKey: biasNudge?.key ?? null,
  });

  const cardActions = useCardActions({
    store,
    voiceStopRef,
    spokenSeatIds,
    onAnalyzeTopic: turnEngine.handleAnalyze,
  });

  const activePromptChips = useMemo(() => derivePromptChips(breakdown), [breakdown]);

  const voiceActiveTurn = useMemo(
    () =>
      voice.speakingTurnId
        ? turns.find((item) => item.turnId === voice.speakingTurnId)
        : undefined,
    [voice.speakingTurnId, turns]
  );

  const effectiveSpeakingSpeakerType: "host" | "seat" | null =
    speakingSpeakerType ??
    (voiceActiveTurn && voiceActiveTurn.speakerType !== "user"
      ? voiceActiveTurn.speakerType
      : null);

  const effectiveSpeakingSeatId: string | null = speakingSeatId ?? voiceActiveTurn?.seatId ?? null;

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
  const shockScenarios = useMemo(() => deriveShockScenarios(breakdown), [breakdown]);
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

  return {
    demoMode,
    setDemoMode: store.setDemoMode,
    stage,
    setStage: store.setStage,
    categoryFilter,
    setCategoryFilter: store.setCategoryFilter,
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
    setUserFollowUp: store.setUserFollowUp,
    draftRestore: turnEngine.draftRestore,
    targetSeatId,
    setTargetSeatId: store.setTargetSeatId,
    includeZhida,
    setIncludeZhida: store.setIncludeZhida,
    leaning,
    card,
    isCardDrafting,
    activeSavedRecordId,
    savedHistory: store.savedHistory,
    activeSession: store.activeSession,
    sourceModal,
    setSourceModal: store.setSourceModal,
    hotDilemmas,
    loadingText,
    isConvening,
    pendingStream,
    showContextDrawer,
    errorMsg,
    clearError: store.clearError,
    clearSafetyBlock: store.clearSafetyBlock,
    authNotice,
    setAuthNotice: store.setAuthNotice,
    zhihuUser,
    handleAuthChange: store.handleAuthChange,
    linkCopied,
    activeShockTitle,
    clashPair,
    seatShockTags,
    shockScenarios,
    biasNudge,
    reverseQuestion,
    shareDeepLink,
    handleDismissBiasNudge: turnEngine.handleDismissBiasNudge,
    handleAcceptBiasNudge: turnEngine.handleAcceptBiasNudge,
    handleTriggerShock: turnEngine.handleTriggerShock,
    followUpInputRef: refs.followUpInputRef,
    voice,
    voiceEngineRequested,
    pendingVoiceAction,
    setLiveVoice,
    detectedQuestionUrl: store.detectedQuestionUrl,
    sourceMap: store.sourceMap,
    seatIndexMap: store.seatIndexMap,
    spokenSeatIds,
    activePromptChips,
    effectiveSpeakingSpeakerType,
    effectiveSpeakingSeatId,
    filteredStarters: store.filteredStarters,
    isBusy,
    kanshanMood,
    activeQuote,
    contextChips: store.contextChips,
    selectedContextParts: store.selectedContextParts,
    modeLabel,
    containerWidth,
    stageKeys,
    currentStepIdx,
    showLeaningNudge,
    initialCompletedActions: cardActions.initialCompletedActions,
    handleAnalyze: turnEngine.handleAnalyze,
    handleOpenStarter: turnEngine.handleOpenStarter,
    handleConvene: turnEngine.handleConvene,
    handleNextTurn: turnEngine.handleNextTurn,
    handleChallengeTurn: turnEngine.handleChallengeTurn,
    handleGenerateCard: cardActions.handleGenerateCard,
    handleBackToRoundtable: cardActions.handleBackToRoundtable,
    handleResumeActiveSession: store.handleResumeActiveSession,
    handleEditDilemma: store.handleEditDilemma,
    handleRestart: store.handleRestart,
    handleInterruptStream: turnEngine.handleInterruptStream,
    toggleResonate: store.toggleResonate,
    applyUserContext: store.applyUserContext,
    toggleContextChip: store.toggleContextChip,
    handleCopyInviteLink: store.handleCopyInviteLink,
    handleRandomStarter: turnEngine.handleRandomStarter,
    handleChangeRawInput: store.handleChangeRawInput,
    handleOpenSavedCard: cardActions.handleOpenSavedCard,
    handleChangeInitialLeaning: store.handleChangeInitialLeaning,
    handleChangeLiveLeaning: store.handleChangeLiveLeaning,
    handleSelectSeat: store.handleSelectSeat,
    handleToggleContextDrawer: store.handleToggleContextDrawer,
    handleAskWithWeights: turnEngine.handleAskWithWeights,
    handleToggleCardAction: cardActions.handleToggleCardAction,
    handleRecordReturnCheckIn: cardActions.handleRecordReturnCheckIn,
    handleReopenTopic: cardActions.handleReopenTopic,
    handleStepClick: cardActions.handleStepClick,
    clearActiveSession: store.clearSessionWithVersion,
    deleteSavedRoundtable: cardActions.handleDeleteSavedRoundtable,
    appendReturnCheckIn: cardActions.handleCheckInSavedCard,
  };
}
