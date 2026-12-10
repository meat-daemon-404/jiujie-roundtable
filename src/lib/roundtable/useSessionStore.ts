"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useSyncExternalStore,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
} from "react";
import { toast } from "@/components/ToastHost";
import type { CategoryFilter } from "@/components/LandingView";
import type { SourceModalPayload } from "@/components/SourceDialog";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";
import { buildShareDeepLink, copyTextToClipboard } from "./clipboard";
import {
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  subscribeRoundtableHistory,
} from "./history";
import { STARTER_DILEMMAS } from "./presets-meta";
import {
  INITIAL_ROUNDTABLE_STATE,
  roundtableReducer,
  type RoundtableAction,
  type RoundtableStageKey,
  type RoundtableState,
} from "./roundtable-reducer";
import {
  clearActiveSession,
  getActiveSessionSnapshot,
  getServerActiveSessionSnapshot,
  subscribeActiveSession,
  type ActiveRoundtableSession,
} from "./session";
import { enrichSeatSimilarity } from "./similarity";
import type {
  DilemmaBreakdown,
  RoundtableTurn,
  SavedRoundtableRecord,
  UserLeaningSnapshot,
} from "./types";
import { extractZhihuQuestionUrl } from "./url";

const CONTEXT_ENRICH_DEBOUNCE_MS = 160;

