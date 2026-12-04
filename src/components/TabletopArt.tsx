"use client";

import { useId } from "react";
import { Flame } from "lucide-react";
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
const RIVET_ANGLES = [-55, 55, -125, 125] as const;

function polarPoint(degFromTop: number, radius: number, cx = 104, cy = 104) {
  const rad = (degFromTop * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.sin(rad)).toFixed(2)),
    y: Number((cy - radius * Math.cos(rad)).toFixed(2)),
  };
}

/**
 * Flagship 3D warm oak & brass editorial salon tabletop centerpiece (208x208).
 * Features layered concentric wood grain, 12 horological brass dial ticks,
 * 4 seat-direction gold rivets, restrained rim props, rotating spotlight beam,
 * engraved brass nameplate, and recessed 4-lamp speaking indicators.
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
  const woodGradId = `${uid}-wood`;
  const sheenGradId = `${uid}-sheen`;
  const brassGradId = `${uid}-brass`;
  const rivetGradId = `${uid}-rivet`;
  const coffeeGradId = `${uid}-coffee`;
  const clashGradId = `${uid}-clash`;

  const safeTotal = Math.max(1, Math.min(totalSeats || 4, 6));
  const clampedSpoken = Math.max(0, Math.min(spokenCount, safeTotal));

  const trimmedShockTitle = activeShockTitle?.trim() || "";
  const isShockMode = Boolean(trimmedShockTitle);

  const hasValidClash = isValidClashPair(clashPair);

  const clashGeometry =
    hasValidClash && clashPair
      ? (() => {
          const fromPt = polarPoint(RIVET_ANGLES[clashPair.fromIdx], 88);
          const toPt = polarPoint(RIVET_ANGLES[clashPair.toIdx], 88);
          const midX = (fromPt.x + toPt.x) / 2;
          const midY = (fromPt.y + toPt.y) / 2;
          // Diagonal pairs pass straight through (104, 104); give them a subtle upward arc so the clash reads clearly.
          const isDiagonal = Math.hypot(midX - 104, midY - 104) < 6;
          const ctrlX = 104;
          const ctrlY = isDiagonal ? 88 : 104;
          return { fromPt, toPt, ctrlX, ctrlY };
        })()
      : null;

  const plaqueLabel = speakingSeatLabel
    ? `发言 · ${speakingSeatLabel}`
    : isHostSpeaking
      ? "刘看山 · 主持中"
      : isShockMode
        ? "变数沙盘"
        : topicBadge;

  const isLiveHighlight = Boolean(speakingSeatLabel) || isHostSpeaking;

  return (
    <div
      className={`salon-tabletop relative flex h-[208px] w-[208px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-full border-[5px] px-4 text-center transition-[border-color,box-shadow] duration-300 motion-reduce:transition-none select-none ${
        isShockMode
          ? "border-amber-400/90 shadow-[0_22px_44px_-18px_rgba(180,83,9,0.44),0_0_0_2px_rgba(245,158,11,0.34)]"
          : "border-[#d3b386] shadow-[0_22px_44px_-18px_rgba(84,53,21,0.38),0_0_0_1px_rgba(166,124,70,0.45)]"
      }`}
    >
      {/* Layered Warm Oak Marquetry, Brass Dial & Restrained Salon Props */}
      <svg
        aria-hidden="true"
        viewBox="0 0 208 208"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          <radialGradient id={woodGradId} cx="44%" cy="36%" r="64%">
            <stop offset="0%" stopColor="#fffdf9" />
            <stop offset="44%" stopColor="#f5ebd9" />
            <stop offset="80%" stopColor="#e4cea9" />
            <stop offset="100%" stopColor="#caa575" />
          </radialGradient>
          <radialGradient id={sheenGradId} cx="35%" cy="28%" r="48%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.62" />
            <stop offset="65%" stopColor="#fff9ee" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#fff9ee" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={brassGradId} x1="16" y1="16" x2="192" y2="192" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f3dfb9" />
            <stop offset="38%" stopColor="#c89a5c" />
            <stop offset="72%" stopColor="#9c6e38" />
            <stop offset="100%" stopColor="#e7c996" />
          </linearGradient>
          <radialGradient id={rivetGradId} cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#fff4dc" />
            <stop offset="45%" stopColor="#d8aa6a" />
            <stop offset="100%" stopColor="#8d602c" />
          </radialGradient>
          <radialGradient id={coffeeGradId} cx="42%" cy="38%" r="62%">
            <stop offset="0%" stopColor="#b27d4e" />
            <stop offset="58%" stopColor="#7c4f2b" />
            <stop offset="100%" stopColor="#5c381d" />
          </radialGradient>
          {clashGeometry && (
            <linearGradient
              id={clashGradId}
              x1={clashGeometry.fromPt.x}
              y1={clashGeometry.fromPt.y}
              x2={clashGeometry.toPt.x}
              y2={clashGeometry.toPt.y}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#1763e8" />
            </linearGradient>
          )}
        </defs>

        {/* Base turned warm oak tabletop + top-left salon lamp sheen */}
        <circle cx="104" cy="104" r="103" fill={`url(#${woodGradId})`} />
        <ellipse cx="82" cy="70" rx="68" ry="50" fill={`url(#${sheenGradId})`} />

        {/* Concentric organic oak wood-grain rings */}
        <circle cx="104" cy="104" r="92.5" stroke="#a67a44" strokeOpacity="0.16" strokeWidth="1" />
        <ellipse
          cx="104"
          cy="104"
          rx="83"
          ry="80.5"
          transform="rotate(-12 104 104)"
          stroke="#9d713d"
          strokeOpacity="0.14"
          strokeWidth="0.95"
        />
        <ellipse
          cx="104"
          cy="104"
          rx="72"
          ry="74.5"
          transform="rotate(18 104 104)"
          stroke="#b1854f"
          strokeOpacity="0.13"
          strokeWidth="0.85"
          strokeDasharray="24 6 12 5"
        />
        <circle cx="104" cy="104" r="61" stroke="#a97e48" strokeOpacity="0.1" strokeWidth="0.8" />
        <circle cx="104" cy="104" r="48" stroke="#b68c57" strokeOpacity="0.09" strokeWidth="0.75" />

        {/* Precision inlaid brass trim rings */}
        <circle cx="104" cy="104" r="98" stroke={`url(#${brassGradId})`} strokeWidth="1.6" />
        <circle
          cx="104"
          cy="104"
          r="86.5"
          stroke="#b88d56"
          strokeOpacity="0.34"
          strokeWidth="0.9"
          strokeDasharray="2.5 3.5"
        />

        {/* 12 horological brass dial ticks */}
        {DIAL_ANGLES.map((deg) => {
          const isCardinal = deg % 90 === 0;
          const p1 = polarPoint(deg, isCardinal ? 88.5 : 91.5);
          const p2 = polarPoint(deg, 96.4);
          return (
            <line
              key={deg}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isCardinal ? "#986a34" : "#b88c53"}
              strokeWidth={isCardinal ? 1.65 : 1}
              strokeOpacity={isCardinal ? 0.85 : 0.65}
              strokeLinecap="round"
            />
          );
        })}

        {/* 4 seat-direction warm gold rivets (10 / 2 / 8 / 4 o'clock) */}
        {RIVET_ANGLES.map((deg) => {
          const pt = polarPoint(deg, 92.2);
          return (
            <g key={deg}>
              <circle cx={pt.x + 0.6} cy={pt.y + 0.9} r="3.4" fill="#6b441b" fillOpacity="0.24" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r="3.2"
                fill={`url(#${rivetGradId})`}
                stroke="#8c5f2b"
                strokeOpacity="0.5"
                strokeWidth="0.65"
              />
              <circle cx={pt.x - 0.9} cy={pt.y - 0.9} r="0.9" fill="#fffdf8" fillOpacity="0.88" />
            </g>
          );
        })}

        {/* Top-right rim prop: restrained pour-over coffee cup & rising steam wisps */}
        <g transform="translate(154, 41) rotate(12)" opacity="0.58">
          <ellipse cx="1.2" cy="2" rx="12.5" ry="11.6" fill="#6e4820" fillOpacity="0.16" />
          <ellipse
            cx="0"
            cy="0"
            rx="12"
            ry="11.2"
            fill="#faf4e8"
            stroke="#c6a377"
            strokeWidth="0.9"
          />
          <circle cx="0" cy="0" r="8.2" fill="#fffdf9" stroke="#bda079" strokeWidth="0.85" />
          <circle cx="0" cy="0" r="6.1" fill={`url(#${coffeeGradId})`} />
          <path
            d="M-3.2 -1.6c1.2-1.4 3.4-1.8 5.2-.8"
            stroke="#e4bf92"
            strokeOpacity="0.55"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          {/* Ceramic handle */}
          <path
            d="M7.6 -2.2 C12.4 -3.1 12.7 2.8 7.6 2.3"
            stroke="#d7bc96"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M7.6 -2.2 C11.9 -2.9 12.1 2.4 7.6 2.1"
            stroke="#fffbf2"
            strokeWidth="0.9"
            strokeLinecap="round"
            fill="none"
          />
          {/* Delicate steam curls */}
          <g className="motion-safe:animate-pulse">
            <path
              d="M-2.8 -10.5c-1.4-2.4 1.5-4.3 0.2-6.8"
              stroke="#a88052"
              strokeOpacity="0.7"
              strokeWidth="1.05"
              strokeLinecap="round"
            />
            <path
              d="M1.6 -11.4c-1.3-2.2 1.4-4.1 0.1-6.5"
              stroke="#b78e5f"
              strokeOpacity="0.58"
              strokeWidth="0.95"
              strokeLinecap="round"
            />
            <path
              d="M5.4 -9.6c-0.9-1.8 1.2-3.3 0.2-5.1"
              stroke="#b78e5f"
              strokeOpacity="0.45"
              strokeWidth="0.85"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Bottom-left rim prop: open kraft-paper salon notebook & slender fountain pen */}
        <g transform="translate(50, 160) rotate(-28)" opacity="0.52">
          <rect x="-15.5" y="-9.5" width="32" height="21" rx="2.6" fill="#6b441b" fillOpacity="0.14" />
          <rect
            x="-16.5"
            y="-10.5"
            width="32"
            height="20.5"
            rx="2.4"
            fill="#d4b180"
            stroke="#9f7643"
            strokeWidth="0.85"
          />
          {/* Splayed cream pages */}
          <path
            d="M-14.5 -8.8 H-0.6 V8.3 H-14.5 Z"
            fill="#fdf9f1"
            stroke="#ccb089"
            strokeWidth="0.55"
          />
          <path
            d="M0.6 -8.8 H13.5 V8.3 H0.6 Z"
            fill="#fbf6eb"
            stroke="#ccb089"
            strokeWidth="0.55"
          />
          <line x1="0" y1="-9" x2="0" y2="8.8" stroke="#a67c46" strokeOpacity="0.55" strokeWidth="0.9" />
          {/* Subtle notebook lines */}
          <line x1="-12" y1="-4.5" x2="-3" y2="-4.5" stroke="#c3a47a" strokeOpacity="0.65" strokeWidth="0.7" />
          <line x1="-12" y1="-1" x2="-3.5" y2="-1" stroke="#c3a47a" strokeOpacity="0.55" strokeWidth="0.7" />
          <line x1="-12" y1="2.5" x2="-5" y2="2.5" stroke="#c3a47a" strokeOpacity="0.5" strokeWidth="0.7" />
          <line x1="3" y1="-4.5" x2="11" y2="-4.5" stroke="#c3a47a" strokeOpacity="0.6" strokeWidth="0.7" />
          <line x1="3" y1="-1" x2="10.2" y2="-1" stroke="#c3a47a" strokeOpacity="0.5" strokeWidth="0.7" />
          {/* Fountain pen resting diagonally */}
          <g transform="translate(8, 3) rotate(36)">
            <rect x="-11" y="-1.4" width="18" height="2.8" rx="1.4" fill="#2c4364" />
            <polygon points="7,-1.2 11.4,0 7,1.2" fill="#c89d66" />
            <rect x="-6.5" y="-1.5" width="2.2" height="3" fill="#e0bc84" />
          </g>
        </g>

        {/* What-If Pressure Sandbox amber calibration dashed ring */}
        {isShockMode && (
          <g>
            <circle
              cx="104"
              cy="104"
              r="95.2"
              stroke="#f59e0b"
              strokeOpacity="0.68"
              strokeWidth="1.5"
              strokeDasharray="6 4"
              className="active-ray-line"
            />
            <circle
              cx="104"
              cy="104"
              r="81.5"
              stroke="#d97706"
              strokeOpacity="0.34"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          </g>
        )}

        {/* Tabletop Head-to-Head Clash Arc connecting two opposing seat rivets */}
        {clashGeometry && (
          <g>
            <path
              d={`M ${clashGeometry.fromPt.x} ${clashGeometry.fromPt.y} Q ${clashGeometry.ctrlX} ${clashGeometry.ctrlY} ${clashGeometry.toPt.x} ${clashGeometry.toPt.y}`}
              stroke={`url(#${clashGradId})`}
              strokeWidth="5.2"
              strokeOpacity="0.18"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d={`M ${clashGeometry.fromPt.x} ${clashGeometry.fromPt.y} Q ${clashGeometry.ctrlX} ${clashGeometry.ctrlY} ${clashGeometry.toPt.x} ${clashGeometry.toPt.y}`}
              stroke={`url(#${clashGradId})`}
              strokeWidth="2.1"
              strokeDasharray="6 4"
              strokeLinecap="round"
              fill="none"
              className="active-ray-line"
            />
            <circle
              cx={clashGeometry.fromPt.x}
              cy={clashGeometry.fromPt.y}
              r="6"
              fill="#e11d48"
              fillOpacity="0.24"
              className="motion-safe:animate-pulse"
            />
            <circle
              cx={clashGeometry.fromPt.x}
              cy={clashGeometry.fromPt.y}
              r="3.1"
              fill="#e11d48"
              stroke="#ffffff"
              strokeWidth="1"
            />
            <circle
              cx={clashGeometry.toPt.x}
              cy={clashGeometry.toPt.y}
              r="6"
              fill="#1763e8"
              fillOpacity="0.24"
              className="motion-safe:animate-pulse"
            />
            <circle
              cx={clashGeometry.toPt.x}
              cy={clashGeometry.toPt.y}
              r="3.1"
              fill="#1763e8"
              stroke="#ffffff"
              strokeWidth="1"
            />
          </g>
        )}
      </svg>

      {/* Restrained inner amber rim glow when pressure sandbox is active */}
      {isShockMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_24px_rgba(245,158,11,0.28)]"
        />
      )}

      {/* Smooth Rotating Directional Spotlight Beam */}
      <div
        aria-hidden="true"
        className="salon-spotlight pointer-events-none absolute inset-0 rounded-full"
        style={{
          opacity: spotlightAngle !== null ? 0.94 : 0,
          transform: `rotate(${spotlightAngle ?? 0}deg)`,
          background: isHostSpeaking
            ? "conic-gradient(from -26deg at 50% 50%, rgba(23,99,232,0.24) 0deg, rgba(23,99,232,0.06) 44deg, transparent 58deg)"
            : "conic-gradient(from -28deg at 50% 50%, rgba(23,99,232,0.21) 0deg, rgba(200,157,102,0.14) 28deg, rgba(23,99,232,0.03) 54deg, transparent 62deg)",
        }}
      />

      {/* Centered Editorial Plaque, Topic, Live Quote & 4-Seat Speaking Lamps */}
      <div className="relative z-10 flex w-[144px] flex-col items-center">
        {/* Engraved Brass Speaker / Host / Shock Nameplate */}
        <div
          className={`inline-flex max-w-[140px] items-center gap-1 rounded-full border px-2.5 py-0.5 shadow-[0_1px_3px_rgba(105,70,28,0.16)] ${
            isLiveHighlight
              ? "border-blue-300/90 bg-gradient-to-b from-[#ffffff] to-[#eaf2ff] text-[#1354c7]"
              : isShockMode
                ? "border-amber-400/90 bg-gradient-to-b from-[#fffbeb] to-[#fef3c7] text-amber-950"
                : "border-[#c89d66]/85 bg-gradient-to-b from-[#fffdf9] to-[#f4ead9] text-[#8b5e2b]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1 w-1 shrink-0 rounded-full ${
              isLiveHighlight
                ? "bg-[#1763e8]"
                : isShockMode
                  ? "bg-amber-600"
                  : "bg-[#c89d66]"
            }`}
          />
          {!isLiveHighlight && isShockMode && (
            <Flame className="h-3 w-3 shrink-0 text-amber-700" strokeWidth={2} aria-hidden="true" />
          )}
          <span className="truncate text-[11px] font-semibold tracking-[0.04em]">{plaqueLabel}</span>
          <span
            aria-hidden="true"
            className={`h-1 w-1 shrink-0 rounded-full ${
              isLiveHighlight
                ? "bg-[#1763e8]"
                : isShockMode
                  ? "bg-amber-600"
                  : "bg-[#c89d66]"
            }`}
          />
        </div>

        {/* Core Topic Heading */}
        <p
          className={`font-editorial ${
            isShockMode && activeQuote ? "mt-1 line-clamp-1" : "mt-1.5 line-clamp-2"
          } w-full text-[13px] font-bold leading-[1.3] tracking-[-0.01em] text-[#1c1917]`}
        >
          {topicSummary || "正在讨论中"}
        </p>

        {/* Active Shock Scenario Short Pill */}
        {isShockMode && (
          <div
            title={trimmedShockTitle}
            className="mt-1 max-w-full rounded-full border border-amber-400/70 bg-amber-950/90 px-2 py-0.5 text-[11px] font-medium leading-tight text-amber-100 shadow-2xs"
          >
            <span className="line-clamp-1">{trimmedShockTitle}</span>
          </div>
        )}

        {/* Live Quote Whisper (only while actively speaking, letting oak grain breathe at rest) */}
        {isLiveHighlight && activeQuote ? (
          <div className="mt-1.5 w-full rounded-xl border border-[#dfd2be]/85 bg-[#fffdf9]/92 px-2.5 py-1 shadow-[0_2px_6px_-2px_rgba(84,53,21,0.14)] backdrop-blur-[2px]">
            <p className="line-clamp-2 text-[11px] leading-[1.38] text-[#3d3833]">
              “{activeQuote}”
            </p>
          </div>
        ) : !isShockMode ? (
          <p className="mt-1.5 text-[11px] font-medium leading-[1.35] text-[#6c655d]">
            基于知乎真实原帖
          </p>
        ) : null}

        {/* Bottom Miniature 4-Dot Roundtable Speaking Lamp Bar */}
        <div
          role="status"
          aria-label={`圆桌发言进度：已发言 ${clampedSpoken} / ${safeTotal} 席`}
          title={`已发言 ${clampedSpoken}/${safeTotal} 席`}
          className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#c89d66]/65 bg-[#faf7f2]/95 px-2.5 py-1 shadow-2xs"
        >
          {Array.from({ length: safeTotal }).map((_, idx) => {
            const lit = idx < clampedSpoken;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className={`h-2 w-2 rounded-full transition-colors duration-200 motion-reduce:transition-none ${
                  lit
                    ? "bg-emerald-500 ring-2 ring-emerald-200/85 shadow-[0_0_5px_rgba(16,185,129,0.55)]"
                    : "bg-[#d6c7b0]/90 ring-1 ring-[#b89b72]/45"
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
