import { describe, expect, it } from "vitest";
import {
  buildCustomShockScenario,
  buildListeningMirror,
  classifyShockReaction,
  detectConfirmationBias,
  deriveShockScenarios,
  isValidClashPair,
  pickClashSeatIndices,
} from "../bias-mirror";
import { normalizeShockScenarios } from "../pipeline/shared";
import { FALLBACK_PRESET } from "./fixtures";
import type { DilemmaBreakdown, ResonatedPoint, RoundtableSeat, RoundtableTurn } from "../types";

const SEATS: RoundtableSeat[] = FALLBACK_PRESET.seats;

function makeSeatTurn(seat: RoundtableSeat, turnId: string, content = "亲历分享内容"): RoundtableTurn {
  return {
    turnId,
    speakerType: "seat",
    seatId: seat.seatId,
    speakerName: seat.label,
    content,
    citedSourceIds: [seat.experiences[0].sourceId],
  };
}

function makeUserTurn(turnId: string, content = "我想再问一句"): RoundtableTurn {
  return {
    turnId,
    speakerType: "user",
    speakerName: "我",
    content,
    citedSourceIds: [],
  };
}

describe("detectConfirmationBias", () => {
  it("returns null before any seat has spoken or when fewer than 2 seats exist", () => {
    expect(
      detectConfirmationBias({
        seats: SEATS,
        turns: [],
        resonatedMap: {},
      })
    ).toBeNull();

    expect(
      detectConfirmationBias({
        seats: [SEATS[0]],
        turns: [makeSeatTurn(SEATS[0], "t1")],
        resonatedMap: {},
      })
    ).toBeNull();
  });

  it("prioritizes an unspoken opposing seat over an already-spoken seat and uses gentle 1st-like copy", () => {
    // SEATS[0] (positive) and SEATS[1] (regret) both spoke; SEATS[3] (mixed, different stance) has NOT spoken
    const turns = [makeSeatTurn(SEATS[0], "t1"), makeSeatTurn(SEATS[1], "t2")];
    const resonatedMap: Record<string, ResonatedPoint> = {
      t1: {
        turnId: "t1",
        speakerName: SEATS[0].label,
        excerpt: "学历帮我跨过了大厂简历关",
      },
    };

    const nudge = detectConfirmationBias({
      seats: SEATS,
      turns,
      resonatedMap,
    });

    expect(nudge).not.toBeNull();
    expect(nudge?.kind).toBe("single_side_resonance");
    // Must prefer unspoken opposing counterpart SEATS[3] rather than already-spoken SEATS[1]
    expect(nudge?.suggestedSeatId).toBe(SEATS[3].seatId);
    expect(nudge?.message).not.toContain("确认偏误");
    expect(nudge?.prompt).not.toContain("确认偏误");
    expect(nudge?.message.length).toBeLessThanOrEqual(68);
    expect(nudge?.prompt).toContain("原帖");
  });

  it("resolves resonated seats by speakerName fallback when turnId is missing from turns", () => {
    const turns = [makeSeatTurn(SEATS[0], "t1")];
    const resonatedMap: Record<string, ResonatedPoint> = {
      legacy_turn_id: {
        turnId: "legacy_turn_id",
        speakerName: SEATS[0].label,
        excerpt: "跨过门槛",
      },
    };

    const nudge = detectConfirmationBias({
      seats: SEATS,
      turns,
      resonatedMap,
    });

    expect(nudge?.kind).toBe("single_side_resonance");
    expect(nudge?.suggestedSeatId).toBe(SEATS[1].seatId);
  });

  it("returns null when user has balanced listening and bidirectional resonance", () => {
    const allSpokenTurns = SEATS.map((s, idx) => makeSeatTurn(s, `t_${idx + 1}`));
    const balancedResonated: Record<string, ResonatedPoint> = {
      t_1: { turnId: "t_1", speakerName: SEATS[0].label, excerpt: "正向经历" },
      t_4: { turnId: "t_4", speakerName: SEATS[3].label, excerpt: "折中考量" },
    };

    expect(
      detectConfirmationBias({
        seats: SEATS,
        turns: allSpokenTurns,
        resonatedMap: balancedResonated,
        leaning: {
          initialValue: 50,
          currentValue: 80,
          leftOption: "考研冲名校",
          rightOption: "直接找工作",
        },
      })
    ).toBeNull();

    // All 4 seats spoken with zero resonance and neutral leaning also returns null
    expect(
      detectConfirmationBias({
        seats: SEATS,
        turns: allSpokenTurns,
        resonatedMap: {},
      })
    ).toBeNull();
  });

  it("triggers leaning_echo when leaning is strongly one-sided and unspoken seats remain", () => {
    const turns = [makeSeatTurn(SEATS[0], "t1")];

    const nudge = detectConfirmationBias({
      seats: SEATS,
      turns,
      resonatedMap: {},
      leaning: {
        initialValue: 50,
        currentValue: 20,
        leftOption: "考研冲名校",
        rightOption: "直接找工作",
      },
    });

    expect(nudge).not.toBeNull();
    expect(nudge?.kind).toBe("leaning_echo");
    expect(nudge?.suggestedSeatId).not.toBe(SEATS[0].seatId);
    expect(nudge?.message).toContain("考研冲名校");
    expect(nudge?.message.length).toBeLessThanOrEqual(68);
  });

  it("triggers unheard_counterpart only after user has engaged (>= 1 user turn) with <= 2 spoken seats", () => {
    const round0Only = [makeSeatTurn(SEATS[0], "t1"), makeSeatTurn(SEATS[1], "t2")];

    // Right after round 0 without user turn -> should stay quiet
    expect(
      detectConfirmationBias({
        seats: SEATS,
        turns: round0Only,
        resonatedMap: {},
      })
    ).toBeNull();

    // After user asks a follow-up while 2 seats still haven't spoken -> gentle nudge
    const withUserFollowUp = [...round0Only, makeUserTurn("u1", "存款不多怎么办")];
    const nudge = detectConfirmationBias({
      seats: SEATS,
      turns: withUserFollowUp,
      resonatedMap: {},
    });

    expect(nudge).not.toBeNull();
    expect(nudge?.kind).toBe("unheard_counterpart");
    expect([SEATS[2].seatId, SEATS[3].seatId]).toContain(nudge?.suggestedSeatId);
    expect(nudge?.message.length).toBeLessThanOrEqual(68);
  });
});

