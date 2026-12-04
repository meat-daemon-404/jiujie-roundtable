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

  it("opens preset immediately, preserves agenda context when requested, and records shocks atomically", () => {
    const agendaState = roundtableReducer(
      roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
        type: "PREPARE_STARTER_AGENDA",
        rawInput: "考研还是工作",
        starterId: "ky-vs-work",
        breakdown: FALLBACK_PRESET.breakdown,
        leaning: {
          initialValue: 50,
          currentValue: 50,
          leftOption: "考研",
          rightOption: "工作",
        },
      }),
      { type: "PATCH", patch: { userContext: "存款只有3万", leaningTouched: true } }
    );

    const preserved = roundtableReducer(agendaState, {
      type: "OPEN_STARTER_OPTIMISTIC",
      rawInput: "考研还是工作",
      starterId: "ky-vs-work",
      breakdown: FALLBACK_PRESET.breakdown,
      leaning: {
        initialValue: 80,
        currentValue: 80,
        leftOption: "考研",
        rightOption: "工作",
      },
      seats: FALLBACK_PRESET.seats,
      sources: [],
      preserveContext: true,
      evidenceAudit: {
        rawFetched: 4,
        dedupOrFiltered: 0,
        candidatesKept: 4,
        firstPersonCount: 4,
        seatSourceCount: 4,
        totalVotes: 100,
      },
    });
    expect(preserved.userContext).toBe("存款只有3万");
    expect(preserved.leaning?.initialValue).toBe(80);
    expect(preserved.leaningTouched).toBe(true);

    const optimistic = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "OPEN_STARTER_OPTIMISTIC",
      rawInput: "考研还是工作",
      starterId: "ky-vs-work",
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
    expect(optimistic.selectedStarterId).toBe("ky-vs-work");

    const withShock1 = roundtableReducer(optimistic, {
      type: "RECORD_SHOCK_RESULT",
      title: "二战落榜且存款见底",
      seatShockTags: { s1: { badge: "🛡️ 原帖提及应对退路", tone: "shield" } },
      reactions: [{ seatLabel: "席位1", badge: "🛡️ 原帖提及应对退路", tone: "shield" }],
    });
    const withShock2 = roundtableReducer(withShock1, {
      type: "RECORD_SHOCK_RESULT",
      title: "秋招突发降薪 30%",
      seatShockTags: { s2: { badge: "⚠️ 暴露隐性代价", tone: "warn" } },
      reactions: [{ seatLabel: "席位2", badge: "⚠️ 暴露隐性代价", tone: "warn" }],
    });
    expect(withShock2.testedShocks.map((s) => s.title)).toEqual([
      "二战落榜且存款见底",
      "秋招突发降薪 30%",
    ]);

    const dismissed = roundtableReducer(withShock2, {
      type: "DISMISS_BIAS_NUDGE",
      key: "single_side_resonance:s2",
    });
    const dismissedAgain = roundtableReducer(dismissed, {
      type: "DISMISS_BIAS_NUDGE",
      key: "single_side_resonance:s2",
    });
    expect(dismissedAgain.dismissedBiasKeys).toEqual(["single_side_resonance:s2"]);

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
        serverSessionId: "rt_s_abc123",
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
    expect(resumed.serverSessionId).toBe("rt_s_abc123");
    expect(resumed.activeShockTitle).toBe("二战落榜且存款见底");
    expect(resumed.seatShockTags.s1?.tone).toBe("shield");
    expect(resumed.clashPair).toEqual({ fromIdx: 0, toIdx: 3, label: "1v1 交锋" });
    expect(resumed.dismissedBiasKeys).toEqual(["single_side_resonance:s2"]);
    expect(resumed.leaningTouched).toBe(true);
    expect(resumed.includeZhida).toBe(true);
  });

  it("OPEN_SAVED_CARD clears stale breakdown, starterId, seats, and turns so archive share links never leak", () => {
    const active = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "OPEN_STARTER_OPTIMISTIC",
      rawInput: "热议话题",
      starterId: "ky-vs-work",
      breakdown: { ...FALLBACK_PRESET.breakdown, topicKind: "public_debate" },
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

    const opened = roundtableReducer(active, {
      type: "OPEN_SAVED_CARD",
      savedRecordId: "rec_1",
      card: {
        dilemmaTitle: "大厂 vs 国企",
        topicKind: "personal_choice",
        topFactors: ["薪资", "稳定"],
        optionFits: [{ option: "大厂", bestFor: "抗压者" }],
        commonPitfalls: ["忽略作息"],
        hostNote: "把决定权握在手里。",
        sources: [],
        generatedAt: "2026-12-01T00:00:00.000Z",
      },
    });

    expect(opened.stage).toBe("card");
    expect(opened.breakdown).toBeNull();
    expect(opened.selectedStarterId).toBeUndefined();
    expect(opened.seats).toEqual([]);
    expect(opened.turns).toEqual([]);
    expect(opened.card?.dilemmaTitle).toBe("大厂 vs 国企");
  });

  it("resets all async/streaming flags on OPEN_SAVED_CARD, PREPARE_STARTER_AGENDA, and OPEN_STARTER_OPTIMISTIC to prevent isBusy deadlock", () => {
    const busyState = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "PATCH",
      patch: {
        loadingText: "刘看山正在拆解你的问题…",
        isConvening: true,
        pendingStream: true,
        streamingTurnId: "turn_in_flight",
        speakingSpeakerType: "seat",
        speakingSeatId: "seat_1",
      },
    });

    const expectIdleFlags = (s: typeof busyState) => {
      expect(s.loadingText).toBeNull();
      expect(s.isConvening).toBe(false);
      expect(s.pendingStream).toBe(false);
      expect(s.streamingTurnId).toBeNull();
      expect(s.speakingSpeakerType).toBeNull();
      expect(s.speakingSeatId).toBeNull();
    };

    const openedSaved = roundtableReducer(busyState, {
      type: "OPEN_SAVED_CARD",
      savedRecordId: "rec_busy",
      card: {
        dilemmaTitle: "存档议题",
        topFactors: ["成本"],
        optionFits: [{ option: "A", bestFor: "A" }],
        commonPitfalls: ["坑"],
        hostNote: "收尾",
        sources: [],
        generatedAt: "2026-12-01T00:00:00.000Z",
      },
    });
    expectIdleFlags(openedSaved);

    const preparedAgenda = roundtableReducer(busyState, {
      type: "PREPARE_STARTER_AGENDA",
      rawInput: "考研还是工作",
      starterId: "ky-vs-work",
      breakdown: FALLBACK_PRESET.breakdown,
      leaning: {
        initialValue: 50,
        currentValue: 50,
        leftOption: "考研",
        rightOption: "工作",
      },
    });
    expectIdleFlags(preparedAgenda);

    const openedStarter = roundtableReducer(busyState, {
      type: "OPEN_STARTER_OPTIMISTIC",
      rawInput: "考研还是工作",
      starterId: "ky-vs-work",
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
    expectIdleFlags(openedStarter);
  });

  it("handles STREAM_TURN_PREPARING, UPSERT_SEAT_SHOCK_TAG, local-first START_CARD_DRAFTING, and fallbackTopicMismatch", () => {
    const convened = roundtableReducer(INITIAL_ROUNDTABLE_STATE, {
      type: "SEATS_READY",
      seats: FALLBACK_PRESET.seats,
      fallbackTopicMismatch: true,
    });
    expect(convened.fallbackTopicMismatch).toBe(true);

    const preparing = roundtableReducer(convened, {
      type: "STREAM_TURN_PREPARING",
      seatId: "seat_1",
      speakerName: "过来人A",
    });
    expect(preparing.preparingSpeaker).toEqual({ seatId: "seat_1", speakerName: "过来人A" });
    expect(preparing.speakingSpeakerType).toBe("seat");
    expect(preparing.speakingSeatId).toBe("seat_1");

    const started = roundtableReducer(preparing, {
      type: "STREAM_TURN_START",
      turn: {
        turnId: "t_1",
        speakerType: "seat",
        seatId: "seat_1",
        speakerName: "过来人A",
        content: "",
        citedSourceIds: [],
      },
      turns: [],
    });
    expect(started.preparingSpeaker).toBeNull();
    expect(started.speakingSeatId).toBe("seat_1");

    const domino1 = roundtableReducer(started, {
      type: "UPSERT_SEAT_SHOCK_TAG",
      seatId: "seat_1",
      tag: { badge: "原帖提及应对退路", tone: "shield" },
    });
    const domino2 = roundtableReducer(domino1, {
      type: "UPSERT_SEAT_SHOCK_TAG",
      seatId: "seat_2",
      tag: { badge: "暴露隐性代价", tone: "warn" },
    });
    expect(Object.keys(domino2.seatShockTags)).toEqual(["seat_1", "seat_2"]);

    const drafting = roundtableReducer(domino2, {
      type: "START_CARD_DRAFTING",
      draftCard: {
        dilemmaTitle: "草稿标题",
        topFactors: ["成本"],
        optionFits: [],
        commonPitfalls: [],
        hostNote: "",
        sources: [],
        generatedAt: "2026-12-04T00:00:00.000Z",
      },
    });
    expect(drafting.stage).toBe("card");
    expect(drafting.isCardDrafting).toBe(true);
    expect(drafting.card?.dilemmaTitle).toBe("草稿标题");

    const failed = roundtableReducer(drafting, {
      type: "CARD_DRAFT_FAILED",
      error: "超时",
    });
    expect(failed.stage).toBe("roundtable");
    expect(failed.isCardDrafting).toBe(false);
    expect(failed.card).toBeNull();
    expect(failed.errorMsg).toBe("超时");

    const ready = roundtableReducer(drafting, {
      type: "CARD_READY",
      card: {
        dilemmaTitle: "最终标题",
        topFactors: ["成本"],
        optionFits: [{ option: "A", bestFor: "A" }],
        commonPitfalls: ["坑"],
        hostNote: "收尾",
        sources: [],
        generatedAt: "2026-12-04T00:00:05.000Z",
      },
      savedRecordId: "rec_1",
    });
    expect(ready.stage).toBe("card");
    expect(ready.isCardDrafting).toBe(false);
    expect(ready.card?.dilemmaTitle).toBe("最终标题");
    expect(ready.activeSavedRecordId).toBe("rec_1");
  });
});
