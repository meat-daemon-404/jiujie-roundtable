import type { CategoryFilter, HotDilemmaItem } from "@/components/LandingView";
import type { SourceModalPayload } from "@/components/SourceDialog";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";
import { CITATION_SPLIT } from "./constants";
import type { ActiveRoundtableSession } from "./session";
import type {
  DecisionCard,
  DilemmaBreakdown,
  EvidenceAudit,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  SafetyCheckResult,
  ShockTestSummary,
  SourceReference,
  UserLeaningSnapshot,
} from "./types";

export type RoundtableStageKey = "input" | "breakdown" | "roundtable" | "card";

export interface RoundtableState {
  // Persistent UI preferences / global shell state
  demoMode: boolean;
  categoryFilter: CategoryFilter;
  hotDilemmas: HotDilemmaItem[];
  authNotice: { ok: boolean; text: string } | null;
  zhihuUser: ZhihuUserProfile | null;

  // Stage & session lifecycle
  stage: RoundtableStageKey;
  rawInput: string;
  selectedStarterId?: string;
  userContext: string;
  breakdown: DilemmaBreakdown | null;
  safetyBlock: SafetyCheckResult | null;

  // Roundtable seats & evidence
  seats: RoundtableSeat[];
  seatSignature?: string;
  serverSessionId?: string;
  sources: SourceReference[];
  evidenceAudit: EvidenceAudit | null;
  degradedReason: string | null;
  fallbackTopicMismatch: boolean;
  runtimeMode: string;

  // Conversation & streaming state
  turns: RoundtableTurn[];
  resonatedMap: Record<string, ResonatedPoint>;
  streamingTurnId: string | null;
  preparingSpeaker: { seatId: string; speakerName: string } | null;
  speakingSpeakerType: "host" | "seat" | null;
  speakingSeatId: string | null;
  roundIndex: number;

  // Interactive controls
  userFollowUp: string;
  targetSeatId: string;
  includeZhida: boolean;
  leaning?: UserLeaningSnapshot;
  leaningTouched: boolean;
  card: DecisionCard | null;
  isCardDrafting: boolean;

  // Transient UI states
  sourceModal: SourceModalPayload | null;
  loadingText: string | null;
  isConvening: boolean;
  pendingStream: boolean;
  activeSavedRecordId: string | null;
  showContextDrawer: boolean;
  errorMsg: string | null;
  linkCopied: boolean;

  // Signature differentiator stage states (Shock sandbox, clash arc, anti-bias dismiss)
  activeShockTitle: string | null;
  clashPair: { fromIdx: number; toIdx: number; label?: string } | null;
  dismissedBiasKeys: string[];
  seatShockTags: Record<string, { badge: string; tone: "shield" | "warn" | "honest" | "neutral" }>;
  testedShocks: ShockTestSummary[];
}

export const INITIAL_ROUNDTABLE_STATE: RoundtableState = {
  demoMode: false,
  categoryFilter: "ALL",
  hotDilemmas: [],
  authNotice: null,
  zhihuUser: null,

  stage: "input",
  rawInput: "",
  selectedStarterId: undefined,
  userContext: "",
  breakdown: null,
  safetyBlock: null,

  seats: [],
  seatSignature: undefined,
  serverSessionId: undefined,
  sources: [],
  evidenceAudit: null,
  degradedReason: null,
  fallbackTopicMismatch: false,
  runtimeMode: "",

  turns: [],
  resonatedMap: {},
  streamingTurnId: null,
  preparingSpeaker: null,
  speakingSpeakerType: null,
  speakingSeatId: null,
  roundIndex: 0,

  userFollowUp: "",
  targetSeatId: "",
  includeZhida: false,
  leaning: undefined,
  leaningTouched: false,
  card: null,
  isCardDrafting: false,

  sourceModal: null,
  loadingText: null,
  isConvening: false,
  pendingStream: false,
  activeSavedRecordId: null,
  showContextDrawer: false,
  errorMsg: null,
  linkCopied: false,

  activeShockTitle: null,
  clashPair: null,
  dismissedBiasKeys: [],
  seatShockTags: {},
  testedShocks: [],
};

