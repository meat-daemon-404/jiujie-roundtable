import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVE_SESSION_STORAGE_KEY,
  ACTIVE_SESSION_TTL_MS,
  clearActiveSession,
  getActiveSessionClearVersion,
  getActiveSessionSnapshot,
  getServerActiveSessionSnapshot,
  saveActiveSession,
  subscribeActiveSession,
  type ActiveRoundtableSession,
} from "../session";

function installMockSessionStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, "window", {
    value: {
      sessionStorage: mockStorage,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

function createSampleSession(savedAt: string): ActiveRoundtableSession {
  return {
    savedAt,
    stage: "roundtable",
    rawInput: "要不要辞职读研？",
    selectedStarterId: "grad_vs_job",
    followUpNote: "目前工作两年，存款够一年学费",
    breakdown: {
      rawInput: "要不要辞职读研？",
      summary: "工作两年后脱产读研 vs 继续在职深耕",
      options: ["辞职读研", "继续工作"],
      keyFactors: ["机会成本", "学历门槛"],
      userProfile: { stage: "工作两年" },
      searchQueries: ["工作两年 辞职读研 后悔"],
      followUpQuestions: ["目标院校和专业是否明确？"],
    },
    seats: [
      {
        seatId: "seat_1",
        label: "脱产上岸前辈",
        stanceTag: "支持读研",
        outcomeTag: "不后悔",
        personaSummary: "工作两年后辞职读研并顺利转行",
        experiences: [],
      },
    ],
    seatSignature: "sig_abc123",
    sources: [
      {
        sourceId: "SRC_1",
        title: "工作两年辞职读研值不值？",
        url: "https://www.zhihu.com/question/123456/answer/7890",
        authorName: "知乎前辈A",
        voteUpCount: 320,
        commentCount: 45,
        authorityLevel: "high",
        excerpt: "先算清楚两年脱产的机会成本。",
      },
    ],
    evidenceAudit: {
      rawFetched: 18,
      dedupOrFiltered: 6,
      candidatesKept: 12,
      firstPersonCount: 9,
      seatSourceCount: 4,
      totalVotes: 1580,
    },
    runtimeMode: "live",
    degradedReason: null,
    turns: [
      {
        turnId: "t_1",
        speakerType: "seat",
        seatId: "seat_1",
        speakerName: "脱产上岸前辈",
        content: "如果你目标行业明确卡硕士学历，早读比晚读成本低。[SRC:SRC_1]",
        citedSourceIds: ["SRC_1"],
      },
    ],
    roundIndex: 1,
    leaning: {
      initialValue: 50,
      currentValue: 40,
      leftOption: "辞职读研",
      rightOption: "继续工作",
      history: [
        { label: "开桌前", value: 50 },
        { label: "第 1 轮", value: 40 },
      ],
    },
    resonatedMap: {
      t_1: {
        turnId: "t_1",
        speakerName: "脱产上岸前辈",
        excerpt: "早读比晚读成本低",
      },
    },
  };
}

describe("active roundtable session persistence", () => {
  let mockStorage: ReturnType<typeof installMockSessionStorage>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T08:00:00.000Z"));
    mockStorage = installMockSessionStorage();
    clearActiveSession();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null for the server snapshot to avoid hydration mismatches", () => {
    expect(getServerActiveSessionSnapshot()).toBeNull();
  });

  it("saves, reads with referential stability, notifies subscribers, and clears cleanly", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeActiveSession(onChange);

    expect(getActiveSessionSnapshot()).toBeNull();

    const session = createSampleSession(new Date().toISOString());
    saveActiveSession(session);
    expect(onChange).toHaveBeenCalledTimes(1);

    const firstRead = getActiveSessionSnapshot();
    const secondRead = getActiveSessionSnapshot();
    expect(firstRead).toEqual(session);
    // Strict reference equality for React useSyncExternalStore
    expect(firstRead).toBe(secondRead);

    clearActiveSession();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(getActiveSessionSnapshot()).toBeNull();
    expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();

    unsubscribe();
  });

  it("automatically expires sessions once the 4-hour TTL elapses", () => {
    const session = createSampleSession(new Date().toISOString());
    saveActiveSession(session);

    // Just before 4 hours: still valid
    vi.advanceTimersByTime(ACTIVE_SESSION_TTL_MS - 1_000);
    expect(getActiveSessionSnapshot()).toEqual(session);

    // Reaches/exceeds 4 hours: automatically invalidated and cleaned from storage
    vi.advanceTimersByTime(1_000);
    expect(getActiveSessionSnapshot()).toBeNull();
    expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("returns null gracefully when sessionStorage contains corrupted or malformed JSON", () => {
    mockStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, "{not-valid-json");
    expect(getActiveSessionSnapshot()).toBeNull();
    expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();

    mockStorage.setItem(
      ACTIVE_SESSION_STORAGE_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), stage: "unknown_stage" })
    );
    expect(getActiveSessionSnapshot()).toBeNull();
    expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("round-trips the 6 extended stage fields and remains backward-compatible with legacy payloads", () => {
    const extended: ActiveRoundtableSession = {
      ...createSampleSession(new Date().toISOString()),
      activeShockTitle: "二战落榜且存款见底无应届身份",
      seatShockTags: {
        seat_1: { badge: "🛡️ 原帖提及应对退路", tone: "shield" },
      },
      clashPair: { fromIdx: 0, toIdx: 1, label: "1v1 交锋" },
      dismissedBiasKeys: ["single_side_resonance:seat_2"],
      leaningTouched: true,
      includeZhida: true,
    };

    saveActiveSession(extended);
    const loaded = getActiveSessionSnapshot();
    expect(loaded).toEqual(extended);
    expect(loaded?.activeShockTitle).toBe("二战落榜且存款见底无应届身份");
    expect(loaded?.seatShockTags).toEqual({
      seat_1: { badge: "🛡️ 原帖提及应对退路", tone: "shield" },
    });
    expect(loaded?.clashPair).toEqual({ fromIdx: 0, toIdx: 1, label: "1v1 交锋" });
    expect(loaded?.dismissedBiasKeys).toEqual(["single_side_resonance:seat_2"]);
    expect(loaded?.leaningTouched).toBe(true);
    expect(loaded?.includeZhida).toBe(true);

    // Legacy payload without the 6 optional fields still loads cleanly
    clearActiveSession();
    const legacy = createSampleSession(new Date().toISOString());
    mockStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(legacy));
    const loadedLegacy = getActiveSessionSnapshot();
    expect(loadedLegacy).toEqual(legacy);
    expect(loadedLegacy?.activeShockTitle).toBeUndefined();
    expect(loadedLegacy?.includeZhida).toBeUndefined();
  });

  it("rejects malformed nested session fields (breakdown, seats, turns, leaning, evidenceAudit)", () => {
    const base = createSampleSession(new Date().toISOString());

    const invalidPayloads: unknown[] = [
      // Missing breakdown.rawInput
      { ...base, breakdown: { ...base.breakdown, rawInput: 123 } },
      // Non-array breakdown.options / keyFactors
      { ...base, breakdown: { ...base.breakdown, options: "辞职读研" } },
      { ...base, breakdown: { ...base.breakdown, keyFactors: null } },
      // Malformed seat item
      { ...base, seats: [{ seatId: "seat_1", label: "前辈", experiences: "not-array" }] },
      // Malformed turn item
      { ...base, turns: [{ turnId: "t_1", content: 42, citedSourceIds: [] }] },
      { ...base, turns: [{ turnId: "t_1", content: "ok", citedSourceIds: "SRC_1" }] },
      // Invalid leaning values
      { ...base, leaning: { ...base.leaning, currentValue: Number.NaN } },
      { ...base, leaning: { ...base.leaning, leftOption: null } },
      // Array evidenceAudit
      { ...base, evidenceAudit: [] },
    ];

    for (const payload of invalidPayloads) {
      mockStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(payload));
      expect(getActiveSessionSnapshot()).toBeNull();
      expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();
    }
  });

  it("clears stale storage and cached state when saveActiveSession hits a quota error", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeActiveSession(onChange);

    const first = createSampleSession(new Date().toISOString());
    saveActiveSession(first);
    expect(getActiveSessionSnapshot()).toEqual(first);
    expect(onChange).toHaveBeenCalledTimes(1);

    // Simulate QuotaExceededError on next save
    const quotaError = new Error("QuotaExceededError");
    const originalSetItem = mockStorage.setItem;
    mockStorage.setItem = () => {
      throw quotaError;
    };

    const second = { ...first, rawInput: "新议题：买房还是租房？" };
    saveActiveSession(second);

    mockStorage.setItem = originalSetItem;
    expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();
    expect(getActiveSessionSnapshot()).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("supports silent self-writes via notifySubscribers: false without triggering redundant renders", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeActiveSession(onChange);

    const session = createSampleSession(new Date().toISOString());
    saveActiveSession(session, { notifySubscribers: false });
    expect(onChange).toHaveBeenCalledTimes(0);
    expect(getActiveSessionSnapshot()).toEqual(session);

    unsubscribe();
  });

  it("blocks stale writes after clearActiveSession via monotonic clearVersion anti-resurrection guard", () => {
    const versionBeforeClear = getActiveSessionClearVersion();
    const session = createSampleSession(new Date().toISOString());

    clearActiveSession();
    expect(getActiveSessionClearVersion()).toBeGreaterThan(versionBeforeClear);

    const written = saveActiveSession(session, {
      notifySubscribers: false,
      expectedClearVersion: versionBeforeClear,
    });
    expect(written).toBe(false);
    expect(getActiveSessionSnapshot()).toBeNull();
    expect(mockStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)).toBeNull();
  });
});
