/**
 * Single-source-of-truth constants shared across server grounding and client salon UI.
 */

export const CITATION_SPLIT = /(\[(?:来源|SRC):[A-Za-z0-9_-]+\])/g;
export const CITATION_ID = /^\[(?:来源|SRC):([A-Za-z0-9_-]+)\]$/;

export interface SeatPaletteStyle {
  name: string;
  badge: string;
  border: string;
  accentLeft: string;
  bg: string;
  pill: string;
  ring: string;
  dot: string;
  /** Clockwise degree from 12 o'clock used by the oak tabletop spotlight cone */
  angle: number;
}

export const SEAT_PALETTE: readonly SeatPaletteStyle[] = [
  {
    name: "cobalt",
    badge: "bg-blue-600 text-white",
    border: "border-blue-300/90",
    accentLeft: "border-l-blue-500",
    bg: "bg-white/95",
    pill: "bg-blue-50 text-blue-800 border-blue-200/80",
    ring: "ring-2 ring-blue-500 shadow-lg shadow-blue-500/15",
    dot: "bg-blue-500",
    angle: -55, // 10 o'clock
  },
  {
    name: "amber",
    badge: "bg-amber-600 text-white",
    border: "border-amber-300/90",
    accentLeft: "border-l-amber-500",
    bg: "bg-white/95",
    pill: "bg-amber-50 text-amber-900 border-amber-200/80",
    ring: "ring-2 ring-amber-500 shadow-lg shadow-amber-500/15",
    dot: "bg-amber-500",
    angle: 55, // 2 o'clock
  },
  {
    name: "emerald",
    badge: "bg-emerald-600 text-white",
    border: "border-emerald-300/90",
    accentLeft: "border-l-emerald-500",
    bg: "bg-white/95",
    pill: "bg-emerald-50 text-emerald-900 border-emerald-200/80",
    ring: "ring-2 ring-emerald-500 shadow-lg shadow-emerald-500/15",
    dot: "bg-emerald-500",
    angle: -125, // 8 o'clock
  },
  {
    name: "violet",
    badge: "bg-violet-600 text-white",
    border: "border-violet-300/90",
    accentLeft: "border-l-violet-500",
    bg: "bg-white/95",
    pill: "bg-violet-50 text-violet-900 border-violet-200/80",
    ring: "ring-2 ring-violet-500 shadow-lg shadow-violet-500/15",
    dot: "bg-violet-500",
    angle: 125, // 4 o'clock
  },
] as const;
