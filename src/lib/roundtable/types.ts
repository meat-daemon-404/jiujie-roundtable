export interface DilemmaBreakdown {
  rawInput: string;
  summary: string;
  options: string[];
  keyFactors: string[];
  userProfile: {
    stage?: string;
    background?: string;
    constraints?: string[];
  };
  searchQueries: string[];
  followUpQuestions: string[];
  /** Canonical Zhihu question URL when user pasted a link or clicked a hot-list question */
  sourceQuestionUrl?: string;
  /** Distinguishes personal choice vs public/industry controversy for natural framing */
  topicKind?: "personal_choice" | "public_debate";
  /** Topic-specific short toggleable chips (6–14 chars) replacing hardcoded generic background chips */
  quickContextChips?: string[];
}

export interface SourceReference {
  sourceId: string;
  title: string;
  url: string;
  authorName: string;
  voteUpCount: number;
  commentCount: number;
  authorityLevel: string;
  excerpt: string;
}

export interface ExperienceRecord {
  sourceId: string;
  isFirstPerson: boolean;
  hasOutcome: boolean;
  chosenOption: string;
  outcomeSentiment: "positive" | "mixed" | "regret";
  backgroundTag: string;
  keyTakeaway: string;
  quote: string;
  credibilityScore: number;
  source: SourceReference;
}

export interface RoundtableSeat {
  seatId: string;
  label: string;
  stanceTag: string;
  outcomeTag: string;
  personaSummary: string;
  experiences: ExperienceRecord[];
  /** Qualitative background similarity tier — only populated when user provides personal context */
  matchTier?: "high" | "medium";
  /** Short Chinese explanation of why this veteran's situation resembles the user */
  matchReason?: string;
}

export interface RoundtableTurn {
  turnId: string;
  speakerType: "host" | "seat" | "user";
  seatId?: string;
  speakerName: string;
  content: string;
  citedSourceIds: string[];
  downgradedToSpeculation?: boolean;
  /** True when backend grounding/numeric self-repair rewrote the streamed draft before turn_done */
  repairedFromDraft?: boolean;
}

export interface LeaningMilestone {
  label: string;
  value: number;
}

export interface UserLeaningSnapshot {
  /** 0 = strongly option[0], 50 = undecided, 100 = strongly option[1] */
  initialValue: number;
  currentValue: number;
  leftOption: string;
  rightOption: string;
  /** Recorded emotional leaning checkpoints across rounds */
  history?: LeaningMilestone[];
}

export interface RelatedZhihuQuestion {
  title: string;
  url: string;
}

export interface ResonatedPoint {
  turnId: string;
  speakerName: string;
  excerpt: string;
}

export interface EvidenceAudit {
  rawFetched: number;
  dedupOrFiltered: number;
  candidatesKept: number;
  firstPersonCount: number;
  seatSourceCount: number;
  totalVotes: number;
  /** Honest warning when >=75% of retrieved Zhihu candidates skew strongly to one sentiment */
  sampleSkewWarning?: string;
}

export interface FutureLetter {
  option: string;
  title: string;
  /** Verbatim excerpt pulled directly from the grounded Zhihu post (never invented) */
  verbatimQuote?: string;
  /** Author name of the real Zhihu post backing this retrospective reminder */
  sourceAuthor?: string;
  /** Upvote count of the backing Zhihu post */
  sourceVotes?: number;
  /** Grounded veteran retrospective reminder ("if looking back 3 years later...") */
  letter: string;
  groundedSeatLabel: string;
  sourceIds: string[];
}

export interface DecisionCard {
  dilemmaTitle: string;
  topFactors: string[];
  /** 1-2 baseline truths all 4 veterans agree on ("四席共识带") */
  consensusPoints?: string[];
  /** What the clash is truly about: verifiable facts vs personal risk/value trade-off */
  coreDivergence?: string;
  optionFits: Array<{
    option: string;
    bestFor: string;
  }>;
  /** 2 emotionally resonant "3 years later" letters grounded strictly in this table's Zhihu veterans */
  futureLetters?: FutureLetter[];
  commonPitfalls: string[];
  /** 1-2 honest blind spots veterans' posts cannot verify for the user's unique situation */
  unverifiedGaps?: string[];
  /** 2-3 concrete 15-minute low-risk validation actions to take tonight */
  nextStepActions?: string[];
  hostNote: string;
  zhidaPerspective?: string;
  leaningShiftSummary?: string;
  leaning?: UserLeaningSnapshot;
  resonatedPoints?: ResonatedPoint[];
  relatedQuestions?: RelatedZhihuQuestion[];
  /** Number of distinct veteran seats that actually spoke before generating this card */
  participatingSeatCount?: number;
  /** Total veteran seats seated at the table */
  totalSeatCount?: number;
  sources: SourceReference[];
  generatedAt: string;
}

export interface SafetyCheckResult {
  safe: boolean;
  category?: "mental_health_crisis" | "medical" | "legal";
  guidance?: string;
}

export interface SavedRoundtableRecord {
  id: string;
  savedAt: string;
  dilemmaTitle: string;
  options: string[];
  seatCount: number;
  sourceCount: number;
  completedActionIndices?: number[];
  card: DecisionCard;
}
