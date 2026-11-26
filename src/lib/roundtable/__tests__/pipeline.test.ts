import { describe, expect, it } from "vitest";
import { findUnsupportedQuantitativeClaims } from "../citation";
import {
  analyzeDilemma,
  conveneRoundtable,
  generateDecisionCard,
  generateRoundtableTurns,
  inferTopicKind,
  normalizeQuickContextChips,
} from "../pipeline";
import { FALLBACK_PRESET } from "../presets";
import { signRoundtableSeats, verifyRoundtableSeatsSignature } from "../seat-token";
import { enrichSeatSimilarity } from "../similarity";

describe("roundtable graceful degradation without API keys", () => {
  it("falls back cleanly to heuristic breakdown, real preset pack, and decision card", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;

    try {
      const a = await analyzeDilemma("纠结继续在大厂加班还是去国企养老？");
      expect(a.mode).toBe("heuristic");
      expect(a.breakdown.options.length).toBeGreaterThanOrEqual(2);
      expect(a.breakdown.topicKind).toBe("personal_choice");
      expect(a.breakdown.quickContextChips?.length).toBeGreaterThanOrEqual(3);
      expect(a.breakdown.searchQueries.length).toBe(2);

      const c = await conveneRoundtable(a.breakdown);
      expect(c.degraded).toBe(true);
      expect(c.degradedReason).toBeTruthy();
      expect(c.seats.length).toBeGreaterThanOrEqual(3);

      const cardRes = await generateDecisionCard({
        breakdown: a.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
        leaning: {
          initialValue: 50,
          currentValue: 75,
          leftOption: "大厂",
          rightOption: "国企",
        },
      });
      expect(cardRes.card.leaningShiftSummary).toContain("50%");
      expect(cardRes.card.leaningShiftSummary).toContain("75%");
      expect(cardRes.card.sources.length).toBeGreaterThanOrEqual(3);
    } finally {
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });

  it("distinguishes public debate topics and generates complete non-truncated chips", () => {
    expect(inferTopicKind("如何评价谷歌 AI 逆袭？")).toBe("public_debate");
    expect(inferTopicKind("双非大三，纠结考研还是直接进大厂")).toBe("personal_choice");

    const chips = normalizeQuickContextChips(
      ["+ 想看反方核心质疑。", "太短", "这是一段故意超长超过十八个字符会被过滤掉的无效背景芯片测试"],
      ["技术护城河", "商业化落地"],
      "public_debate"
    );
    expect(chips.length).toBeGreaterThanOrEqual(3);
    expect(chips).toContain("想看反方核心质疑");
    expect(chips.every((c) => c.length >= 4 && c.length <= 18 && !c.includes("…"))).toBe(true);
  });

  it("recalculates live seat similarity without breaking immutable seatSignature", () => {
    const sig = signRoundtableSeats(FALLBACK_PRESET.seats);
    const reScored = enrichSeatSimilarity(FALLBACK_PRESET.seats, FALLBACK_PRESET.breakdown, {
      followUpNote: "双非本科应届生，担心秋招和大厂转正压力",
      hasUserBackground: true,
    });
    expect(verifyRoundtableSeatsSignature(reScored, sig)).toBe(true);
  });

  it("supports userContext in generateRoundtableTurns and generateDecisionCard without breaking citation or quantitative checks", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;

    const userContext = "双非本科应届生，存款只有 3 万，更担心大厂试用期风险";

    try {
      const turnRes = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
        roundIndex: 0,
        userContext,
      });

      expect(turnRes.mode).toBe("heuristic");
      expect(turnRes.turns.length).toBeGreaterThanOrEqual(3);
      const seatTurns = turnRes.turns.filter((t) => t.speakerType === "seat");
      expect(seatTurns.length).toBeGreaterThanOrEqual(2);
      expect(
        seatTurns.every((t) => t.citedSourceIds.length > 0 && !t.downgradedToSpeculation)
      ).toBe(true);

      // Echoing numeric facts supplied in userContext must not be flagged as fabricated claims
      const seatQuotes = FALLBACK_PRESET.seats[0].experiences.map(
        (e) => `${e.source.title} ${e.quote}`
      );
      const userEvidenceContext = `${FALLBACK_PRESET.breakdown.rawInput} ${FALLBACK_PRESET.breakdown.summary} ${userContext}`;
      expect(
        findUnsupportedQuantitativeClaims(
          "结合你目前存款只有3万、又担心大厂试用期风险的处境，建议先留足缓冲再做决定。",
          seatQuotes,
          userEvidenceContext
        )
      ).toEqual([]);

      const cardRes = await generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: turnRes.turns,
        userContext,
      });

      expect(cardRes.card.dilemmaTitle).toBeTruthy();
      expect(cardRes.card.optionFits.length).toBeGreaterThanOrEqual(2);
      expect(cardRes.card.commonPitfalls.length).toBeGreaterThanOrEqual(2);
      expect(cardRes.card.nextStepActions?.length ?? 0).toBeGreaterThanOrEqual(2);
      expect(cardRes.card.hostNote).toBeTruthy();
      expect(cardRes.card.sources.length).toBeGreaterThanOrEqual(3);
    } finally {
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });
});