describe("buildListeningMirror", () => {
  it("reports balanced=true when >= 3 diverse seats have spoken without single-sentiment resonance skew", () => {
    const turns = [
      makeSeatTurn(SEATS[0], "t1"),
      makeSeatTurn(SEATS[1], "t2"),
      makeSeatTurn(SEATS[2], "t3"),
      makeSeatTurn(SEATS[3], "t4"),
    ];
    const resonatedMap: Record<string, ResonatedPoint> = {
      t1: { turnId: "t1", speakerName: SEATS[0].label, excerpt: "上岸经历" },
      t2: { turnId: "t2", speakerName: SEATS[1].label, excerpt: "二战止损" },
    };

    const summary = buildListeningMirror({
      seats: SEATS,
      turns,
      resonatedMap,
    });

    expect(summary.spokenCount).toBe(4);
    expect(summary.totalSeats).toBe(4);
    expect(summary.resonatedCount).toBe(2);
    expect(summary.balanced).toBe(true);
    expect(summary.sentimentBreakdown).toEqual({ positive: 2, mixed: 1, regret: 1 });
    expect(summary.headline).toContain("4/4");
    expect(summary.note.length).toBeLessThanOrEqual(50);
  });

  it("reports balanced=false when < 3 seats spoke or >= 2 resonated points all share one sentiment", () => {
    const partialSummary = buildListeningMirror({
      seats: SEATS,
      turns: [makeSeatTurn(SEATS[0], "t1"), makeSeatTurn(SEATS[1], "t2")],
      resonatedMap: {},
    });
    expect(partialSummary.spokenCount).toBe(2);
    expect(partialSummary.balanced).toBe(false);
    expect(partialSummary.headline).toContain("尚有未听席位");
    expect(partialSummary.note.length).toBeLessThanOrEqual(50);

    const skewedSummary = buildListeningMirror({
      seats: SEATS,
      turns: SEATS.map((s, i) => makeSeatTurn(s, `t${i + 1}`)),
      resonatedMap: {
        t1: { turnId: "t1", speakerName: SEATS[0].label, excerpt: "考研上岸" },
        t3: { turnId: "t3", speakerName: SEATS[2].label, excerpt: "直接工作涨薪" },
      },
    });
    expect(skewedSummary.spokenCount).toBe(4);
    expect(skewedSummary.resonatedCount).toBe(2);
    expect(skewedSummary.balanced).toBe(false);
    expect(skewedSummary.note.length).toBeLessThanOrEqual(50);

    // Zero counts (mixed=0) should be omitted cleanly, and 1 single like must not be called "共鸣较均衡"
    const singleLikeBalanced = buildListeningMirror({
      seats: [SEATS[0], SEATS[1], SEATS[2]],
      turns: [
        makeSeatTurn(SEATS[0], "s1"),
        makeSeatTurn(SEATS[1], "s2"),
        makeSeatTurn(SEATS[2], "s3"),
      ],
      resonatedMap: {
        s1: { turnId: "s1", speakerName: SEATS[0].label, excerpt: "考研上岸" },
      },
    });
    expect(singleLikeBalanced.balanced).toBe(true);
    expect(singleLikeBalanced.note).not.toContain("中立0");
    expect(singleLikeBalanced.note).not.toContain("共鸣较均衡");

    // Public debate topics must use 一线答主 / 阵营 copy instead of 过来人 / 拍板前
    const debatePartial = buildListeningMirror({
      seats: SEATS,
      turns: [makeSeatTurn(SEATS[0], "d1"), makeSeatTurn(SEATS[1], "d2")],
      resonatedMap: {},
      topicKind: "public_debate",
    });
    expect(debatePartial.note).toContain("一线答主");
    expect(debatePartial.note).not.toContain("过来人");
  });
});

