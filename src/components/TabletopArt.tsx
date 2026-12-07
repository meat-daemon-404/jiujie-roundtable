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
  kanshanSrc?: string;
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
 * Crisp Zhihu Roundtable Centerpiece Dial (208x208).
 * Pure white disc framed by a subtle Zhihu Blue aura ring, concentric architectural
 * hairlines, vivid #0066FF active speaker sweep, and centered topic typography.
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
  kanshanSrc,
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
        : topicBadge || "本场议题";

  const isLiveHighlight = Boolean(speakingSeatLabel) || isHostSpeaking;

  return (
    <div
      style={{ background: "#FFFFFF" }}
      className={`salon-tabletop relative flex h-[208px] w-[208px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-full border px-5 text-center shadow-[0_2px_12px_-4px_rgba(0,102,255,0.12),0_1px_3px_rgba(18,18,18,0.08)] transition-[border-color,box-shadow] duration-300 motion-reduce:transition-none select-none ${
        isLiveHighlight
          ? "border-[#0066FF]/50 ring-4 ring-[#0066FF]/[0.12]"
          : isShockMode
            ? "border-[#FF6A00]/45 ring-4 ring-[#FF6A00]/[0.08]"
            : "border-[#0066FF]/20 ring-4 ring-[#0066FF]/[0.06]"
      }`}
    >
      {/* Crisp Zhihu Concentric Precision Dial */}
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
              <stop offset="0%" stopColor="#F1403C" />
              <stop offset="100%" stopColor="#0066FF" />
            </linearGradient>
          )}
        </defs>

        <circle cx="104" cy="104" r="103" fill="#FFFFFF" />

        {/* Concentric Zhihu hairlines */}
        <circle cx="104" cy="104" r="97.5" stroke="#E6EEFF" strokeWidth="1.2" />
        <circle cx="104" cy="104" r="84" stroke="#F0F2F7" strokeWidth="1" />
        <circle
          cx="104"
          cy="104"
          r="71"
          stroke="#F0F2F7"
          strokeWidth="0.9"
          strokeDasharray="2 4"
        />

        {/* 12 precision ticks */}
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
              stroke={isCardinal ? "#0066FF" : "#8590A6"}
              strokeWidth={isCardinal ? 1.25 : 0.85}
              strokeOpacity={isCardinal ? 0.28 : 0.22}
              strokeLinecap="round"
            />
          );
        })}

        {/* 4 seat-direction anchor dots */}
        {SEAT_NODE_ANGLES.map((deg) => {
          const pt = polarPoint(deg, 91.5);
          return (
            <circle
              key={deg}
              cx={pt.x}
              cy={pt.y}
              r="2.4"
              fill="#0066FF"
              fillOpacity="0.28"
            />
          );
        })}

        {/* Shock calibration dashed ring */}
        {isShockMode && (
          <circle
            cx="104"
            cy="104"
            r="93.5"
            stroke="#FF6A00"
            strokeOpacity="0.45"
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
              strokeWidth="1.8"
              strokeDasharray="5 4"
              strokeLinecap="round"
              fill="none"
              className="active-ray-line"
            />
            <circle
              cx={clashGeometry.fromPt.x}
              cy={clashGeometry.fromPt.y}
              r="3.2"
              fill="#F1403C"
              stroke="#FFFFFF"
              strokeWidth="1"
            />
            <circle
              cx={clashGeometry.toPt.x}
              cy={clashGeometry.toPt.y}
              r="3.2"
              fill="#0066FF"
              stroke="#FFFFFF"
              strokeWidth="1"
            />
          </g>
        )}
      </svg>

      {/* Vivid Zhihu Blue Directional Active Speaker Arc Sweep */}
      <div
        aria-hidden="true"
        className="salon-spotlight pointer-events-none absolute inset-0 rounded-full"
        style={{
          opacity: spotlightAngle !== null ? 1 : 0,
          transform: `rotate(${spotlightAngle ?? 0}deg)`,
          background:
            "conic-gradient(from -24deg at 50% 50%, rgba(0,102,255,0.18) 0deg, rgba(0,102,255,0.05) 38deg, transparent 54deg)",
        }}
      />

      {/* Centered 3D Liu Kanshan & Zhihu Editorial Typography & 4-Dot Progress */}
      <div className="relative z-10 flex w-full max-w-[144px] flex-col items-center">
        {kanshanSrc && (
          <div className="relative mb-0.5 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0.5 h-2 w-10 rounded-full bg-[#0066FF]/15 blur-[2px]"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={kanshanSrc}
              alt="刘看山主持圆桌"
              width={64}
              height={64}
              className="relative z-10 h-16 w-16 object-contain drop-shadow-[0_6px_10px_rgba(0,102,255,0.18)]"
            />
          </div>
        )}
        <div className="inline-flex max-w-full items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              isShockMode && !isLiveHighlight ? "bg-[#FF6A00]" : "bg-[#0066FF]"
            }`}
          />
          <span
            className={`truncate text-[11px] font-semibold tracking-[0.04em] ${
              isShockMode && !isLiveHighlight ? "text-[#D46B08]" : "text-[#0066FF]"
            }`}
          >
            {plaqueLabel}
          </span>
        </div>

        <p className="font-editorial mt-0.5 line-clamp-2 w-full text-[11px] font-semibold leading-[1.3] tracking-[-0.01em] text-[#191B1F]">
          {topicSummary || "正在讨论中"}
        </p>

        {isShockMode && (
          <p
            title={trimmedShockTitle}
            className="mt-1 line-clamp-1 max-w-full rounded-[4px] bg-[#FFF7E6] px-2 py-0.5 text-[10px] font-medium text-[#D46B08]"
          >
            {trimmedShockTitle}
          </p>
        )}

        {isLiveHighlight && activeQuote && !kanshanSrc ? (
          <p className="mt-1 line-clamp-2 w-full text-[11px] leading-[1.4] text-[#646A73]">
            “{activeQuote}”
          </p>
        ) : null}

        <div
          role="status"
          aria-label={`圆桌发言进度：已发言 ${clampedSpoken} / ${safeTotal} 席`}
          title={`已发言 ${clampedSpoken}/${safeTotal} 席`}
          className="mt-1.5 inline-flex items-center gap-1.5"
        >
          {Array.from({ length: safeTotal }).map((_, idx) => {
            const lit = idx < clampedSpoken;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full transition-colors duration-200 motion-reduce:transition-none ${
                  lit ? "bg-[#0066FF]" : "bg-[#E6EEFF]"
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
