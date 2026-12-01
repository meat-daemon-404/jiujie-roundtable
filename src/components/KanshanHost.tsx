"use client";

export type KanshanMood = "wave" | "laptop" | "idle" | "sway" | "dribble";

const MOOD_META: Record<KanshanMood, { src: string; badge: string }> = {
  wave: {
    src: "/assets/kanshan/wave.gif",
    badge: "刘看山 · 欢迎入座",
  },
  laptop: {
    src: "/assets/kanshan/laptop.gif",
    badge: "刘看山 · 正在翻知乎找过来人",
  },
  idle: {
    src: "/assets/kanshan/idle.gif",
    badge: "刘看山 · 认真倾听中",
  },
  sway: {
    src: "/assets/kanshan/sway.gif",
    badge: "刘看山 · 圆桌主持中",
  },
  dribble: {
    src: "/assets/kanshan/dribble.gif",
    badge: "刘看山 · 整理决策卡",
  },
};

export function KanshanHost({
  mood,
  message,
  compact = false,
  topicKind,
  live = false,
}: {
  mood: KanshanMood;
  message: string;
  compact?: boolean;
  topicKind?: "personal_choice" | "public_debate";
  live?: boolean;
}) {
  const meta = MOOD_META[mood];
  const isDebate = topicKind === "public_debate";
  const badge =
    isDebate && mood === "laptop"
      ? "刘看山 · 正在翻知乎找一线答主"
      : isDebate && mood === "dribble"
        ? "刘看山 · 整理观点复盘卡"
        : meta.badge;

  return (
    <div
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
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
