import { describe, expect, it } from "vitest";
import { FALLBACK_PRESET } from "./fixtures";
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

  it("locks isSigningSeats during OPEN_STARTER_OPTIMISTIC and restores extended session fields on RESUME_SESSION", () => {
    const optimistic = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "OPEN_STARTER_OPTIMISTIC",
      rawInput: "考研还是工作",
      starterId: "kaoyan",
      breakdown: FALLBACK_PRESET.breakdown,
      leaning: {
        initialValue: 50,
        currentValue: 50,
        leftOption: "考研",
        rightOption: "工作",
      },
      seats: FALLBACK_PRESET.seats,
      sources: [],
      evidenceAudit: {
        rawFetched: 4,
        dedupOrFiltered: 0,
        candidatesKept: 4,
        firstPersonCount: 4,
        seatSourceCount: 4,
        totalVotes: 100,
      },
    });
    expect(optimistic.isSigningSeats).toBe(true);

    const signed = roundtableReducer(optimistic, {
      type: "SEATS_READY",
      seats: FALLBACK_PRESET.seats,
      seatSignature: "sig_ok",
    });
    expect(signed.isSigningSeats).toBe(false);
    expect(signed.seatSignature).toBe("sig_ok");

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
        activeShockTitle: "二战落榜且存款见底",
        seatShockTags: { s1: { badge: "🛡️ 原帖提及应对退路", tone: "shield" } },
        clashPair: { fromIdx: 0, toIdx: 3, label: "1v1 交锋" },
        dismissedBiasKeys: ["single_side_resonance:s2"],
        leaningTouched: true,
        includeZhida: true,
      },
    });
    expect(resumed.activeShockTitle).toBe("二战落榜且存款见底");
    expect(resumed.seatShockTags.s1?.tone).toBe("shield");
    expect(resumed.clashPair).toEqual({ fromIdx: 0, toIdx: 3, label: "1v1 交锋" });
    expect(resumed.dismissedBiasKeys).toEqual(["single_side_resonance:s2"]);
    expect(resumed.leaningTouched).toBe(true);
    expect(resumed.includeZhida).toBe(true);
  });
});
