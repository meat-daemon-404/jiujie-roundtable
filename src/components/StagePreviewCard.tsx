"use client";

import { useId, useState } from "react";
import { Armchair, Mic, Swords } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { KanshanMood } from "./KanshanHost";
import { SeatAvatar } from "./SeatAvatar";

export const KANSHAN_MOOD_GIF: Record<KanshanMood, string> = {
  wave: "/assets/kanshan/wave.gif",
  laptop: "/assets/kanshan/laptop.gif",
  idle: "/assets/kanshan/idle.gif",
  sway: "/assets/kanshan/sway.gif",
  dribble: "/assets/kanshan/dribble.gif",
};

interface PreviewChair {
  title: string;
  tag: string;
  stanceColor: string;
  sampleQuote: string;
  votes: string;
  rayX: number;
  rayY: number;
}

const PREVIEW_CHAIRS: PreviewChair[] = [
  {
    title: "正向亲历席",
    tag: "走过且觉得值",
    stanceColor: "text-emerald-700",
    sampleQuote: "「当年先拿大厂校招练手，两年后现金流和议价权都稳了很多。」",
    votes: "1,280赞",
    rayX: 112,
    rayY: 54,
  },
  {
    title: "踩坑复盘席",
    tag: "提醒隐性代价",
    stanceColor: "text-rose-700",
    sampleQuote: "「二战落榜那年最扛不住的不是学习，是应届身份和存款同时见底。」",
    votes: "2,140赞",
    rayX: 368,
    rayY: 54,
  },
  {
    title: "另一条路席",
    tag: "相反路径样本",
    stanceColor: "text-blue-700",
    sampleQuote: "「双非逆袭读研后，学历门槛确实过了，但得提前接受晚两年攒钱。」",
    votes: "860赞",
    rayX: 112,
    rayY: 166,
  },
  {
    title: "折中策略席",
    tag: "先试错再决定",
    stanceColor: "text-amber-800",
    sampleQuote: "「别一上来就梭哈，先用三个月最小试错验证，再决定要不要辞职。」",
    votes: "640赞",
    rayX: 368,
    rayY: 166,
  },
];

