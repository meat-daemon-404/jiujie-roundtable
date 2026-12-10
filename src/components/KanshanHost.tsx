"use client";

export type KanshanMood = "wave" | "laptop" | "idle" | "sway" | "dribble";

export const KANSHAN_MOOD_GIF: Record<KanshanMood, string> = {
  wave: "/assets/kanshan/wave.webp",
  laptop: "/assets/kanshan/laptop.webp",
  idle: "/assets/kanshan/idle.webp",
  sway: "/assets/kanshan/sway.webp",
  dribble: "/assets/kanshan/dribble.webp",
};

const MOOD_META: Record<KanshanMood, { src: string; badge: string }> = {
  wave: {
    src: KANSHAN_MOOD_GIF.wave,
    badge: "刘看山 · 欢迎入座",
  },
  laptop: {
    src: KANSHAN_MOOD_GIF.laptop,
    badge: "刘看山 · 正在翻知乎找过来人",
  },
  idle: {
    src: KANSHAN_MOOD_GIF.idle,
    badge: "刘看山 · 认真倾听中",
  },
  sway: {
    src: KANSHAN_MOOD_GIF.sway,
    badge: "刘看山 · 圆桌主持中",
  },
  dribble: {
    src: KANSHAN_MOOD_GIF.dribble,
    badge: "刘看山 · 整理决策卡",
  },
};

export function KanshanHost({
  mood,
  message,
  compact = false,
  borderless = false,
  topicKind,
  live = false,
}: {
  mood: KanshanMood;
  message: string;
  compact?: boolean;
  borderless?: boolean;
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

  if (borderless) {
    return (
      <div
        role={live ? "status" : undefined}
        aria-live={live ? "polite" : undefined}
        className="flex items-start gap-3 py-0.5 sm:items-center"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={meta.src}
          alt=""
          width={40}
          height={40}
          className="h-10 w-10 shrink-0 rounded-full border border-[#dfd2be] bg-[#fffdf9] object-contain p-0.5 shadow-2xs"
        />
        <p className="min-w-0 flex-1 text-[13px] leading-[1.6] text-[#575049]">
          <span className="mr-1.5 font-semibold text-[#1c1917]">刘看山：</span>
          {message}
        </p>
      </div>
    );
  }

  return (
    <div
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
      className={`flex items-start gap-3 rounded-2xl border border-[#e4d6c0] bg-[#faf7f2]/95 sm:items-center sm:gap-3.5 ${
        compact ? "px-3.5 py-2.5" : "px-4 py-3.5"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={meta.src}
        alt=""
        width={compact ? 48 : 60}
        height={compact ? 48 : 60}
        className="shrink-0 rounded-xl border border-[#ebe1d0] bg-[#fffdf9] object-contain p-1"
      />
      <div className="min-w-0 flex-1 text-left">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.02em] text-[#8b5e2b]">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1763e8]" />
          <span>{badge}</span>
        </p>
        <p className="mt-1 text-[13px] leading-[1.6] text-[#3d3833] sm:text-sm">{message}</p>
      </div>
    </div>
  );
}
