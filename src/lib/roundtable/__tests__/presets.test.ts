import { describe, expect, it } from "vitest";
import { findMatchingPreset, getPresetById, STARTER_DILEMMAS } from "../presets";
import {
  FEATURED_PRESET_PREVIEWS,
  getFeaturedPresetPreview,
  getLoadedPresetById,
  isKnownStarterId,
  loadPresetById,
} from "../presets-meta";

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

  it("matches presets cleanly by ID, case-insensitive tag tokens, or falls back safely", () => {
    expect(findMatchingPreset("hk-master").id).toBe("hk-master");
    expect(findMatchingPreset(undefined, "拿到大厂和国企的 offer 怎么选").id).toBe("bigtech-vs-soe");
    expect(findMatchingPreset("unknown-id").seats.length).toBeGreaterThanOrEqual(3);
  });

  it("provides lightweight featured previews and lazy-loads full preset packs via presets-meta", async () => {
    expect(isKnownStarterId("ky-vs-work")).toBe(true);
    expect(isKnownStarterId("nonexistent")).toBe(false);
    expect(Object.keys(FEATURED_PRESET_PREVIEWS)).toEqual([
      "ky-vs-work",
      "bigtech-vs-soe",
      "sz-vs-hometown",
    ]);
    for (const id of Object.keys(FEATURED_PRESET_PREVIEWS)) {
      const preview = getFeaturedPresetPreview(id);
      expect(preview?.seats).toHaveLength(4);
    }

    const loaded = await loadPresetById("hk-master");
    expect(loaded?.id).toBe("hk-master");
    expect(loaded?.isRealZhihuPack).toBe(true);
    expect(getLoadedPresetById("hk-master")?.id).toBe("hk-master");
  });
});
