"use client";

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

const PREVIEW_CHAIRS = [
  { title: "正向亲历席", tag: "走过且觉得值" },
  { title: "踩坑复盘席", tag: "提醒隐性代价" },
  { title: "另一条路席", tag: "相反路径样本" },
  { title: "折中策略席", tag: "先试错再决定" },
];

export function StagePreviewCard({ kanshanMood }: { kanshanMood: KanshanMood }) {
  const t = MESSAGES;
  return (
    <div className="preview-arena-wrap rounded-[28px] border border-stone-200/90 bg-[#fbf8f2] p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-stone-500">
          {t.previewTitle}
        </span>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
          {t.previewBadge}
        </span>
      </div>

      {/* Wide preview (>= 340px container) */}
      <div className="preview-spatial">
        <div className="grid grid-cols-[minmax(0,1fr)_132px_minmax(0,1fr)] items-center gap-2.5">
          <div className="space-y-2.5">
            {[0, 2].map((i) => (
              <div
                key={PREVIEW_CHAIRS[i].title}
                className="flex items-center gap-2 rounded-2xl border border-stone-200/90 bg-white px-2.5 py-2 shadow-2xs"
              >
                <SeatAvatar index={i} size={26} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-stone-800">
                    {PREVIEW_CHAIRS[i].title}
                  </p>
                  <p className="truncate text-[11px] text-stone-500">
                    {PREVIEW_CHAIRS[i].tag}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="salon-tabletop relative mx-auto flex h-[132px] w-[132px] flex-col items-center justify-center rounded-full border-4 border-[#d6be9c] p-2 text-center">
            <div className="pointer-events-none absolute inset-2 rounded-full border border-dashed border-[#b69262]/45" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={KANSHAN_MOOD_GIF[kanshanMood]}
              alt="刘看山主持"
              width={50}
              height={50}
              className="relative z-10 h-12 w-12 rounded-full bg-white/85 object-contain p-0.5 shadow-2xs"
            />
            <span className="relative z-10 mt-1 text-[11px] font-bold text-stone-800">
              刘看山 · 主持
            </span>
          </div>

          <div className="space-y-2.5">
            {[1, 3].map((i) => (
              <div
                key={PREVIEW_CHAIRS[i].title}
                className="flex items-center gap-2 rounded-2xl border border-stone-200/90 bg-white px-2.5 py-2 shadow-2xs"
              >
                <SeatAvatar index={i} size={26} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-stone-800">
                    {PREVIEW_CHAIRS[i].title}
                  </p>
                  <p className="truncate text-[11px] text-stone-500">
                    {PREVIEW_CHAIRS[i].tag}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Compact mobile preview (< 340px container) */}
      <div className="preview-compact space-y-3">
        <div className="salon-tabletop mx-auto flex items-center gap-3 rounded-2xl border-2 border-[#d6be9c] px-4 py-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={KANSHAN_MOOD_GIF[kanshanMood]}
            alt="刘看山主持"
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-full bg-white/85 object-contain p-0.5"
          />
          <div>
            <p className="text-xs font-bold text-stone-900">刘看山 · 圆桌主持</p>
            <p className="text-[11px] text-stone-600">抛出纠结，4 位知乎过来人即刻入座</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {PREVIEW_CHAIRS.map((chair, i) => (
            <div
              key={chair.title}
              className="flex items-center gap-2 rounded-2xl border border-stone-200/90 bg-white px-2.5 py-2"
            >
              <SeatAvatar index={i} size={24} />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-stone-800">{chair.title}</p>
                <p className="truncate text-[11px] text-stone-500">{chair.tag}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex justify-center">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-[11px] font-semibold text-blue-800">
          {t.yourSeatBadge}
        </span>
      </div>
    </div>
  );
}
