import { beforeEach, describe, expect, it } from "vitest";
import {
  appendReturnCheckIn,
  buildCardWithReturnCheckIn,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getSavedCardActionsById,
  isValidSavedRecord,
  restoreSavedRoundtable,
  saveRoundtableCard,
  updateSavedCardActionsById,
} from "../history";
import type { DecisionCard } from "../types";

const HISTORY_KEY = "jiujie_roundtable_history_v1";

function installMockLocalStorage() {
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
      localStorage: mockStorage,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

const SAMPLE_CARD: DecisionCard = {
  dilemmaTitle: "测试议题：去大厂还是留国企",
  topFactors: ["成长", "稳定"],
  optionFits: [{ option: "去大厂", bestFor: "能扛高压的人" }],
  commonPitfalls: ["忽视健康红线"],
  nextStepActions: ["行动一", "行动二", "行动三"],
  leaning: {
    initialValue: 50,
    currentValue: 60,
    leftOption: "去大厂",
    rightOption: "留国企",
    history: [
      { label: "开桌前", value: 50 },
      { label: "散会", value: 60 },
    ],
  },
  hostNote: "把选择权握在手里。",
  sources: [],
  generatedAt: "2026-11-26T00:00:00.000Z",
};

describe("roundtable history persistence", () => {
  let mockStorage: ReturnType<typeof installMockLocalStorage>;

  beforeEach(() => {
    mockStorage = installMockLocalStorage();
  });

  it("saves cards, persists actions & return check-in, and deletes cleanly", () => {
    saveRoundtableCard({
      card: SAMPLE_CARD,
      options: ["去大厂", "留国企"],
      seatCount: 4,
    });

    let list = getRoundtableHistorySnapshot();
    expect(list).toHaveLength(1);
    expect(list[0].dilemmaTitle).toBe(SAMPLE_CARD.dilemmaTitle);

    updateSavedCardActionsById(list[0].id, [2, 0, 2]);
    list = getRoundtableHistorySnapshot();
    expect(list[0].completedActionIndices).toEqual([0, 2]);

    appendReturnCheckIn(list[0].id, 78);
    list = getRoundtableHistorySnapshot();
    expect(list[0].card.leaning?.currentValue).toBe(78);
    expect(list[0].card.leaning?.history?.at(-1)).toEqual({ label: "回访复盘", value: 78 });

    const updated = appendReturnCheckIn(list[0].id, 115);
    expect(updated?.leaning?.currentValue).toBe(100);
    expect(updated?.leaning?.history?.filter((h) => h.label === "回访复盘")).toHaveLength(1);

    deleteSavedRoundtable(list[0].id);
    expect(getRoundtableHistorySnapshot()).toHaveLength(0);
  });

  it("never evicts a saved card to fit an edit, check-in, or undo", () => {
    const params = { card: SAMPLE_CARD, options: ["去大厂", "留国企"], seatCount: 4 };
    const first = saveRoundtableCard(params)!;
    const second = saveRoundtableCard(params)!;
    const before = mockStorage.getItem(HISTORY_KEY)!;
    const write = mockStorage.setItem;
    mockStorage.setItem = (key, value) => {
      if (value.length > before.length) {
        throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
      }
      write(key, value);
    };

    expect(updateSavedCardActionsById(first.id, [1])).toBe(false);
    expect(appendReturnCheckIn(first.id, 65)).toBeNull();
    expect(restoreSavedRoundtable({ ...first, id: "older" })).toBe(false);
    expect(mockStorage.getItem(HISTORY_KEY)).toBe(before);
    expect(getRoundtableHistorySnapshot().map((r) => r.id)).toEqual([second.id, first.id]);

    // Normal edits still work once there is space.
    mockStorage.setItem = write;
    expect(updateSavedCardActionsById(first.id, [1])).toBe(true);
    expect(appendReturnCheckIn(first.id, 65)?.leaning?.currentValue).toBe(65);
    expect(deleteSavedRoundtable(first.id)).toBe(true);
    expect(restoreSavedRoundtable(first)).toBe(true);
    expect(getRoundtableHistorySnapshot()).toHaveLength(2);
  });

  it("does not delete or overwrite history on a failed read", () => {
    const params = { card: SAMPLE_CARD, options: [], seatCount: 4 };
    const first = saveRoundtableCard(params)!;
    const read = mockStorage.getItem;
    const before = read(HISTORY_KEY);
    mockStorage.getItem = () => { throw new Error("storage temporarily unavailable"); };
    expect(getRoundtableHistorySnapshot()).toEqual([]);
    expect(saveRoundtableCard(params)).toBeNull();
    expect(deleteSavedRoundtable(first.id)).toBe(false);
    expect(restoreSavedRoundtable(first)).toBe(false);
    expect(read(HISTORY_KEY)).toBe(before);
    mockStorage.getItem = read;
    expect(getRoundtableHistorySnapshot()[0].id).toBe(first.id);
  });

  it("does not report a successful undo when the archive has filled up", () => {
    const params = { card: SAMPLE_CARD, options: [], seatCount: 4 };
    const first = saveRoundtableCard(params)!;
    expect(deleteSavedRoundtable(first.id)).toBe(true);
    for (let i = 0; i < 12; i++) saveRoundtableCard(params);
    const before = mockStorage.getItem(HISTORY_KEY);
    expect(restoreSavedRoundtable(first)).toBe(false);
    expect(mockStorage.getItem(HISTORY_KEY)).toBe(before);
  });

  it("self-heals corrupted JSON without poisoning cache", () => {
    mockStorage.setItem(HISTORY_KEY, "{broken-json");
    expect(getRoundtableHistorySnapshot()).toEqual([]);
    expect(mockStorage.getItem(HISTORY_KEY)).toBeNull();

    // Subsequent valid save must work normally after self-heal
    saveRoundtableCard({
      card: SAMPLE_CARD,
      options: ["去大厂", "留国企"],
      seatCount: 4,
    });
    expect(getRoundtableHistorySnapshot()).toHaveLength(1);
  });

  it("filters out malformed array entries via isValidSavedRecord", () => {
    const validRecord = {
      id: "rt_valid_1",
      savedAt: "2026-11-26T00:00:00.000Z",
      dilemmaTitle: SAMPLE_CARD.dilemmaTitle,
      options: ["去大厂", "留国企"],
      seatCount: 4,
      sourceCount: 0,
      card: SAMPLE_CARD,
    };
    const badEntries = [
      null,
      "not-an-object",
      { id: "", dilemmaTitle: "空ID", card: SAMPLE_CARD },
      { id: "rt_no_title", dilemmaTitle: "", card: SAMPLE_CARD },
      { id: "rt_no_card", dilemmaTitle: "无卡片" },
      { id: "rt_bad_sources", dilemmaTitle: "坏信源", card: { ...SAMPLE_CARD, sources: "invalid" } },
    ];

    expect(isValidSavedRecord(validRecord)).toBe(true);
    for (const bad of badEntries) {
      expect(isValidSavedRecord(bad)).toBe(false);
    }

    mockStorage.setItem(HISTORY_KEY, JSON.stringify([validRecord, ...badEntries]));
    const loaded = getRoundtableHistorySnapshot();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe("rt_valid_1");
  });

  it("keeps duplicate-title dilemmas separate and updates actions accurately by id", () => {
    const first = saveRoundtableCard({
      card: { ...SAMPLE_CARD, hostNote: "第一次复盘" },
      options: ["去大厂", "留国企"],
      seatCount: 4,
    });
    const second = saveRoundtableCard({
      card: { ...SAMPLE_CARD, hostNote: "第二次复盘" },
      options: ["去大厂", "留国企"],
      seatCount: 4,
    });

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first?.id).not.toBe(second?.id);

    const list = getRoundtableHistorySnapshot();
    expect(list).toHaveLength(2);
    expect(list[0].card.hostNote).toBe("第二次复盘");
    expect(list[1].card.hostNote).toBe("第一次复盘");

    updateSavedCardActionsById(first!.id, [1]);
    const afterUpdate = getRoundtableHistorySnapshot();
    expect(afterUpdate.find((x) => x.id === first!.id)?.completedActionIndices).toEqual([1]);
    expect(afterUpdate.find((x) => x.id === second!.id)?.completedActionIndices).toBeUndefined();
  });

  it("never borrows progress from another record with the same title or timestamp", () => {
    const params = { card: SAMPLE_CARD, options: ["去大厂", "留国企"], seatCount: 4 };
    const original = saveRoundtableCard(params)!;
    const repeated = saveRoundtableCard(params)!;
    expect(updateSavedCardActionsById(repeated.id, [0])).toBe(true);

    const list = getRoundtableHistorySnapshot();
    expect(getSavedCardActionsById(list, original.id)).toEqual([]);
    expect(getSavedCardActionsById(list, null)).toEqual([]);
    expect(getSavedCardActionsById(list, "missing")).toEqual([]);

    expect(updateSavedCardActionsById(original.id, [1])).toBe(true);
    const updated = getRoundtableHistorySnapshot();
    expect(getSavedCardActionsById(updated, original.id)).toEqual([1]);
    expect(getSavedCardActionsById(updated, repeated.id)).toEqual([0]);
  });

  it("applies only the requested checkbox state to the latest saved progress", () => {
    const params = { card: SAMPLE_CARD, options: [], seatCount: 4 };
    const other = saveRoundtableCard(params)!;
    const saved = saveRoundtableCard(params)!;
    const set = (index: number, checked: boolean) =>
      updateSavedCardActionsById(saved.id, { index, checked });
    const progress = () => getSavedCardActionsById(getRoundtableHistorySnapshot(), saved.id);

    expect(set(0, true)).toBe(true);
    // Another tab unchecked 0 and checked 2; its storage event is still queued.
    const latest = { ...saved, completedActionIndices: [2] };
    mockStorage.setItem(HISTORY_KEY, JSON.stringify([latest, other]));
    expect(set(1, true)).toBe(true);
    expect(set(1, true)).toBe(true);
    expect(progress()).toEqual([1, 2]);

    expect(set(2, false)).toBe(true);
    expect(set(2, false)).toBe(true);
    expect(progress()).toEqual([1]);
    expect(getRoundtableHistorySnapshot()[1]).toEqual(other);
  });

  it("does not replay a failed checkbox edit on the next successful edit", () => {
    const saved = saveRoundtableCard({ card: SAMPLE_CARD, options: [], seatCount: 4 })!;
    const write = mockStorage.setItem;
    mockStorage.setItem = () => { throw new Error("write denied"); };
    expect(updateSavedCardActionsById(saved.id, { index: 0, checked: true })).toBe(false);
    mockStorage.setItem = write;

    expect(updateSavedCardActionsById(saved.id, { index: 1, checked: true })).toBe(true);
    expect(getRoundtableHistorySnapshot()[0].completedActionIndices).toEqual([1]);
  });

  it("rejects checkbox edits for missing, ambiguous or out-of-range targets", () => {
    const saved = saveRoundtableCard({ card: SAMPLE_CARD, options: [], seatCount: 4 })!;
    const check = { index: 0, checked: true };
    expect(updateSavedCardActionsById("missing", check)).toBe(false);
    expect(updateSavedCardActionsById(saved.id, { ...check, index: 3 })).toBe(false);
    expect(getRoundtableHistorySnapshot()).toEqual([saved]);

    const before = JSON.stringify([saved, { ...saved, completedActionIndices: [2] }]);
    mockStorage.setItem(HISTORY_KEY, before);
    expect(updateSavedCardActionsById(saved.id, check)).toBe(false);
    expect(mockStorage.getItem(HISTORY_KEY)).toBe(before);
  });

  it("rejects saved records with malformed required card fields in isValidSavedRecord", () => {
    const baseRecord = {
      id: "rt_valid_2",
      savedAt: "2026-11-26T00:00:00.000Z",
      dilemmaTitle: SAMPLE_CARD.dilemmaTitle,
      options: ["去大厂", "留国企"],
      seatCount: 4,
      sourceCount: 0,
      card: SAMPLE_CARD,
    };
    const malformedCards = [
      { ...SAMPLE_CARD, dilemmaTitle: 123 },
      { ...SAMPLE_CARD, hostNote: null },
      { ...SAMPLE_CARD, generatedAt: undefined },
      { ...SAMPLE_CARD, topFactors: "not-array" },
      { ...SAMPLE_CARD, optionFits: null },
      { ...SAMPLE_CARD, commonPitfalls: {} },
    ];

    expect(isValidSavedRecord(baseRecord)).toBe(true);
    for (const card of malformedCards) {
      expect(isValidSavedRecord({ ...baseRecord, card })).toBe(false);
    }
  });

  it("builds updated return check-in card purely in memory without requiring localStorage", () => {
    const updated = buildCardWithReturnCheckIn(SAMPLE_CARD, 84.6);
    expect(updated.leaning?.currentValue).toBe(85);
    expect(updated.leaning?.history).toEqual([
      { label: "开桌前", value: 50 },
      { label: "散会", value: 60 },
      { label: "回访复盘", value: 85 },
    ]);
    expect(updated.leaningShiftSummary).toContain("回访复盘 85%");
    expect(updated.leaningShiftSummary).toContain("留国企");

    // Re-updating replaces the previous 回访复盘 milestone and clamps bounds
    const clamped = buildCardWithReturnCheckIn(updated, -10);
    expect(clamped.leaning?.currentValue).toBe(0);
    expect(clamped.leaning?.history?.filter((m) => m.label === "回访复盘")).toHaveLength(1);
    expect(clamped.leaningShiftSummary).toContain("去大厂");

    // Card without leaning is returned unchanged
    const withoutLeaning: DecisionCard = { ...SAMPLE_CARD, leaning: undefined };
    expect(buildCardWithReturnCheckIn(withoutLeaning, 70)).toBe(withoutLeaning);
  });
});
