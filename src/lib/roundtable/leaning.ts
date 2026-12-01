import type { LeaningMilestone } from "./types";

/**
 * Samples at most 5 evenly distributed leaning trajectory milestones so
 * both the screen SVG sparkline and the 2x Canvas PNG poster stay visually identical.
 */
export function sampleLeaningMilestones(rawPts: LeaningMilestone[]): LeaningMilestone[] {
  if (rawPts.length <= 5) return rawPts;
  return [
    rawPts[0],
    rawPts[Math.floor(rawPts.length * 0.25)],
    rawPts[Math.floor(rawPts.length * 0.5)],
    rawPts[Math.floor(rawPts.length * 0.75)],
    rawPts[rawPts.length - 1],
  ];
}
