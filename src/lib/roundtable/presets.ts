import startersData from "../../../data/presets/starters.json";
import {
  STARTER_DILEMMAS,
  type PresetDilemma,
  type StarterDilemmaMeta,
} from "./presets-meta";

export { STARTER_DILEMMAS, type PresetDilemma, type StarterDilemmaMeta };

const LOADED_PRESETS: PresetDilemma[] = Array.isArray(startersData)
  ? (startersData as PresetDilemma[])
  : [];

export function getPresetById(presetId: string): PresetDilemma | null {
  return LOADED_PRESETS.find((p) => p.id === presetId) ?? null;
}

export function findMatchingPreset(presetId?: string, rawInput?: string): PresetDilemma {
  if (presetId) {
    const exact = LOADED_PRESETS.find((p) => p.id === presetId);
    if (exact) return exact;
  }
  if (rawInput) {
    const text = rawInput.trim();
    const lowerText = text.toLowerCase();
    const matched = LOADED_PRESETS.find((p) => {
      if (p.rawInput === text) return true;
      const lowerTag = p.tag.toLowerCase();
      if (lowerText.includes(lowerTag)) return true;
      const tokens = lowerTag
        .split(/[\s/·与、，,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);
      return tokens.some((tok) => lowerText.includes(tok));
    });
    if (matched) return matched;
  }
  const first = LOADED_PRESETS[0];
  if (!first) {
    throw new Error("Preset pack data/presets/starters.json is empty or missing");
  }
  return first;
}
