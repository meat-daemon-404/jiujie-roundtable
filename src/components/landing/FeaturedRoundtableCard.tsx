"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Flame, Headphones, Square } from "lucide-react";
import { getFeaturedPresetPreview, preloadPresets } from "@/lib/roundtable/presets-meta";
import type { ExperienceRecord } from "@/lib/roundtable/types";
import type { OpenStarterOptions } from "../LandingView";
import { SeatAvatar } from "../SeatAvatar";

export interface FeaturedRoundtableTopic {
  id: string;
  tabLabel: string;
  questionTitle: string;
  shock: {
    id: string;
    shortTitle: string;
    title: string;
    prompt: string;
  };
}

export const FEATURED_TOPICS: readonly FeaturedRoundtableTopic[] = [
  {
    id: "ky-vs-work",
    tabLabel: "考研/考公",
    questionTitle: "考研、工作还是考公，怎么选不后悔？",
    shock: {
      id: "hero-shock-ky",
      shortTitle: "二战落榜无应届",
      title: "二战落榜且应届身份过期",
      prompt:
        "假设极端现实情况发生：二战最终差几分落榜，同时失去应届生身份，社招简历频频被卡。请各位结合自己的真实亲历，直接摊牌你的底牌、退路和最致命的硬伤。",
    },
  },
  {
    id: "bigtech-vs-soe",
    tabLabel: "大厂/国企",
    questionTitle: "互联网大厂高薪岗 vs 国企稳定岗，过来人怎么选？",
    shock: {
      id: "hero-shock-soe",
      shortTitle: "入职半年部门裁撤",
      title: "入职半年部门裁撤缩编",
      prompt:
        "假设极端现实情况发生：刚做完选择入职半年，所在大厂业务线裁撤或国企大幅降薪缩编。请各位结合自己的真实亲历，直接摊牌你的退路和承受底线。",
    },
  },
  {
    id: "sz-vs-hometown",
    tabLabel: "深圳/二线",
    questionTitle: "留在深圳拼前途，还是回二线省会安稳生活？",
    shock: {
      id: "hero-shock-sz",
      shortTitle: "二线薪资腰斩",
      title: "二线薪资腰斩且岗位锐减",
      prompt:
        "假设极端现实情况发生：离开一线回二线后薪资腰斩、同级岗位锐减，而留在深圳又面临裁员与高房租双重压力。请各位结合自己的真实亲历，直接摊牌怎么兜底。",
    },
  },
] as const;

export const FEATURED_TOPIC_ID_SET = new Set<string>(FEATURED_TOPICS.map((t) => t.id));

const SEAT_DIAL_ANGLES = [-45, 45, -135, 135] as const;

const KANSHAN_3D_POSES: ReadonlyArray<{ src: string; label: string }> = [
  { src: "/assets/kanshan/wave.webp", label: "刘看山主持 · 欢迎入座" },
  { src: "/assets/kanshan/sway.webp", label: "刘看山主持 · 4 席对谈" },
  { src: "/assets/kanshan/laptop.webp", label: "刘看山主持 · 核对原帖" },
  { src: "/assets/kanshan/idle.webp", label: "刘看山主持 · 倾听真话" },
  { src: "/assets/kanshan/dribble.webp", label: "刘看山主持 · 黑天鹅热身" },
];

const SENTIMENT_META: Record<
  ExperienceRecord["outcomeSentiment"],
  { label: string; badgeClass: string }
> = {
  positive: { label: "正向亲历", badgeClass: "bg-[#E6F7F0] text-[#00875A]" },
  regret: { label: "避坑复盘", badgeClass: "bg-[#FFF1F0] text-[#CF1322]" },
  mixed: { label: "折中权衡", badgeClass: "bg-[#F6F7F9] text-[#646A73]" },
};

const SEAT_PREVIEW_VOICE_PROFILE = [
  { rate: 1.06, pitch: 0.96 },
  { rate: 1.0, pitch: 1.08 },
  { rate: 1.04, pitch: 0.9 },
  { rate: 0.97, pitch: 1.12 },
] as const;

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