describe("deriveShockScenarios", () => {
  it("prioritizes breakdown.shockScenarios when provided", () => {
    const customBreakdown: DilemmaBreakdown = {
      ...FALLBACK_PRESET.breakdown,
      shockScenarios: ["入职半年遭遇核心业务裁撤", "降薪三成且年终奖取消", "团队重组被迫转岗运维"],
    };

    const scenarios = deriveShockScenarios(customBreakdown);
    expect(scenarios).toHaveLength(3);
    expect(scenarios.map((s) => s.title)).toEqual([
      "入职半年遭遇核心业务裁撤",
      "降薪三成且年终奖取消",
      "团队重组被迫转岗运维",
    ]);
    for (const s of scenarios) {
      expect(s.prompt.startsWith("【压力测试】")).toBe(true);
      expect(s.impactHint.length).toBeLessThanOrEqual(18);
      expect(s.title).not.toContain("…");
    }
  });

  it("derives 3 tailored stress-test scenarios for 考研, 大厂/副业, and public_debate", () => {
    const kyScenarios = deriveShockScenarios(FALLBACK_PRESET.breakdown);
    expect(kyScenarios).toHaveLength(3);
    expect(kyScenarios.some((s) => s.title.includes("二战"))).toBe(true);
    expect(kyScenarios.every((s) => s.prompt.startsWith("【压力测试】"))).toBe(true);

    const jobBreakdown: DilemmaBreakdown = {
      ...FALLBACK_PRESET.breakdown,
      rawInput: "大厂加班多但薪资高，纠结留在大厂还是辞职做副业独立开发",
      summary: "大厂留任与辞职全职副业之间的风险权衡",
      options: ["留在大厂", "全职做副业"],
    };
    const jobScenarios = deriveShockScenarios(jobBreakdown);
    expect(jobScenarios).toHaveLength(3);
    expect(jobScenarios.some((s) => s.title.includes("裁员") || s.title.includes("副业"))).toBe(true);
    expect(jobScenarios.every((s) => s.prompt.startsWith("【压力测试】"))).toBe(true);

    const debateBreakdown: DilemmaBreakdown = {
      ...FALLBACK_PRESET.breakdown,
      topicKind: "public_debate",
      rawInput: "如何评价 AI 编程工具对初级程序员就业的长期影响？",
      summary: "探讨 AI 编程普及对初级程序员岗位结构与成长路径的影响",
      options: ["看好效率红利", "警惕入门断层"],
    };
    const debateScenarios = deriveShockScenarios(debateBreakdown);
    expect(debateScenarios).toHaveLength(3);
    expect(debateScenarios.some((s) => s.title.includes("红利") || s.title.includes("监管"))).toBe(
      true
    );
    expect(debateScenarios.every((s) => s.prompt.startsWith("【压力测试】"))).toBe(true);
  });
});

describe("pickClashSeatIndices", () => {
  it("picks positive vs regret seat indices identically for frontend arc and backend clash", () => {
    expect(pickClashSeatIndices(SEATS)).toEqual([0, 1]);
    // Reordered: positive at 0, mixed at 1, mixed at 2, regret at 3 -> must pick [0, 3], NOT [0, 1]
    const reordered = [SEATS[0], SEATS[2], SEATS[3], SEATS[1]];
    expect(pickClashSeatIndices(reordered)).toEqual([0, 3]);
    expect(pickClashSeatIndices([SEATS[0]])).toBeNull();
    expect(isValidClashPair({ fromIdx: 0, toIdx: 3 })).toBe(true);
    expect(isValidClashPair({ fromIdx: 1, toIdx: 1 })).toBe(false);
    expect(isValidClashPair({ fromIdx: -1, toIdx: 2 })).toBe(false);
    expect(isValidClashPair(null)).toBe(false);
  });
});