export function StagePreviewCard({ kanshanMood }: { kanshanMood: KanshanMood }) {
  const t = MESSAGES;
  const uid = useId();
  const [activeIdx, setActiveIdx] = useState(0);
  const activeChair = PREVIEW_CHAIRS[activeIdx] ?? PREVIEW_CHAIRS[0];
  const clashGradId = `${uid}-preview-clash`;

  return (
    <div className="preview-arena-wrap salon-desk-card relative overflow-hidden rounded-[28px] border border-[#d4b88f]/90 bg-[#fffdf9] p-4 sm:p-5">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent"
      />
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1763e8]" />
          <span className="text-[11px] font-semibold tracking-[0.06em] text-[#6c655d]">
            {t.previewTitle}
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#8b5e2b]">
          {t.previewBadge}
        </span>
      </div>

      {/* Wide interactive circular oak preview (>= 350px container: all desktop viewports) */}
      <div className="preview-spatial">
        <div className="mb-1.5 flex justify-center">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6c655d]">
            <Swords className="h-3 w-3 shrink-0 text-rose-700" strokeWidth={2} aria-hidden="true" />
            <span>跨席观点交锋 · 悬停或点击切换席位</span>
          </p>
        </div>
        <div className="relative grid grid-cols-[minmax(0,1fr)_108px_minmax(0,1fr)] items-center gap-2 py-1">
          {/* Ambient radial sight-lines & rose-to-cobalt clash arc */}
          <svg
            aria-hidden="true"
            viewBox="0 0 480 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <linearGradient id={clashGradId} x1="112" y1="54" x2="368" y2="54" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#1763e8" />
                <stop offset="100%" stopColor="#e11d48" />
              </linearGradient>
            </defs>
            {PREVIEW_CHAIRS.map((chair, idx) => {
              const isSelected = idx === activeIdx;
              return (
                <line
                  key={chair.title}
                  x1={chair.rayX}
                  y1={chair.rayY}
                  x2={240}
                  y2={110}
                  stroke={isSelected ? "#1763e8" : "#c89d66"}
                  strokeWidth={isSelected ? 2.4 : 1.2}
                  strokeDasharray={isSelected ? undefined : "4 4"}
                  opacity={isSelected ? 0.88 : 0.45}
                />
              );
            })}
            <path
              d="M 116 50 Q 240 10 364 50"
              fill="none"
              stroke={`url(#${clashGradId})`}
              strokeWidth="2.2"
              strokeDasharray="5 4"
              strokeLinecap="round"
              opacity="0.78"
            />
          </svg>

          <div className="relative z-10 space-y-2.5">
            {[0, 2].map((i) => {
              const chair = PREVIEW_CHAIRS[i];
              const isSelected = i === activeIdx;
              return (
                <button
                  key={chair.title}
                  type="button"
                  aria-pressed={isSelected}
                  onMouseEnter={() => setActiveIdx(i)}
                  onFocus={() => setActiveIdx(i)}
                  onClick={() => setActiveIdx(i)}
                  className={`tactile-btn flex w-full cursor-pointer items-center gap-1.5 rounded-2xl border px-2 py-2 text-left transition-[border-color,background-color,box-shadow] ${
                    isSelected
                      ? "border-[#1763e8]/75 bg-white shadow-sm ring-2 ring-[#1763e8]/15"
                      : "salon-card-subtle border-[#dfd2be] bg-[#fffdf9] hover:border-[#c89d66] hover:bg-white"
                  }`}
                >
                  <SeatAvatar index={i} size={22} />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold text-[#1c1917]">{chair.title}</p>
                    <p className={`truncate text-[11px] font-medium ${chair.stanceColor}`}>
                      {chair.tag}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="salon-tabletop relative z-10 mx-auto flex h-[108px] w-[108px] flex-col items-center justify-center rounded-full border-4 border-[#d1b285] p-1.5 text-center shadow-[0_14px_28px_-14px_rgba(92,58,20,0.45)]">
            <div className="pointer-events-none absolute inset-1 rounded-full border border-white/55" />
            <div className="pointer-events-none absolute inset-2.5 rounded-full border border-dashed border-[#a47c48]/45" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={KANSHAN_MOOD_GIF[kanshanMood]}
              alt="刘看山主持"
              width={42}
              height={42}
              className="relative z-10 h-10 w-10 rounded-full bg-white/90 object-contain p-0.5 shadow-2xs"
            />
            <span className="relative z-10 mt-0.5 text-[11px] font-bold text-[#1c1917]">
              刘看山 · 主持
            </span>
          </div>

          <div className="relative z-10 space-y-2.5">
            {[1, 3].map((i) => {
              const chair = PREVIEW_CHAIRS[i];
              const isSelected = i === activeIdx;
              return (
                <button
                  key={chair.title}
                  type="button"
                  aria-pressed={isSelected}
                  onMouseEnter={() => setActiveIdx(i)}
                  onFocus={() => setActiveIdx(i)}
                  onClick={() => setActiveIdx(i)}
                  className={`tactile-btn flex w-full cursor-pointer items-center gap-1.5 rounded-2xl border px-2 py-2 text-left transition-[border-color,background-color,box-shadow] ${
                    isSelected
                      ? "border-[#1763e8]/75 bg-white shadow-sm ring-2 ring-[#1763e8]/15"
                      : "salon-card-subtle border-[#dfd2be] bg-[#fffdf9] hover:border-[#c89d66] hover:bg-white"
                  }`}
                >
                  <SeatAvatar index={i} size={22} />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold text-[#1c1917]">{chair.title}</p>
                    <p className={`truncate text-[11px] font-medium ${chair.stanceColor}`}>
                      {chair.tag}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact mobile preview (< 350px container) */}
      <div className="preview-compact space-y-2.5">
        <div className="salon-tabletop mx-auto flex items-center gap-3 rounded-2xl border-2 border-[#d1b285] px-3.5 py-2.5 shadow-2xs">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={KANSHAN_MOOD_GIF[kanshanMood]}
            alt="刘看山主持"
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-full bg-white/90 object-contain p-0.5"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#1c1917]">刘看山 · 圆桌主持</p>
            <p className="text-[11px] text-[#6c655d]">点击下方任意席位预览原帖发言</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {PREVIEW_CHAIRS.map((chair, i) => {
            const isSelected = i === activeIdx;
            return (
              <button
                key={chair.title}
                type="button"
                aria-pressed={isSelected}
                onFocus={() => setActiveIdx(i)}
                onClick={() => setActiveIdx(i)}
                className={`tactile-btn flex items-center gap-2 rounded-2xl border px-2.5 py-2 text-left transition-[border-color,background-color,box-shadow] ${
                  isSelected
                    ? "border-[#1763e8]/75 bg-white shadow-2xs ring-1 ring-[#1763e8]/20"
                    : "border-[#dfd2be] bg-[#fffdf9]"
                }`}
              >
                <SeatAvatar index={i} size={24} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#1c1917]">{chair.title}</p>
                  <p className={`truncate text-[11px] font-medium ${chair.stanceColor}`}>
                    {chair.tag}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live interactive sample quote preview strip */}
      <div
        aria-live="polite"
        className="mt-3.5 rounded-2xl border border-[#ebe1d0] bg-[#faf7f2] px-3.5 py-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1c1917]">
            <Mic className="h-3 w-3 shrink-0 text-[#8b5e2b]" strokeWidth={1.9} aria-hidden="true" />
            <span>{activeChair.title} · 示例发言</span>
          </span>
          <span className="rounded-md border border-[#c6d8f8] bg-[#eaf2ff] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#1763e8]">
            来源 · {activeChair.votes}
          </span>
        </div>
        <div className="mt-1.5 flex items-start gap-1.5">
          <span
            aria-hidden="true"
            className="font-editorial select-none text-lg leading-none text-[#c89d66]"
          >
            “
          </span>
          <p className="line-clamp-2 text-xs leading-[1.6] text-[#3d3833]">
            {activeChair.sampleQuote}
          </p>
        </div>
      </div>

      <div className="mt-3 flex justify-center">
        <p className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-[#6c655d]">
          <Armchair className="h-3.5 w-3.5 shrink-0 text-[#8b5e2b]" strokeWidth={1.85} aria-hidden="true" />
          <span>{t.yourSeatBadge}</span>
        </p>
      </div>
    </div>
  );
}
