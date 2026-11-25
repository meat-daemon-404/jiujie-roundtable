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
      className={`flex items-center gap-4 rounded-2xl border border-stone-200/90 bg-[#fbf8f2] shadow-xs ${
        compact ? "px-4 py-3" : "px-5 py-4"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={meta.src}
        alt={meta.badge}
        width={compact ? 56 : 72}
        height={compact ? 56 : 72}
        className="shrink-0 rounded-xl bg-white/90 object-contain p-1 shadow-2xs"
      />
      <div className="min-w-0 flex-1 text-left">
        <span className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
          {meta.badge}
        </span>
        <p className="mt-1.5 text-sm leading-relaxed text-stone-700">{message}</p>
      </div>
    </div>
  );
}
