"use client";

import { useId } from "react";
import { isValidClashPair } from "@/lib/roundtable/bias-mirror";

interface TabletopArtProps {
  topicSummary?: string;
  activeQuote?: string;
  speakingSeatLabel?: string;
  isHostSpeaking?: boolean;
  spotlightAngle: number | null;
  topicBadge: string;
  spokenCount: number;
  totalSeats: number;
  activeShockTitle?: string | null;
  clashPair?: { fromIdx: number; toIdx: number; label?: string } | null;
}

const DIAL_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;
const SEAT_NODE_ANGLES = [-55, 55, -125, 125] as const;

function polarPoint(degFromTop: number, radius: number, cx = 104, cy = 104) {
  const rad = (degFromTop * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.sin(rad)).toFixed(2)),
    y: Number((cy - radius * Math.cos(rad)).toFixed(2)),
  };
}

/**
 * Architectural monochrome precision dial centerpiece (208x208).
 * Crisp white disc with 1px concentric rings, delicate radial index ticks,
 * active speaker highlight sweep, and minimal centered topic typography.
 */
export function TabletopArt({
  topicSummary,
  activeQuote,
  speakingSeatLabel,
  isHostSpeaking = false,
  spotlightAngle,
  topicBadge,
  spokenCount,
  totalSeats,
  activeShockTitle = null,
  clashPair = null,
}: TabletopArtProps) {
  const uid = useId();
  const clashGradId = `${uid}-clash`;

  const safeTotal = Math.max(1, Math.min(totalSeats || 4, 6));
  const clampedSpoken = Math.max(0, Math.min(spokenCount, safeTotal));

  const trimmedShockTitle = activeShockTitle?.trim() || "";
  const isShockMode = Boolean(trimmedShockTitle);

  const hasValidClash = isValidClashPair(clashPair);

  const clashGeometry =
    hasValidClash && clashPair
      ? (() => {
          const fromPt = polarPoint(SEAT_NODE_ANGLES[clashPair.fromIdx], 88);
          const toPt = polarPoint(SEAT_NODE_ANGLES[clashPair.toIdx], 88);
          const midX = (fromPt.x + toPt.x) / 2;
          const midY = (fromPt.y + toPt.y) / 2;
          const isDiagonal = Math.hypot(midX - 104, midY - 104) < 6;
          const ctrlX = 104;
          const ctrlY = isDiagonal ? 88 : 104;
          return { fromPt, toPt, ctrlX, ctrlY };
        })()
      : null;

  const plaqueLabel = speakingSeatLabel
    ? speakingSeatLabel
    : isHostSpeaking
      ? "刘看山主持"
      : isShockMode
        ? "变数压测"
        : topicBadge;

  const isLiveHighlight = Boolean(speakingSeatLabel) || isHostSpeaking;

  return (
    <div
      style={{ background: "#FFFFFF" }}
      className={`salon-tabletop relative flex h-[208px] w-[208px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-full border px-5 text-center shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-16px_rgba(0,0,0,0.12)] transition-[border-color,box-shadow] duration-300 motion-reduce:transition-none select-none ${
        isLiveHighlight
          ? "border-[#1763e8]/45"
          : isShockMode
            ? "border-[#111111]/45"
            : "border-[#E5E5E2]"
      }`}
    >
      {/* Architectural Monochrome Concentric Precision Dial */}
      <svg
        aria-hidden="true"
        viewBox="0 0 208 208"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          {clashGeometry && (
            <linearGradient
              id={clashGradId}
              x1={clashGeometry.fromPt.x}
              y1={clashGeometry.fromPt.y}
              x2={clashGeometry.toPt.x}
              y2={clashGeometry.toPt.y}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#111111" />
              <stop offset="100%" stopColor="#1763e8" />
            </linearGradient>
          )}
        </defs>

        <circle cx="104" cy="104" r="103" fill="#FFFFFF" />

        {/* Concentric architectural hairlines */}
        <circle cx="104" cy="104" r="97.5" stroke="#E5E5E2" strokeWidth="1" />
        <circle cx="104" cy="104" r="84" stroke="#EFEFEC" strokeWidth="1" />
        <circle
          cx="104"
          cy="104"
          r="71"
          stroke="#EFEFEC"
          strokeWidth="0.9"
          strokeDasharray="2 4"
        />

        {/* 12 minimal precision ticks */}
        {DIAL_ANGLES.map((deg) => {
          const isCardinal = deg % 90 === 0;
          const p1 = polarPoint(deg, isCardinal ? 89 : 92);
          const p2 = polarPoint(deg, 96.5);
          return (
            <line
              key={deg}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="#111111"
              strokeWidth={isCardinal ? 1.25 : 0.85}
              strokeOpacity={isCardinal ? 0.16 : 0.07}
              strokeLinecap="round"
            />
          );
        })}

        {/* 4 seat-direction architectural anchor dots */}
        {SEAT_NODE_ANGLES.map((deg) => {
          const pt = polarPoint(deg, 91.5);
          return (
            <circle
              key={deg}
              cx={pt.x}
              cy={pt.y}
              r="2.2"
              fill="#D4D4CF"
            />
          );
        })}

        {/* Shock calibration dashed ring */}
        {isShockMode && (
          <circle
            cx="104"
            cy="104"
            r="93.5"
            stroke="#111111"
            strokeOpacity="0.32"
            strokeWidth="1.25"
            strokeDasharray="5 4"
            className="active-ray-line"
          />
        )}

        {/* Clash arc connecting two opposing seat nodes */}
        {clashGeometry && (
          <g>
            <path
              d={`M ${clashGeometry.fromPt.x} ${clashGeometry.fromPt.y} Q ${clashGeometry.ctrlX} ${clashGeometry.ctrlY} ${clashGeometry.toPt.x} ${clashGeometry.toPt.y}`}
              stroke={`url(#${clashGradId})`}
              strokeWidth="1.75"
              strokeDasharray="5 4"
              strokeLinecap="round"
              fill="none"
              className="active-ray-line"
            />
            <circle
              cx={clashGeometry.fromPt.x}
              cy={clashGeometry.fromPt.y}
              r="3"
              fill="#111111"
              stroke="#FFFFFF"
              strokeWidth="1"
            />
            <circle
              cx={clashGeometry.toPt.x}
              cy={clashGeometry.toPt.y}
              r="3"
              fill="#1763e8"
              stroke="#FFFFFF"
              strokeWidth="1"
            />
          </g>
        )}
      </svg>

      {/* Clean Directional Active Speaker Arc Sweep */}
      <div
        aria-hidden="true"
        className="salon-spotlight pointer-events-none absolute inset-0 rounded-full"
        style={{
          opacity: spotlightAngle !== null ? 1 : 0,
          transform: `rotate(${spotlightAngle ?? 0}deg)`,
          background:
            "conic-gradient(from -22deg at 50% 50%, rgba(23,99,232,0.12) 0deg, rgba(23,99,232,0.03) 34deg, transparent 48deg)",
        }}
      />

      {/* Minimal Centered Editorial Typography & 4-Dot Progress */}
      <div className="relative z-10 flex w-full max-w-[136px] flex-col items-center">
        <div className="inline-flex max-w-full items-center gap-1.5">
          {isLiveHighlight && (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#1763e8]"
            />
          )}
          <span
            className={`truncate text-[11px] font-medium tracking-[0.04em] ${
              isLiveHighlight
                ? "text-[#1763e8]"
                : isShockMode
                  ? "text-[#111111]"
                  : "text-[#71717A]"
            }`}
          >
            {plaqueLabel}
          </span>
        </div>

        <p
          className={`font-editorial ${
            isShockMode && activeQuote ? "mt-1 line-clamp-2" : "mt-1.5 line-clamp-3"
          } w-full text-[11px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#111111]`}
        >
          {topicSummary || "正在讨论中"}
        </p>

        {isShockMode && (
          <p
            title={trimmedShockTitle}
            className="mt-1 line-clamp-1 max-w-full rounded-md bg-[#F4F4F2] px-2 py-0.5 text-[11px] font-medium text-[#27272A]"
          >
            {trimmedShockTitle}
          </p>
        )}

        {isLiveHighlight && activeQuote ? (
          <p className="mt-1.5 line-clamp-2 w-full text-[11px] leading-[1.4] text-[#52525B]">
            “{activeQuote}”
          </p>
        ) : !isShockMode ? (
          <p className="mt-1 text-[11px] text-[#71717A]">知乎原帖驱动</p>
        ) : null}

        <div
          role="status"
          aria-label={`圆桌发言进度：已发言 ${clampedSpoken} / ${safeTotal} 席`}
          title={`已发言 ${clampedSpoken}/${safeTotal} 席`}
          className="mt-2.5 inline-flex items-center gap-1.5"
        >
          {Array.from({ length: safeTotal }).map((_, idx) => {
            const lit = idx < clampedSpoken;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full transition-colors duration-200 motion-reduce:transition-none ${
                  lit ? "bg-[#111111]" : "bg-[#E5E5E2]"
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
