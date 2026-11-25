import { describe, expect, it } from "vitest";
import { analyzeDilemma, conveneRoundtable, generateDecisionCard } from "../pipeline";
import { FALLBACK_PRESET } from "../presets";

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
});