export function createTimedFetchSignal(userController: AbortController, timeoutMs: number): {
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

export function isTimeoutAbortError(err: unknown, timedOut: boolean): boolean {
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

export interface SessionStoreRefs {
  followUpInputRef: RefObject<HTMLInputElement | null>;
  sessionEpochRef: MutableRefObject<number>;
  clearVersionRef: MutableRefObject<number>;
  analyzeAbortRef: MutableRefObject<AbortController | null>;
  conveneAbortRef: MutableRefObject<AbortController | null>;
  streamAbortRef: MutableRefObject<AbortController | null>;
  cardAbortRef: MutableRefObject<AbortController | null>;
  userContextRef: MutableRefObject<string>;
  leaningRef: MutableRefObject<UserLeaningSnapshot | undefined>;
  userTurnSeqRef: MutableRefObject<number>;
  deepLinkAppliedRef: MutableRefObject<boolean>;
  openStarterRef: MutableRefObject<(starterId: string, directConvene: boolean) => void>;
  interruptStreamRef: MutableRefObject<() => void>;
}

export interface UseSessionStoreReturn {
  state: RoundtableState;
  dispatch: Dispatch<RoundtableAction>;
  refs: SessionStoreRefs;
  savedHistory: SavedRoundtableRecord[];
  activeSession: ActiveRoundtableSession | null;
  isBusy: boolean;
  detectedQuestionUrl: string | null;
  sourceMap: Map<string, RoundtableState["sources"][number]>;
  seatIndexMap: Map<string, number>;
  filteredStarters: typeof STARTER_DILEMMAS;
  contextChips: string[];
  selectedContextParts: string[];
  activePresetAuthId: string | undefined;
  beginNewSessionEpoch: () => number;
  clearSessionWithVersion: () => void;
  setAnalyzeAbort: (ctrl: AbortController | null) => void;
  clearAnalyzeAbortIf: (ctrl: AbortController) => void;
  setConveneAbort: (ctrl: AbortController | null) => void;
  clearConveneAbortIf: (ctrl: AbortController) => void;
  abortStreamNow: () => void;
  setCardAbort: (ctrl: AbortController | null) => void;
  clearCardAbortIf: (ctrl: AbortController) => void;
  syncUserContextRef: (value: string) => void;
  syncLeaningRef: (value: UserLeaningSnapshot | undefined) => void;
  nextUserTurnId: () => string;
  bindOpenStarter: (fn: (starterId: string, directConvene: boolean) => void) => void;
  bindInterruptStream: (fn: () => void) => void;
  applyUserContext: (nextNote: string, immediate?: boolean) => void;
  toggleContextChip: (chip: string) => void;
  toggleResonate: (turn: RoundtableTurn) => void;
  handleResumeActiveSession: () => void;
  handleEditDilemma: () => void;
  handleRestart: () => void;
  handleCopyInviteLink: () => Promise<boolean>;
  setDemoMode: (val: boolean) => void;
  setStage: (next: RoundtableStageKey) => void;
  setCategoryFilter: (cat: CategoryFilter) => void;
  setUserFollowUp: (val: string) => void;
  setTargetSeatId: (id: string) => void;
  setIncludeZhida: (val: boolean) => void;
  setSourceModal: (payload: SourceModalPayload | null) => void;
  setAuthNotice: (notice: { ok: boolean; text: string } | null) => void;
  handleChangeRawInput: (value: string) => void;
  handleChangeInitialLeaning: (value: number) => void;
  handleChangeLiveLeaning: (value: number) => void;
  handleSelectSeat: (seatId: string) => void;
  handleToggleContextDrawer: () => void;
  handleAuthChange: (user: ZhihuUserProfile | null) => void;
  clearError: () => void;
  clearSafetyBlock: () => void;
}

export function useSessionStore(voiceStopRef: MutableRefObject<() => void>): UseSessionStoreReturn {
  const [state, dispatch] = useReducer(roundtableReducer, INITIAL_ROUNDTABLE_STATE);
  const {
    stage,
    categoryFilter,
    rawInput,
    selectedStarterId,
    userContext,
    breakdown,
    seats,
    sources,
    runtimeMode,
    streamingTurnId,
    leaning,
    card,
    isCardDrafting,
    loadingText,
    isConvening,
    pendingStream,
    showContextDrawer,
    authNotice,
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
  const clearVersionRef = useRef(0);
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
    };
  }, []);

  useEffect(() => {
    userContextRef.current = userContext;
  }, [userContext]);

  useEffect(() => {
    leaningRef.current = leaning;
  }, [leaning]);

  const beginNewSessionEpoch = useCallback(() => {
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
    return sessionEpochRef.current;
  }, [voiceStopRef]);

  const clearSessionWithVersion = useCallback(() => {
    clearVersionRef.current += 1;
    clearActiveSession();
  }, []);

  const setAnalyzeAbort = useCallback((ctrl: AbortController | null) => {
    analyzeAbortRef.current = ctrl;
  }, []);
  const clearAnalyzeAbortIf = useCallback((ctrl: AbortController) => {
    if (analyzeAbortRef.current === ctrl) analyzeAbortRef.current = null;
  }, []);
  const setConveneAbort = useCallback((ctrl: AbortController | null) => {
    conveneAbortRef.current?.abort();
    streamAbortRef.current?.abort();
    conveneAbortRef.current = ctrl;
  }, []);
  const clearConveneAbortIf = useCallback((ctrl: AbortController) => {
    if (conveneAbortRef.current === ctrl) conveneAbortRef.current = null;
  }, []);
  const abortStreamNow = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
  }, []);
  const setCardAbort = useCallback((ctrl: AbortController | null) => {
    cardAbortRef.current?.abort();
    cardAbortRef.current = ctrl;
  }, []);
  const clearCardAbortIf = useCallback((ctrl: AbortController) => {
    if (cardAbortRef.current === ctrl) cardAbortRef.current = null;
  }, []);
  const syncUserContextRef = useCallback((value: string) => {
    userContextRef.current = value;
  }, []);
  const syncLeaningRef = useCallback((value: UserLeaningSnapshot | undefined) => {
    leaningRef.current = value;
  }, []);
  const nextUserTurnId = useCallback(() => {
    userTurnSeqRef.current += 1;
    return `user_${userTurnSeqRef.current}`;
  }, []);
  const bindOpenStarter = useCallback((fn: (starterId: string, directConvene: boolean) => void) => {
    openStarterRef.current = fn;
  }, []);
  const bindInterruptStream = useCallback((fn: () => void) => {
    interruptStreamRef.current = fn;
  }, []);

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
    beginNewSessionEpoch();
    userContextRef.current = activeSession.followUpNote;
    leaningRef.current = activeSession.leaning;
    userTurnSeqRef.current = activeSession.turns.length;
    dispatch({ type: "RESUME_SESSION", session: activeSession });
    toast.success("知乎账号已登录，已自动为你续接刚才的圆桌");
  }, [authNotice?.ok, stage, activeSession, isBusy, beginNewSessionEpoch]);

  const detectedQuestionUrl = useMemo(() => extractZhihuQuestionUrl(rawInput), [rawInput]);
  const sourceMap = useMemo(() => new Map(sources.map((s) => [s.sourceId, s])), [sources]);
  const seatIndexMap = useMemo(() => new Map(seats.map((s, idx) => [s.seatId, idx])), [seats]);
  const filteredStarters = useMemo(
    () =>
      categoryFilter === "ALL"
        ? STARTER_DILEMMAS
        : STARTER_DILEMMAS.filter((s) => s.category === categoryFilter),
    [categoryFilter]
  );
  const contextChips = useMemo(() => deriveContextChips(breakdown), [breakdown]);
  const selectedContextParts = useMemo(
    () =>
      userContext
        .split(/[；;]\s*/)
        .map((s) => s.trim())
        .filter(Boolean),
    [userContext]
  );
  const activePresetAuthId =
    selectedStarterId && runtimeMode === "preset_instant" ? selectedStarterId : undefined;

  const applyUserContext = useCallback(
    (nextNote: string, immediate = false) => {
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
    },
    [breakdown, seats, selectedStarterId]
  );

  const toggleContextChip = useCallback(
    (chip: string) => {
      const parts = userContext
        .split(/[；;]\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      const exists = parts.includes(chip);
      const nextParts = exists ? parts.filter((p) => p !== chip) : [...parts, chip];
      applyUserContext(nextParts.join("；"), true);
    },
    [userContext, applyUserContext]
  );

  const toggleResonate = useCallback((turn: RoundtableTurn) => {
    dispatch({ type: "TOGGLE_RESONATE", turn });
  }, []);

  const handleResumeActiveSession = useCallback(() => {
    if (!activeSession || isBusy) return;
    beginNewSessionEpoch();
    userContextRef.current = activeSession.followUpNote;
    leaningRef.current = activeSession.leaning;
    userTurnSeqRef.current = activeSession.turns.length;
    dispatch({ type: "RESUME_SESSION", session: activeSession });
    toast.success("已续接上次未散场的圆桌");
  }, [activeSession, isBusy, beginNewSessionEpoch]);

  const handleEditDilemma = useCallback(() => {
    beginNewSessionEpoch();
    clearSessionWithVersion();
    dispatch({ type: "EDIT_DILEMMA" });
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(
      () => document.getElementById("dilemma-input")?.focus(),
      40
    );
  }, [beginNewSessionEpoch, clearSessionWithVersion]);

  const handleRestart = useCallback(() => {
    beginNewSessionEpoch();
    clearSessionWithVersion();
    userContextRef.current = "";
    leaningRef.current = undefined;
    dispatch({ type: "RESET_ALL" });
  }, [beginNewSessionEpoch, clearSessionWithVersion]);

  const handleCopyInviteLink = useCallback(async (): Promise<boolean> => {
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
  }, [stage, selectedStarterId, breakdown, card]);

  const setDemoMode = useCallback(
    (val: boolean) => dispatch({ type: "PATCH", patch: { demoMode: val } }),
    []
  );
  const setStage = useCallback(
    (next: RoundtableStageKey) => dispatch({ type: "PATCH", patch: { stage: next } }),
    []
  );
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
  const handleAuthChange = useCallback(
    (user: ZhihuUserProfile | null) => dispatch({ type: "PATCH", patch: { zhihuUser: user } }),
    []
  );
  const clearError = useCallback(() => dispatch({ type: "PATCH", patch: { errorMsg: null } }), []);
  const clearSafetyBlock = useCallback(
    () => dispatch({ type: "PATCH", patch: { safetyBlock: null } }),
    []
  );

  const refs: SessionStoreRefs = useMemo(
    () => ({
      followUpInputRef,
      sessionEpochRef,
      clearVersionRef,
      analyzeAbortRef,
      conveneAbortRef,
      streamAbortRef,
      cardAbortRef,
      userContextRef,
      leaningRef,
      userTurnSeqRef,
      deepLinkAppliedRef,
      openStarterRef,
      interruptStreamRef,
    }),
    []
  );

  return {
    state,
    dispatch,
    refs,
    savedHistory,
    activeSession,
    isBusy,
    detectedQuestionUrl,
    sourceMap,
    seatIndexMap,
    filteredStarters,
    contextChips,
    selectedContextParts,
    activePresetAuthId,
    beginNewSessionEpoch,
    clearSessionWithVersion,
    setAnalyzeAbort,
    clearAnalyzeAbortIf,
    setConveneAbort,
    clearConveneAbortIf,
    abortStreamNow,
    setCardAbort,
    clearCardAbortIf,
    syncUserContextRef,
    syncLeaningRef,
    nextUserTurnId,
    bindOpenStarter,
    bindInterruptStream,
    applyUserContext,
    toggleContextChip,
    toggleResonate,
    handleResumeActiveSession,
    handleEditDilemma,
    handleRestart,
    handleCopyInviteLink,
    setDemoMode,
    setStage,
    setCategoryFilter,
    setUserFollowUp,
    setTargetSeatId,
    setIncludeZhida,
    setSourceModal,
    setAuthNotice,
    handleChangeRawInput,
    handleChangeInitialLeaning,
    handleChangeLiveLeaning,
    handleSelectSeat,
    handleToggleContextDrawer,
    handleAuthChange,
    clearError,
    clearSafetyBlock,
  };
}
