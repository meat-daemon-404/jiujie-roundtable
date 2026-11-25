import { describe, expect, it } from "vitest";
import { findMatchingPreset, getPresetById, STARTER_DILEMMAS } from "../presets";

describe("real Zhihu starter presets", () => {
  it("loads all 8 starter dilemma packs with genuine Zhihu sources", () => {
    expect(STARTER_DILEMMAS).toHaveLength(8);
    for (const starter of STARTER_DILEMMAS) {
      const pack = getPresetById(starter.id);
      expect(pack).not.toBeNull();
      expect(pack?.isRealZhihuPack).toBe(true);
      expect(pack?.seats.length).toBeGreaterThanOrEqual(3);
      for (const seat of pack?.seats ?? []) {
        expect(seat.experiences.length).toBeGreaterThanOrEqual(1);
        expect(seat.experiences[0].source.url).toMatch(/^https:\/\/(www|zhuanlan)\.zhihu\.com\//);
      }
    }
  });

  it("matches presets cleanly by ID or falls back safely", () => {
    expect(findMatchingPreset("hk-master").id).toBe("hk-master");
    expect(findMatchingPreset("unknown-id").seats.length).toBeGreaterThanOrEqual(3);
  });
});