describe("classifyShockReaction", () => {
  it("classifies honest boundary, pain warning, explicit buffer, and neutral fallback without false green shields", () => {
    expect(classifyShockReaction("哪怕再厉害也无妨", true)).toEqual({
      badge: "🧭 原帖未遇此变数",
      tone: "honest",
    });
    expect(
      classifyShockReaction("但存款见底这种变数我原帖没写过，不敢替你判断，你务必先算清止损边界。")
    ).toEqual({
      badge: "🧭 原帖未遇此变数",
      tone: "honest",
    });
    expect(
      classifyShockReaction("你假设的二战落榜且存款见底，我帖里没写过，不敢编。")
    ).toEqual({
      badge: "🧭 原帖未遇此变数",
      tone: "honest",
    });
    expect(classifyShockReaction("坦诚说我当时没遇到裁员这种情况，不好说具体结果。")).toEqual({
      badge: "🧭 原帖未遇此变数",
      tone: "honest",
    });
    expect(classifyShockReaction("当年真的踩坑了，遭遇裁员后现金流直接扛不住，非常后悔。")).toEqual({
      badge: "⚠️ 亲历硬伤预警",
      tone: "warn",
    });
    expect(classifyShockReaction("我当时提前留了半年生活费和实习项目背书，心态稳得多。")).toEqual({
      badge: "🛡️ 原帖提及应对退路",
      tone: "shield",
    });
    // Echoing shock prompt keywords ("裁员"/"落榜") while describing a concrete fallback buffer must classify as shield, not warn
    expect(
      classifyShockReaction("当年遇到裁员后我靠提前留好的半年存款和副业退路稳住了节奏。")
    ).toEqual({
      badge: "🛡️ 原帖提及应对退路",
      tone: "shield",
    });
    // No buffer, pain, or boundary keywords -> must NOT falsely award green shield
    expect(classifyShockReaction("按我原帖的经历，当时就是按部就班推进工作节奏。")).toEqual({
      badge: "💬 原帖视角回应",
      tone: "neutral",
    });
  });
});

describe("normalizeShockScenarios", () => {
  it("sanitizes up to 3 valid titles without ellipsis and returns undefined on empty", () => {
    expect(normalizeShockScenarios(null)).toBeUndefined();
    expect(normalizeShockScenarios(["太短", "带有省略号…的非法标题"])).toBeUndefined();

    const cleaned = normalizeShockScenarios([
      "1. “二战落榜且存款见底。”",
      "- 入职半年遭遇业务裁撤！",
      "二战落榜且存款见底",
      "连续三个月副业零收入",
      "第四条应该被截断忽略",
    ]);
    expect(cleaned).toEqual(["二战落榜且存款见底", "入职半年遭遇业务裁撤", "连续三个月副业零收入"]);
  });
});

describe("buildCustomShockScenario", () => {
  it("sanitizes custom shock titles, rejects too-short inputs, and generates strict grounding prompts", () => {
    expect(buildCustomShockScenario("太短")).toBeNull();
    expect(buildCustomShockScenario("  「」  ")).toBeNull();

    const personal = buildCustomShockScenario("  “家里突然要还 20 万应急债！”  ", false);
    expect(personal).not.toBeNull();
    expect(personal?.id).toBe("shock_custom");
    expect(personal?.title).toBe("家里突然要还 20 万应急债");
    expect(personal?.prompt).toContain("【压力测试】");
    expect(personal?.prompt).toContain("绝不编造");

    const debate = buildCustomShockScenario("行业补贴明年全面退坡", true);
    expect(debate?.prompt).toContain("反事实假设");
    expect(debate?.prompt).toContain("一线观察");

    // Leading digits that are part of the scenario itself (e.g. "35岁", "2027年") must be preserved,
    // while delimited list prefixes like "1. " or "2、" are stripped.
    expect(buildCustomShockScenario("35岁被裁员且背负房贷")?.title).toBe("35岁被裁员且背负房贷");
    expect(buildCustomShockScenario("2027年行业补贴退坡", true)?.title).toBe("2027年行业补贴退坡");
    expect(buildCustomShockScenario("1. 35岁失业")?.title).toBe("35岁失业");
    expect(buildCustomShockScenario("2、3个月零收入")?.title).toBe("3个月零收入");
  });
});
