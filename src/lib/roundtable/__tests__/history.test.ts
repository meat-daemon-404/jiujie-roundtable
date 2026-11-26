import { beforeEach, describe, expect, it } from "vitest";
import {
  appendReturnCheckIn,
  appendReturnCheckInByTitle,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  saveRoundtableCard,
  updateSavedCardActions,
} from "../history";
import type { DecisionCard } from "../types";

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
  beforeEach(() => {
    installMockLocalStorage();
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

    updateSavedCardActions(SAMPLE_CARD.dilemmaTitle, [2, 0, 2]);
    list = getRoundtableHistorySnapshot();
    expect(list[0].completedActionIndices).toEqual([0, 2]);

    appendReturnCheckIn(list[0].id, 78);
    list = getRoundtableHistorySnapshot();
    expect(list[0].card.leaning?.currentValue).toBe(78);
    expect(list[0].card.leaning?.history?.at(-1)).toEqual({ label: "回访复盘", value: 78 });

    const updated = appendReturnCheckInByTitle(SAMPLE_CARD.dilemmaTitle, 115);
    expect(updated?.leaning?.currentValue).toBe(100);
    expect(updated?.leaning?.history?.filter((h) => h.label === "回访复盘")).toHaveLength(1);

    deleteSavedRoundtable(list[0].id);
    expect(getRoundtableHistorySnapshot()).toHaveLength(0);
  });
});