export type RoundtableAction =
  | { type: "PATCH"; patch: Partial<RoundtableState> }
  | { type: "CHANGE_RAW_INPUT"; value: string }
  | { type: "START_ANALYZE"; rawInput: string; starterId?: string; loadingText: string }
  | {
      type: "ANALYZE_READY";
      breakdown: DilemmaBreakdown;
      leaning: UserLeaningSnapshot;
      goToAgenda?: boolean;
    }
  | {
      type: "PREPARE_STARTER_AGENDA";
      rawInput: string;
      starterId: string;
      breakdown: DilemmaBreakdown;
      leaning: UserLeaningSnapshot;
    }
  | {
      type: "OPEN_STARTER_OPTIMISTIC";
      rawInput: string;
      starterId: string;
      breakdown: DilemmaBreakdown;
      leaning: UserLeaningSnapshot;
      seats: RoundtableSeat[];
      sources: SourceReference[];
      evidenceAudit: EvidenceAudit;
      preserveContext?: boolean;
    }
  | { type: "START_CONVENING" }
  | {
      type: "SEATS_READY";
      seats: RoundtableSeat[];
      seatSignature?: string;
      serverSessionId?: string;
      sources?: SourceReference[];
      evidenceAudit?: EvidenceAudit | null;
      degradedReason?: string | null;
      fallbackTopicMismatch?: boolean;
      runtimeMode?: string;
    }
  | { type: "UPDATE_SEATS_LIVE"; seats: RoundtableSeat[] }
  | { type: "CONVENE_FAILED"; error: string }
  | { type: "SET_TURNS"; turns: RoundtableTurn[]; clearFollowUp?: boolean }
  | {
      type: "STREAM_TURN_PREPARING";
      seatId: string;
      speakerName: string;
    }
  | {
      type: "STREAM_TURN_START";
      turn: RoundtableTurn;
      turns: RoundtableTurn[];
    }
  | { type: "STREAM_TURNS_UPDATE"; turns: RoundtableTurn[] }
  | { type: "STREAM_SAFETY_BLOCK"; safety: SafetyCheckResult }
  | { type: "STREAM_END" }
  | { type: "INCREMENT_ROUND"; clearTarget?: boolean }
  | { type: "TOGGLE_RESONATE"; turn: RoundtableTurn }
  | { type: "SET_INITIAL_LEANING"; value: number }
  | { type: "SET_LIVE_LEANING"; value: number }
  | { type: "TOGGLE_SELECT_SEAT"; seatId: string }
  | {
      type: "UPSERT_SEAT_SHOCK_TAG";
      seatId: string;
      tag: { badge: string; tone: "shield" | "warn" | "honest" | "neutral" };
    }
  | {
      type: "RECORD_SHOCK_RESULT";
      title: string;
      seatShockTags: Record<string, { badge: string; tone: "shield" | "warn" | "honest" | "neutral" }>;
      reactions: Array<{
        seatLabel: string;
        badge: string;
        tone: "shield" | "warn" | "honest" | "neutral";
      }>;
    }
  | { type: "DISMISS_BIAS_NUDGE"; key: string }
  | { type: "START_CARD_DRAFTING"; draftCard: DecisionCard }
  | { type: "CARD_DRAFT_FAILED"; error: string }
  | { type: "CARD_READY"; card: DecisionCard; savedRecordId?: string | null }
  | { type: "OPEN_SAVED_CARD"; card: DecisionCard; savedRecordId?: string | null }
  | { type: "RESUME_SESSION"; session: ActiveRoundtableSession }
  | { type: "EDIT_DILEMMA" }
  | { type: "RESET_ALL" };

/**
 * Pure finite-state-machine reducer for 「纠结圆桌」.
 * Guarantees atomic cross-stage transitions with zero ghost state leakage.
 */