export interface FeaturedRoundtableCardProps {
  isBusy: boolean;
  isAutoPlaying: boolean;
  hasUserInput: boolean;
  onStopAutoPlay: () => void;
  onOpenStarter: (starterId: string, directConvene: boolean, opts?: OpenStarterOptions) => void;
}

interface ShockSeatReaction {
  badge: string;
  tone: "hold" | "warn" | "pivot";
  takeaway: string;
}

const SHOCK_PREVIEW_REACTIONS: Readonly<Record<string, ReadonlyArray<ShockSeatReaction>>> = {
  "ky-vs-work": [
    {
      badge: "社招有退路",
      tone: "hold",
      takeaway: "没考上研不等于人生出局，靠项目和社招跳槽照样能拿到超应届 SSP 的大厂总包，别被单一身份绑死。",
    },
    {
      badge: "先留备选路",
      tone: "pivot",
      takeaway: "再战前必须先想好最坏兜底——像原帖里说的“考不上也能上班或调剂”，绝不把所有筹码压进无退路的死磕。",
    },
    {
      badge: "早入场占先",
      tone: "hold",
      takeaway: "直接工作的好处就在这：不等学历兑现，大四秋招先把第一份开发履历握在手里，彻底避开应届过期风险。",
    },
    {
      badge: "警惕空窗期",
      tone: "warn",
      takeaway: "脱产连考几年没上岸最伤的正是消耗掉全部应届窗口，家人建议再好，试错成本也必须由你自己兜底。",
    },
  ],
  "bigtech-vs-soe": [
    {
      badge: "温室难转身",
      tone: "warn",
      takeaway: "国企缩编或停滞时最怕的是——在没落地的专项里耗完激情后，想再跳回市场化岗位已经接不上轨。",
    },
    {
      badge: "盯紧行业周期",
      tone: "pivot",
      takeaway: "通缩与裁撤周期里，大厂不再无条件兜底，拿高薪的同时必须把可迁移的技术壁垒和现金储备先攥紧。",
    },
    {
      badge: "稳住基本盘",
      tone: "hold",
      takeaway: "体制内的“糖”在波动期确实能托住生活底盘，但前提是你能沉住气闷头学、不跟市场化高薪横向攀比。",
    },
    {
      badge: "离职退路窄",
      tone: "warn",
      takeaway: "很多人离开垄断国企后悔又想回头，恰恰说明切赛道前要先核对自己的抗压底线，别冲动裸跳。",
    },
  ],
  "sz-vs-hometown": [
    {
      badge: "提前锁退路",
      tone: "hold",
      takeaway: "在一线攒足原始积累后再换城市落户，心里才踏实；离开深圳能不能不后悔，取决于带走了多少底气。",
    },
    {
      badge: "慎防回流折损",
      tone: "warn",
      takeaway: "在深圳拼 6 年回省会干 3 年又返深，最痛的正是二线岗位锐减和落差——回去前务必先拿到真实对口 Offer。",
    },
    {
      badge: "降维求安稳",
      tone: "pivot",
      takeaway: "从一线跨境电商回到老家小县城，核心是接受收入结构重排，用更低生活成本换回确定性和生活掌控感。",
    },
    {
      badge: "算清扎根成本",
      tone: "pivot",
      takeaway: "铁心留深买房是为了住和孩子上学，若遭遇裁员波动，月供安全垫必须提前留足，绝不能赌单边上涨。",
    },
  ],
};

const SHOCK_TONE_CLASS: Record<ShockSeatReaction["tone"], string> = {
  hold: "text-[#00875A]",
  warn: "text-[#CF1322]",
  pivot: "text-[#D94E00]",
};

