"use client";

import type { Locale } from "@/lib/i18n/messages";

export type KanshanMood = "wave" | "laptop" | "idle" | "sway" | "dribble";

const MOOD_META: Record<KanshanMood, { src: string; badgeZh: string; badgeEn: string }> = {
  wave: {
    src: "/assets/kanshan/wave.gif",
    badgeZh: "刘看山 · 欢迎入座",
    badgeEn: "Liu Kanshan · Welcome",
  },
  laptop: {
    src: "/assets/kanshan/laptop.gif",
    badgeZh: "刘看山 · 正在翻知乎找过来人",
    badgeEn: "Liu Kanshan · Searching Zhihu",
  },
  idle: {
    src: "/assets/kanshan/idle.gif",
    badgeZh: "刘看山 · 认真倾听中",
    badgeEn: "Liu Kanshan · Listening",
  },
  sway: {
    src: "/assets/kanshan/sway.gif",
    badgeZh: "刘看山 · 圆桌主持中",
    badgeEn: "Liu Kanshan · Hosting",
  },
  dribble: {
    src: "/assets/kanshan/dribble.gif",
    badgeZh: "刘看山 · 整理决策卡",
    badgeEn: "Liu Kanshan · Decision Card",
  },
};

export function KanshanHost({
  mood,
  message,
  locale = "zh",
  compact = false,
}: {
  mood: KanshanMood;
  message: string;
  locale?: Locale;
  compact?: boolean;
}) {
  const meta = MOOD_META[mood];
  const badge = locale === "en" ? meta.badgeEn : meta.badgeZh;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start gap-3.5 rounded-2xl border border-[#d6be9c]/65 bg-[#fffdf9] shadow-xs sm:items-center sm:gap-4 ${
        compact ? "px-4 py-3" : "px-5 py-4"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={meta.src}
        alt={badge}
        width={compact ? 52 : 68}
        height={compact ? 52 : 68}
        className="shrink-0 rounded-xl bg-[#fbf8f2] object-contain p-1 shadow-2xs"
      />
      <div className="min-w-0 flex-1 text-left">
        <span className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
          {badge}
        </span>
        <p className="mt-1.5 text-sm leading-relaxed text-stone-700">{message}</p>
      </div>
    </div>
  );
}