export function roundtableReducer(
  state: RoundtableState,
  action: RoundtableAction
): RoundtableState {
  switch (action.type) {
    case "PATCH":
      return { ...state, ...action.patch };

    case "CHANGE_RAW_INPUT":
      return { ...state, rawInput: action.value, selectedStarterId: undefined };

    case "START_ANALYZE":
      return {
        ...state,
        rawInput: action.rawInput,
        selectedStarterId: action.starterId,
        userContext: "",
        leaningTouched: false,
        errorMsg: null,
        safetyBlock: null,
        resonatedMap: {},
        loadingText: action.loadingText,
      };

    case "ANALYZE_READY":
      return {
        ...state,
        breakdown: action.breakdown,
        leaning: action.leaning,
        ...(action.goToAgenda ? { stage: "breakdown" as const, loadingText: null } : {}),
      };

    case "PREPARE_STARTER_AGENDA":
      return {
        ...state,
        rawInput: action.rawInput,
        selectedStarterId: action.starterId,
        userContext: "",
        leaningTouched: false,
        errorMsg: null,
        safetyBlock: null,
        resonatedMap: {},
        loadingText: null,
        isConvening: false,
        pendingStream: false,
        streamingTurnId: null,
        preparingSpeaker: null,
        speakingSpeakerType: null,
        speakingSeatId: null,
        fallbackTopicMismatch: false,
        isCardDrafting: false,
        breakdown: action.breakdown,
        leaning: action.leaning,
        stage: "breakdown",
      };

    case "OPEN_STARTER_OPTIMISTIC":
      return {
        ...state,
        rawInput: action.rawInput,
        selectedStarterId: action.starterId,
        userContext: action.preserveContext ? state.userContext : "",
        leaningTouched: action.preserveContext ? state.leaningTouched : false,
        errorMsg: null,
        safetyBlock: null,
        resonatedMap: {},
        breakdown: action.breakdown,
        leaning: action.leaning,
        seats: action.seats,
        seatSignature: undefined,
        serverSessionId: undefined,
        sources: action.sources,
        evidenceAudit: action.evidenceAudit,
        degradedReason: null,
        fallbackTopicMismatch: false,
        runtimeMode: "preset_instant",
        turns: [],
        roundIndex: 0,
        targetSeatId: "",
        showContextDrawer: false,
        loadingText: null,
        isConvening: false,
        pendingStream: false,
        streamingTurnId: null,
        preparingSpeaker: null,
        speakingSpeakerType: null,
        speakingSeatId: null,
        isCardDrafting: false,
        activeSavedRecordId: null,
        activeShockTitle: null,
        clashPair: null,
        dismissedBiasKeys: [],
        seatShockTags: {},
        testedShocks: [],
        stage: "roundtable",
      };

    case "START_CONVENING":
      return {
        ...state,
        errorMsg: null,
        resonatedMap: {},
        seats: [],
        seatSignature: undefined,
        serverSessionId: undefined,
        sources: [],
        evidenceAudit: null,
        degradedReason: null,
        fallbackTopicMismatch: false,
        turns: [],
        roundIndex: 0,
        targetSeatId: "",
        showContextDrawer: false,
        activeShockTitle: null,
        clashPair: null,
        dismissedBiasKeys: [],
        seatShockTags: {},
        testedShocks: [],
        isConvening: true,
        pendingStream: false,
        preparingSpeaker: null,
        isCardDrafting: false,
        activeSavedRecordId: null,
        stage: "roundtable",
        loadingText: null,
      };

    case "SEATS_READY":
      return {
        ...state,
        seats: action.seats,
        seatSignature: action.seatSignature,
        serverSessionId:
          action.serverSessionId !== undefined ? action.serverSessionId : state.serverSessionId,
        sources: action.sources ?? state.sources,
        evidenceAudit: action.evidenceAudit !== undefined ? action.evidenceAudit : state.evidenceAudit,
        degradedReason: action.degradedReason !== undefined ? action.degradedReason : state.degradedReason,
        fallbackTopicMismatch: Boolean(action.fallbackTopicMismatch),
        runtimeMode: action.runtimeMode ?? state.runtimeMode,
        isConvening: false,
      };

    case "UPDATE_SEATS_LIVE":
      return { ...state, seats: action.seats };

    case "CONVENE_FAILED":
      return {
        ...state,
        isConvening: false,
        loadingText: null,
        errorMsg: action.error,
        stage: state.breakdown ? "breakdown" : "input",
      };

    case "SET_TURNS":
      return {
        ...state,
        turns: action.turns,
        ...(action.clearFollowUp ? { userFollowUp: "" } : {}),
      };

    case "STREAM_TURN_PREPARING":
      return {
        ...state,
        pendingStream: true,
        preparingSpeaker: { seatId: action.seatId, speakerName: action.speakerName },
        speakingSpeakerType: "seat",
        speakingSeatId: action.seatId,
      };

    case "STREAM_TURN_START":
      return {
        ...state,
        pendingStream: false,
        preparingSpeaker: null,
        streamingTurnId: action.turn.turnId,
        speakingSpeakerType:
          action.turn.speakerType === "user" ? null : action.turn.speakerType,
        speakingSeatId: action.turn.seatId ?? null,
        turns: action.turns,
      };

    case "STREAM_TURNS_UPDATE":
      return { ...state, turns: action.turns };

    case "STREAM_SAFETY_BLOCK":
      return {
        ...state,
        safetyBlock: action.safety,
        pendingStream: false,
        preparingSpeaker: null,
        streamingTurnId: null,
        speakingSpeakerType: null,
        speakingSeatId: null,
      };

    case "STREAM_END":
      return {
        ...state,
        pendingStream: false,
        preparingSpeaker: null,
        streamingTurnId: null,
        speakingSpeakerType: null,
        speakingSeatId: null,
      };

    case "INCREMENT_ROUND":
      return {
        ...state,
        roundIndex: state.roundIndex + 1,
        ...(action.clearTarget ? { targetSeatId: "" } : {}),
      };

    case "TOGGLE_RESONATE": {
      const { turn } = action;
      if (state.resonatedMap[turn.turnId]) {
        const next = { ...state.resonatedMap };
        delete next[turn.turnId];
        return { ...state, resonatedMap: next };
      }
      const clean = turn.content.replace(CITATION_SPLIT, "").trim();
      return {
        ...state,
        resonatedMap: {
          ...state.resonatedMap,
          [turn.turnId]: {
            turnId: turn.turnId,
            speakerName: turn.speakerName,
            excerpt: clean.length > 110 ? `${clean.slice(0, 110)}…` : clean,
          },
        },
      };
    }

    case "SET_INITIAL_LEANING":
      if (!state.leaning) return state;
      return {
        ...state,
        leaningTouched: true,
        leaning: {
          ...state.leaning,
          initialValue: action.value,
          currentValue: action.value,
          history: [{ label: "开桌前", value: action.value }],
        },
      };

    case "SET_LIVE_LEANING": {
      if (!state.leaning) return state;
      const label = `第${Math.max(1, state.roundIndex)}轮`;
      const base = state.leaning.history?.length
        ? state.leaning.history
        : [{ label: "开桌前", value: state.leaning.initialValue }];
      const existingIdx = base.findIndex((m) => m.label === label);
      const nextHistory =
        existingIdx >= 0
          ? base.map((m, i) => (i === existingIdx ? { label, value: action.value } : m))
          : [...base, { label, value: action.value }];
      return {
        ...state,
        leaningTouched: true,
        leaning: {
          ...state.leaning,
          currentValue: action.value,
          history: nextHistory,
        },
      };
    }

    case "TOGGLE_SELECT_SEAT":
      return {
        ...state,
        targetSeatId: state.targetSeatId === action.seatId ? "" : action.seatId,
      };

    case "UPSERT_SEAT_SHOCK_TAG":
      return {
        ...state,
        seatShockTags: {
          ...state.seatShockTags,
          [action.seatId]: action.tag,
        },
      };

    case "RECORD_SHOCK_RESULT": {
      const nextTestedShocks = [
        ...state.testedShocks.filter((item) => item.title !== action.title),
        { title: action.title, reactions: action.reactions },
      ].slice(-3);
      return {
        ...state,
        seatShockTags: action.seatShockTags,
        testedShocks: nextTestedShocks,
      };
    }

    case "DISMISS_BIAS_NUDGE":
      if (state.dismissedBiasKeys.includes(action.key)) return state;
      return {
        ...state,
        dismissedBiasKeys: [...state.dismissedBiasKeys, action.key],
      };

    case "START_CARD_DRAFTING":
      return {
        ...state,
        card: action.draftCard,
        isCardDrafting: true,
        activeSavedRecordId: null,
        stage: "card",
        errorMsg: null,
        loadingText: null,
        preparingSpeaker: null,
      };

    case "CARD_DRAFT_FAILED":
      return {
        ...state,
        card: null,
        isCardDrafting: false,
        loadingText: null,
        errorMsg: action.error,
        stage: state.seats.length > 0 ? "roundtable" : "input",
      };

    case "CARD_READY":
      return {
        ...state,
        card: action.card,
        isCardDrafting: false,
        activeSavedRecordId: action.savedRecordId ?? null,
        stage: "card",
        loadingText: null,
      };

    case "OPEN_SAVED_CARD":
      return {
        ...state,
        breakdown: null,
        selectedStarterId: undefined,
        seats: [],
        seatSignature: undefined,
        serverSessionId: undefined,
        sources: [],
        evidenceAudit: null,
        degradedReason: null,
        fallbackTopicMismatch: false,
        turns: [],
        resonatedMap: {},
        activeShockTitle: null,
        seatShockTags: {},
        testedShocks: [],
        clashPair: null,
        safetyBlock: null,
        loadingText: null,
        isConvening: false,
        pendingStream: false,
        preparingSpeaker: null,
        streamingTurnId: null,
        speakingSpeakerType: null,
        speakingSeatId: null,
        isCardDrafting: false,
        card: action.card,
        activeSavedRecordId: action.savedRecordId ?? null,
        stage: "card",
        errorMsg: null,
      };

    case "RESUME_SESSION": {
      const s = action.session;
      return {
        ...INITIAL_ROUNDTABLE_STATE,
        demoMode: state.demoMode,
        categoryFilter: state.categoryFilter,
        hotDilemmas: state.hotDilemmas,
        authNotice: state.authNotice,
        zhihuUser: state.zhihuUser,
        stage: s.stage,
        rawInput: s.rawInput,
        selectedStarterId: s.selectedStarterId,
        userContext: s.followUpNote,
        breakdown: s.breakdown,
        seats: s.seats,
        seatSignature: s.seatSignature,
        serverSessionId: s.serverSessionId,
        sources: s.sources,
        evidenceAudit: s.evidenceAudit,
        runtimeMode: s.runtimeMode,
        degradedReason: s.degradedReason,
        turns: s.turns,
        roundIndex: s.roundIndex,
        leaning: s.leaning,
        leaningTouched: Boolean(s.leaningTouched),
        includeZhida: Boolean(s.includeZhida),
        resonatedMap: s.resonatedMap,
        activeShockTitle: s.activeShockTitle ?? null,
        seatShockTags: s.seatShockTags ?? {},
        testedShocks: s.testedShocks ?? [],
        clashPair: s.clashPair ?? null,
        dismissedBiasKeys: s.dismissedBiasKeys ?? [],
      };
    }

    case "EDIT_DILEMMA":
      return {
        ...INITIAL_ROUNDTABLE_STATE,
        demoMode: state.demoMode,
        categoryFilter: state.categoryFilter,
        hotDilemmas: state.hotDilemmas,
        authNotice: state.authNotice,
        zhihuUser: state.zhihuUser,
        rawInput: state.rawInput,
        stage: "input",
      };

    case "RESET_ALL":
      return {
        ...INITIAL_ROUNDTABLE_STATE,
        demoMode: state.demoMode,
        categoryFilter: state.categoryFilter,
        hotDilemmas: state.hotDilemmas,
        authNotice: state.authNotice,
        zhihuUser: state.zhihuUser,
      };
  }
}
