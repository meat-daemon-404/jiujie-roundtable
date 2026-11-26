import { describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import { enrichSeatSimilarity } from "../similarity";

describe("enrichSeatSimilarity", () => {
  it("omits similarity badges when user provides no personal background (instant preset)", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const enriched = enrichSeatSimilarity(pack.seats, pack.breakdown, {
      hasUserBackground: false,
    });
    expect(enriched.every((s) => s.matchTier === undefined && s.matchReason === undefined)).toBe(
      true
    );
  });

  it("assigns honest qualitative tiers and concrete reasons when user provides context", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const enriched = enrichSeatSimilarity(pack.seats, pack.breakdown, {
      hasUserBackground: true,
      followUpNote: "我是双非计算机大三，存款不多，最怕二战失败浪费一年",
    });

    const highMatches = enriched.filter((s) => s.matchTier === "high");
    expect(highMatches).toHaveLength(1);
    expect(highMatches[0].matchReason?.length).toBeGreaterThan(2);
  });
});
