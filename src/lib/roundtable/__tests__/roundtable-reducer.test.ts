import { describe, expect, it } from "vitest";
import { FALLBACK_PRESET } from "../presets";
import { INITIAL_ROUNDTABLE_STATE, roundtableReducer } from "../roundtable-reducer";

describe("roundtableReducer FSM atomic transitions", () => {
  it("preserves rawInput on EDIT_DILEMMA while clearing all ghost session state", () => {
    let state = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "START_ANALYZE",
      rawInput: "我今年26岁，想保留这段原文",
      loadingText: "拆解中…",
    });
    state = roundtableReducer(state, {
      type: "PATCH",
      patch: {
        stage: "roundtable",
        isConvening: true,
        degradedReason: "旧降级提示",
        errorMsg: "旧错误",
        streamingTurnId: "t_1",
      },
    });

    const edited = roundtableReducer(state, { type: "EDIT_DILEMMA" });
    expect(edited.stage).toBe("input");
    expect(edited.rawInput).toBe("我今年26岁，想保留这段原文");
    expect(edited.isConvening).toBe(false);
    expect(edited.degradedReason).toBeNull();
    expect(edited.errorMsg).toBeNull();
    expect(edited.streamingTurnId).toBeNull();
  });

  it("clears everything cleanly on RESET_ALL while preserving global shell preferences", () => {
    let state = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "PATCH",
      patch: {
        demoMode: true,
        rawInput: "测试议题",
        userContext: "存款3万",
        seats: FALLBACK_PRESET.seats,
        stage: "card",
      },
    });
    state = roundtableReducer(state, { type: "RESET_ALL" });
    expect(state.stage).toBe("input");
    expect(state.rawInput).toBe("");
    expect(state.userContext).toBe("");
    expect(state.seats).toEqual([]);
    expect(state.demoMode).toBe(true);
  });

  it("records live leaning milestones without duplicating same-round entries", () => {
    let state = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "ANALYZE_READY",
      breakdown: FALLBACK_PRESET.breakdown,
      leaning: {
        initialValue: 50,
        currentValue: 50,
        leftOption: "考研",
        rightOption: "工作",
        history: [{ label: "开桌前", value: 50 }],
      },
    });
    state = roundtableReducer(state, { type: "INCREMENT_ROUND" });
    state = roundtableReducer(state, { type: "SET_LIVE_LEANING", value: 65 });
    state = roundtableReducer(state, { type: "SET_LIVE_LEANING", value: 72 });

    expect(state.leaningTouched).toBe(true);
    expect(state.leaning?.currentValue).toBe(72);
    expect(state.leaning?.history).toEqual([
      { label: "开桌前", value: 50 },
      { label: "第1轮", value: 72 },
    ]);
  });

  it("atomically restores active session on RESUME_SESSION", () => {
    const resumed = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "RESUME_SESSION",
      session: {
        savedAt: new Date().toISOString(),
        stage: "roundtable",
        rawInput: "测试续聊",
        followUpNote: "有存款压力",
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        seatSignature: "sig_123",
        sources: [],
        evidenceAudit: null,
        runtimeMode: "preset_instant",
        degradedReason: null,
        turns: [],
        roundIndex: 2,
        resonatedMap: {},
      },
    });

    expect(resumed.stage).toBe("roundtable");
    expect(resumed.userContext).toBe("有存款压力");
    expect(resumed.seatSignature).toBe("sig_123");
    expect(resumed.roundIndex).toBe(2);
  });
});
