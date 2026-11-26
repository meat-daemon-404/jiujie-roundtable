import { describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import { enrichSeatSimilarity } from "../similarity";

describe("enrichSeatSimilarity", () => {
  it("assigns match scores and reasons and ensures a clear top match", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const enriched = enrichSeatSimilarity(
      pack.seats,
      pack.breakdown,
      "我是双非计算机大三，存款不多，最怕二战失败浪费一年"
    );

    expect(enriched).toHaveLength(pack.seats.length);
    for (const s of enriched) {
      expect(s.matchScore).toBeGreaterThanOrEqual(55);
      expect(s.matchScore).toBeLessThanOrEqual(99);
      expect(s.matchReason?.length).toBeGreaterThan(2);
    }

    const sorted = [...enriched].sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
    expect((sorted[0].matchScore ?? 0) > (sorted[1].matchScore ?? 0)).toBe(true);
  });
});