export function FeaturedRoundtableCard({
  isBusy,
  isAutoPlaying,
  hasUserInput,
  onStopAutoPlay,
  onOpenStarter,
}: FeaturedRoundtableCardProps) {
  const [activeTopicIdx, setActiveTopicIdx] = useState(0);
  const [activeSeatIdx, setActiveSeatIdx] = useState(0);
  const [isFeaturedHovered, setIsFeaturedHovered] = useState(false);
  const [manualKanshanPose, setManualKanshanPose] = useState<number | null>(null);
  const [isShockHovered, setIsShockHovered] = useState(false);
  const [isShockPreview, setIsShockPreview] = useState(false);
  const [speakingPreviewKey, setSpeakingPreviewKey] = useState<string | null>(null);
  const [isPageHidden, setIsPageHidden] = useState(false);
  const stopPreviewCancelRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      setIsPageHidden(typeof document !== "undefined" && document.hidden);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      stopPreviewCancelRef.current?.();
      stopPreviewCancelRef.current = null;
    };
  }, []);

  const stopPreviewSpeech = () => {
    stopPreviewCancelRef.current?.();
    stopPreviewCancelRef.current = null;
    setSpeakingPreviewKey(null);
  };

  const activeTopic = FEATURED_TOPICS[activeTopicIdx] ?? FEATURED_TOPICS[0];
  const activePreview = getFeaturedPresetPreview(activeTopic.id);
  const featuredSeats = activePreview ? activePreview.seats : [];
  const seatCount = featuredSeats.length;
  const safeSeatIdx = activeSeatIdx < seatCount ? activeSeatIdx : 0;
  const activeSeat = featuredSeats[safeSeatIdx];

  const isAmbientActive =
    isAutoPlaying && !prefersReducedMotion && !isPageHidden && !hasUserInput;

  useEffect(() => {
    if (!isAmbientActive || isFeaturedHovered || isBusy || seatCount <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveSeatIdx((prev) => (prev + 1) % seatCount);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [isAmbientActive, isFeaturedHovered, isBusy, seatCount]);

  if (!activeSeat) return null;

  const activeSentiment = SENTIMENT_META[activeSeat.outcomeSentiment] ?? SENTIMENT_META.mixed;
  const activeExcerpt = (activeSeat.quote || "").trim();
  const activeVotes = activeSeat.voteUpCount ?? 0;
  const activeSourceTitle = activeSeat.sourceTitle ?? activePreview?.title ?? "";
  const activePreviewKey = `${activeTopic.id}_${activeSeat.seatId}`;
  const isSpeakingThisPreview = speakingPreviewKey === activePreviewKey;
  const shockReactions = SHOCK_PREVIEW_REACTIONS[activeTopic.id] ?? [];
  const activeShockReaction = shockReactions[safeSeatIdx];
  const sampleStats = featuredSeats.reduce(
    (acc, s) => {
      acc.totalVotes += s.voteUpCount ?? 0;
      acc[s.outcomeSentiment] += 1;
      return acc;
    },
    { totalVotes: 0, positive: 0, mixed: 0, regret: 0 }
  );
  const sentimentBreakdownParts = [
    sampleStats.positive > 0 ? `${sampleStats.positive} 正向` : null,
    sampleStats.mixed > 0 ? `${sampleStats.mixed} 权衡` : null,
    sampleStats.regret > 0 ? `${sampleStats.regret} 避坑` : null,
  ].filter(Boolean);

  const handleTogglePreviewSpeech = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    if (isSpeakingThisPreview) {
      stopPreviewSpeech();
      return;
    }
    onStopAutoPlay();
    stopPreviewCancelRef.current?.();
    const profile = SEAT_PREVIEW_VOICE_PROFILE[safeSeatIdx % SEAT_PREVIEW_VOICE_PROFILE.length];
    const targetKey = activePreviewKey;
    const textToSpeak = `${activeSeat.label}说：${activeExcerpt.slice(0, 120)}`;
    setSpeakingPreviewKey(targetKey);
    // Lazy-load 796L voice module strictly on user click (0 bytes on initial `/` load)
    void import("@/lib/roundtable/useRoundtableVoice")
      .then(({ speakPreviewUtterance }) => {
        if (!mountedRef.current) return;
        stopPreviewCancelRef.current = speakPreviewUtterance({
          text: textToSpeak,
          rate: profile.rate,
          pitch: profile.pitch,
          onEnd: () => {
            if (mountedRef.current) {
              setSpeakingPreviewKey((cur) => (cur === targetKey ? null : cur));
            }
          },
        });
      })
      .catch(() => {
        if (mountedRef.current) {
          setSpeakingPreviewKey((cur) => (cur === targetKey ? null : cur));
        }
      });
  };

  const activeKanshanPoseIdx =
    isShockPreview || isShockHovered
      ? 4
      : isSpeakingThisPreview
        ? 1
        : manualKanshanPose !== null
          ? manualKanshanPose
          : safeSeatIdx % 4;
  const activeKanshanPose = KANSHAN_3D_POSES[activeKanshanPoseIdx] ?? KANSHAN_3D_POSES[0];
  const kanshanBadgeText = isShockPreview
    ? "黑天鹅压测 · 4 席亮底牌"
    : activeKanshanPose.label;

  const warmPresetsOnIntent = () => {
    void preloadPresets().catch(() => {});
  };

  const handleSelectFeaturedTopic = (idx: number) => {
    stopPreviewSpeech();
    onStopAutoPlay();
    setIsShockPreview(false);
    setActiveTopicIdx(idx);
    setActiveSeatIdx(0);
  };

  const renderSeatButtons = (indices: readonly number[]) =>
    indices.map((idx) => {
      const seat = featuredSeats[idx];
      if (!seat) return null;
      const isActive = idx === safeSeatIdx;
      const votes = seat.voteUpCount ?? 0;
      const seatShock = isShockPreview ? shockReactions[idx] : undefined;
      return (
        <button
          key={seat.seatId}
          type="button"
          aria-pressed={isActive}
          onClick={() => {
            stopPreviewSpeech();
            onStopAutoPlay();
            setManualKanshanPose(null);
            setActiveSeatIdx(idx);
          }}
          className={`tactile-btn flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-left transition-[border-color,background-color,box-shadow] ${
            isActive
              ? isShockPreview
                ? "border-[#FF6A00] bg-[#FFF8F2] shadow-[0_0_0_2px_rgba(255,106,0,0.16)]"
                : "border-[#0066FF] bg-[#F2F7FF] shadow-[0_0_0_2px_rgba(0,102,255,0.14)]"
              : isShockPreview
                ? "border-[#FFE1CC] bg-[#FFFDFB] hover:border-[#FF6A00]/60"
                : "border-[#EBEBEB] bg-white hover:border-[#0066FF]/45 hover:bg-[#FAFBFD]"
          }`}
        >
          <SeatAvatar index={idx} name={seat.label} size={22} speaking={isActive} />
          <div className="min-w-0 flex-1">
            <p
              className={`truncate text-[11.5px] leading-tight ${
                isActive
                  ? isShockPreview
                    ? "font-semibold text-[#D94E00]"
                    : "font-semibold text-[#0066FF]"
                  : "font-medium text-[#191B1F]"
              }`}
            >
              {seat.label}
            </p>
            <p
              className={`mt-0.5 truncate text-[10px] tabular-nums ${
                seatShock ? `font-semibold ${SHOCK_TONE_CLASS[seatShock.tone]}` : "text-[#8590A6]"
              }`}
            >
              {seatShock ? `⚡ ${seatShock.badge}` : votes > 0 ? `▲ ${votes} 赞` : seat.stanceTag}
            </p>
          </div>
        </button>
      );
    });

  return (
    <article
      aria-label="精选圆桌试听"
      onMouseEnter={() => setIsFeaturedHovered(true)}
      onMouseLeave={() => setIsFeaturedHovered(false)}
      className="px-4 py-4 sm:px-5"
    >
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
        <button
          type="button"
          disabled={isBusy}
          onMouseEnter={warmPresetsOnIntent}
          onFocus={warmPresetsOnIntent}
          onClick={() => onOpenStarter(activeTopic.id, true)}
          className="min-w-0 flex-1 text-left"
        >
          <h3 className="text-[18px] font-bold leading-snug text-[#191B1F] transition-colors hover:text-[#0066FF]">
            {activeTopic.questionTitle}
          </h3>
        </button>
        <div
          role="tablist"
          aria-label="切换精选圆桌议题"
          className="flex shrink-0 items-center gap-1.5 sm:gap-1"
        >
          {FEATURED_TOPICS.map((topic, idx) => {
            const isActive = idx === activeTopicIdx;
            return (
              <button
                key={topic.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectFeaturedTopic(idx)}
                className={`min-h-8 rounded-full px-2.5 py-1 text-xs transition-colors sm:min-h-0 sm:rounded-[3px] sm:px-2 sm:py-0.5 sm:text-[11.5px] ${
                  isActive
                    ? "bg-[#0066FF]/[0.10] font-semibold text-[#0066FF]"
                    : "bg-[#F6F6F6] text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#191B1F] sm:bg-transparent sm:text-[#8590A6] sm:hover:bg-[#F6F6F6]"
                }`}
              >
                {topic.tabLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real Zhihu Community Evidence Strip — proves real human answers, not generic LLM roleplay */}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[#646A73]">
        <span className="inline-flex items-center gap-1 font-medium text-[#0066FF]">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#0066FF]" />
          <span>4 位真实知乎答主原帖入座</span>
        </span>
        {sampleStats.totalVotes > 0 && (
          <>
            <span aria-hidden="true" className="text-[#DCDFE6]">
              ·
            </span>
            <span className="tabular-nums font-medium text-[#373A40]">
              合计 ▲ {sampleStats.totalVotes.toLocaleString()} 赞
            </span>
          </>
        )}
        {sentimentBreakdownParts.length > 0 && (
          <>
            <span aria-hidden="true" className="text-[#DCDFE6]">
              ·
            </span>
            <span className="tabular-nums text-[#8590A6]">
              {sentimentBreakdownParts.join(" / ")}
            </span>
          </>
        )}
      </div>

      <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-[320px] shrink-0 sm:w-[272px] sm:max-w-[280px]">
          <svg
            aria-hidden="true"
            viewBox="0 0 272 216"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <circle
              cx="136"
              cy="108"
              r="84"
              stroke="#DCE9FF"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
          </svg>

          <div className="relative z-10 grid grid-cols-2 gap-2">{renderSeatButtons([0, 1])}</div>

          <div className="relative z-10 my-2 flex flex-col items-center justify-center">
            <button
              type="button"
              title="点击切换 3D 刘看山互动动作"
              onClick={() => {
                onStopAutoPlay();
                setManualKanshanPose(
                  (prev) => ((prev ?? activeKanshanPoseIdx) + 1) % KANSHAN_3D_POSES.length
                );
              }}
              className="group relative flex h-[112px] w-[112px] cursor-pointer items-center justify-center rounded-full border-2 border-[#0066FF]/20 border-b-[4px] border-b-[#C7DDFF] bg-[radial-gradient(circle_at_50%_30%,#FFFFFF_0%,#F4F8FF_74%,#E5F0FF_100%)] shadow-[0_12px_24px_-12px_rgba(0,102,255,0.34),inset_0_-6px_12px_rgba(0,102,255,0.06)] transition-transform duration-200 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
            >
              <div
                aria-hidden="true"
                className="salon-spotlight pointer-events-none absolute inset-0 overflow-hidden rounded-full"
                style={{
                  transform: `rotate(${SEAT_DIAL_ANGLES[safeSeatIdx] ?? 0}deg)`,
                  background:
                    "conic-gradient(from -24deg at 50% 50%, rgba(0,102,255,0.22) 0deg, rgba(0,102,255,0.05) 38deg, transparent 54deg)",
                }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 h-3 w-14 rounded-full bg-[#0066FF]/15 blur-[3px]"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeKanshanPose.src}
                alt={activeKanshanPose.label}
                width={92}
                height={92}
                className="relative z-10 -mt-3 h-[92px] w-[92px] object-contain drop-shadow-[0_8px_12px_rgba(0,102,255,0.2)] transition-transform duration-200 group-hover:-translate-y-0.5"
              />
              <span
                className={`absolute -bottom-2 z-20 whitespace-nowrap rounded-full border bg-white px-2 py-0.5 text-[10px] font-semibold leading-none shadow-[0_1px_3px_rgba(0,102,255,0.12)] ${
                  isShockPreview
                    ? "border-[#FFD8BF] text-[#D94E00]"
                    : "border-[#DCE8FF] text-[#0066FF]"
                }`}
              >
                {kanshanBadgeText}
              </span>
            </button>
          </div>

          <div className="relative z-10 grid grid-cols-2 gap-2 pt-1">
            {renderSeatButtons([2, 3])}
          </div>
        </div>

        <div className="flex min-w-0 w-full flex-1 flex-col justify-between self-stretch border-t border-[#F0F2F7] pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
          <div className="transition-opacity duration-150">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-semibold text-[#191B1F]">{activeSeat.label}</span>
              {isShockPreview && activeShockReaction ? (
                <span className="rounded-[3px] bg-[#FFF2E8] px-1.5 py-0.5 text-[11px] font-semibold text-[#D94E00]">
                  ⚡ {activeShockReaction.badge}
                </span>
              ) : (
                <span
                  className={`rounded-[3px] px-1.5 py-0.5 text-[11px] font-medium ${activeSentiment.badgeClass}`}
                >
                  {activeSentiment.label}
                </span>
              )}
              {activeVotes > 0 && (
                <span className="ml-auto text-[11px] font-medium tabular-nums text-[#8590A6]">
                  ▲ {activeVotes} 赞同
                </span>
              )}
            </div>
            {isShockPreview && activeShockReaction ? (
              <div className="mt-2 space-y-1.5">
                <p className="rounded-[4px] border border-[#FFE1CC] bg-[#FFF8F2] px-2.5 py-1.5 text-[12.5px] leading-[1.6] text-[#191B1F]">
                  <span className="font-semibold text-[#D94E00]">
                    假设「{activeTopic.shock.shortTitle}」：
                  </span>
                  {activeShockReaction.takeaway}
                </p>
                <p className="line-clamp-2 border-l-2 border-[#0066FF]/35 pl-2 text-[11.5px] leading-relaxed text-[#646A73]">
                  知乎原话：“{activeExcerpt}”
                </p>
              </div>
            ) : (
              <>
                <p className="mt-2 line-clamp-3 text-[14px] leading-[1.68] text-[#191B1F]">
                  “{activeExcerpt}”
                </p>
                <p className="mt-2 truncate text-[11.5px] text-[#8590A6]">
                  源自知乎原帖：《{activeSourceTitle}》
                </p>
              </>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onMouseEnter={warmPresetsOnIntent}
              onFocus={warmPresetsOnIntent}
              onClick={() => {
                stopPreviewSpeech();
                onOpenStarter(
                  activeTopic.id,
                  true,
                  isShockPreview
                    ? {
                        initialShock: {
                          id: activeTopic.shock.id,
                          title: activeTopic.shock.title,
                          prompt: activeTopic.shock.prompt,
                        },
                      }
                    : undefined
                );
              }}
              className={`tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-[3px] px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                isShockPreview
                  ? "bg-[#0066FF] text-white hover:bg-[#005CE6]"
                  : "bg-[#0066FF]/[0.08] text-[#0066FF] hover:bg-[#0066FF] hover:text-white"
              }`}
            >
              <span aria-hidden="true" className="text-[10px] leading-none">
                ▲
              </span>
              <span>{isShockPreview ? "进圆桌深测" : "进入圆桌"}</span>
            </button>
            <button
              type="button"
              onClick={handleTogglePreviewSpeech}
              title="0ms 试听当前席位过来人亲口说出知乎原话"
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] border px-2.5 py-1 text-xs font-medium ${
                isSpeakingThisPreview
                  ? "border-[#0066FF] bg-[#0066FF] text-white"
                  : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/45 hover:text-[#0066FF]"
              }`}
            >
              {isSpeakingThisPreview ? (
                <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Headphones className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{isSpeakingThisPreview ? "停止试听" : "听一句"}</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              aria-pressed={isShockPreview}
              onMouseEnter={() => {
                setIsShockHovered(true);
                warmPresetsOnIntent();
              }}
              onMouseLeave={() => setIsShockHovered(false)}
              onClick={() => {
                stopPreviewSpeech();
                onStopAutoPlay();
                setIsShockPreview((prev) => !prev);
              }}
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                isShockPreview
                  ? "bg-[#FF6A00] text-white hover:bg-[#E05C00]"
                  : "text-[#646A73] hover:bg-[#FFF6F0] hover:text-[#D94E00]"
              }`}
            >
              <Flame
                className={`h-3.5 w-3.5 shrink-0 ${isShockPreview ? "text-white" : "text-[#FF6A00]"}`}
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>
                {isShockPreview ? (
                  "退出压测"
                ) : (
                  <>
                    0秒试砸
                    <span className="hidden sm:inline">：{activeTopic.shock.shortTitle}</span>
                  </>
                )}
              </span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
