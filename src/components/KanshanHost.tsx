"use client";

export type KanshanMood = "wave" | "laptop" | "idle" | "sway" | "dribble";

const MOOD_META: Record<KanshanMood, { src: string; badge: string }> = {
  wave: { src: "/assets/kanshan/wave.gif", badge: "刘看山 · 欢迎入座" },
  laptop: { src: "/assets/kanshan/laptop.gif", badge: "刘看山 · 正在翻知乎找过来人" },
  idle: { src: "/assets/kanshan/idle.gif", badge: "刘看山 · 认真倾听中" },
  sway: { src: "/assets/kanshan/sway.gif", badge: "刘看山 · 圆桌主持中" },
  dribble: { src: "/assets/kanshan/dribble.gif", badge: "刘看山 · 整理决策卡" },
};

export function KanshanHost({
  mood,
  message,
  compact = false,
}: {
  mood: KanshanMood;
  message: string;
  compact?: boolean;
}) {
  const meta = MOOD_META[mood];

  return (
    <div
      className={`flex items-center gap-4 rounded-2xl border border-sky-100 bg-white/90 shadow-sm backdrop-blur ${
        compact ? "px-4 py-3" : "px-5 py-4"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={meta.src}
        alt={meta.badge}
        width={compact ? 56 : 76}
        height={compact ? 56 : 76}
        className="shrink-0 rounded-xl bg-sky-50/70 object-contain"
      />
      <div className="min-w-0 flex-1 text-left">
        <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
          {meta.badge}
        </span>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{message}</p>
      </div>
    </div>
  );
}
