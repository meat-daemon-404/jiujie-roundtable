"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowRight, Dices, Flame, Link2, RotateCcw, UserCheck, UserRound } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { getPresetById, type StarterDilemmaMeta } from "@/lib/roundtable/presets";
import type { ActiveRoundtableSession } from "@/lib/roundtable/session";
import type { DecisionCard, ExperienceRecord, SavedRoundtableRecord } from "@/lib/roundtable/types";
import { ArchiveSection } from "./ArchiveSection";
import type { KanshanMood } from "./KanshanHost";
import { SeatAvatar } from "./SeatAvatar";

export type CategoryFilter = "ALL" | StarterDilemmaMeta["category"];

export interface HotDilemmaItem {
  title: string;
  url: string;
  summary: string;
  kind?: "choice" | "debate";
}

export interface OpenStarterOptions {
  preserveContext?: boolean;
  initialLeaningValue?: number;
  initialShock?: {
    id: string;
    title: string;
    prompt: string;
  };
}

interface HeroRoundtableTopic {
  id: string;
  tabLabel: string;
  dialTitle: string;
  shortOptA: string;
  shortOptB: string;
  shock: {
    id: string;
    shortTitle: string;
    title: string;
    prompt: string;
  };
}

const HERO_TOPICS: readonly HeroRoundtableTopic[] = [
  {
    id: "ky-vs-work",
    tabLabel: "考研/考公",
    dialTitle: "考研、工作还是考公",
    shortOptA: "考研冲学历",
    shortOptB: "直接就业",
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
    dialTitle: "大厂高薪 vs 国企稳定",
    shortOptA: "大厂拼高薪",
    shortOptB: "国企求稳",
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
    dialTitle: "留深圳 vs 回二线",
    shortOptA: "留深买房",
    shortOptB: "回二线省会",
    shock: {
      id: "hero-shock-sz",
      shortTitle: "二线薪资腰斩",
      title: "二线薪资腰斩且岗位锐减",
      prompt:
        "假设极端现实情况发生：离开一线回二线后薪资腰斩、同级岗位锐减，而留在深圳又面临裁员与高房租双重压力。请各位结合自己的真实亲历，直接摊牌怎么兜底。",
    },
  },
] as const;

const HERO_TOPIC_ID_SET = new Set<string>(HERO_TOPICS.map((t) => t.id));

/** Clockwise pointer angle (deg from 12 o'clock) for Top-Left / Top-Right / Bottom-Left / Bottom-Right */
const SEAT_DIAL_ANGLES = [-45, 45, -135, 135] as const;

const SENTIMENT_META: Record<
  ExperienceRecord["outcomeSentiment"],
  { label: string; badgeClass: string }
> = {
  positive: {
    label: "正向亲历",
    badgeClass: "bg-[#E6F7F0] text-[#00875A]",
  },
  regret: {
    label: "避坑复盘",
    badgeClass: "bg-[#FFF1F0] text-[#CF1322]",
  },
  mixed: {
    label: "折中权衡",
    badgeClass: "bg-[#F6F7F9] text-[#646A73]",
  },
};

const SAMPLE_ZHIHU_QUESTION_INPUT =
  "计算机考研还是直接工作？我也在纠结这个问题 https://www.zhihu.com/question/272058469";

const ASK_STRIP_PLACEHOLDER =
  "说说你正在权衡的决定，或直接粘贴任意知乎问题链接…";

const CATEGORIES: Array<{ key: CategoryFilter; label: string }> = [
  { key: "ALL", label: "全部精选" },
  { key: "升学深造", label: "升学深造" },
  { key: "求职职场", label: "求职职场" },
  { key: "湾区与生活", label: "湾区与生活" },
];

const HOT_RANK_COLOR = [
  "text-[#F1403C]",
  "text-[#FF6A00]",
  "text-[#FAAD14]",
] as const;

const FALLBACK_HOT_ENTRIES: ReadonlyArray<{
  title: string;
  starterId?: string;
  kind: "choice" | "debate";
  prompt?: string;
}> = [
  {
    title: "AI 时代初级程序员岗位收紧，年轻人该如何规划技术路线？",
    kind: "debate",
    prompt: "如何看待 AI 时代初级程序员岗位收紧？想听听不同阶段亲历者的真实判断与应对经验。",
  },
  {
    title: "35 岁职场分水岭：转管理、深耕技术还是早做副业退路？",
    kind: "choice",
    prompt: "30 多岁在技术岗位面临 35 岁焦虑，纠结努力转管理、继续深耕技术壁垒，还是提前铺垫副业退路。",
  },
  {
    title: "一线城市继续租房 vs 掏空积蓄上车老破小，过来人怎么选？",
    kind: "choice",
    prompt: "在一线城市工作几年攒了些首付，纠结继续租房留现金流，还是买一套通勤方便的市区老破小。",
  },
  {
    title: "毕业先攒钱 Gap 一年看世界，回来真的会影响社招求职吗？",
    kind: "debate",
    prompt: "如何看待年轻人毕业或工作一两年后 Gap Year 休整？想听听经历过空窗期的人聊聊真实利弊。",
  },
];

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

interface LandingViewProps {
  kanshanMood: KanshanMood;
  rawInput: string;
  detectedQuestionUrl: string | null;
  loadingText: string | null;
  isBusy: boolean;
  activeSession: ActiveRoundtableSession | null;
  savedHistory: SavedRoundtableRecord[];
  categoryFilter: CategoryFilter;
  filteredStarters: StarterDilemmaMeta[];
  hotDilemmas: HotDilemmaItem[];
  onChangeRawInput: (value: string) => void;
  onAnalyze: (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string,
    preferredTopicKind?: "personal_choice" | "public_debate"
  ) => void;
  onRandomStarter: () => void;
  onResumeActiveSession: () => void;
  onClearActiveSession: () => void;
  onOpenSavedCard: (card: DecisionCard, recordId: string) => void;
  onDeleteSavedCard: (id: string) => void;
  onCheckInSavedCard: (id: string, value: number) => void;
  onChangeCategoryFilter: (category: CategoryFilter) => void;
  onOpenStarter: (
    starterId: string,
    directConvene: boolean,
    opts?: OpenStarterOptions
  ) => void;
  userProfileSummary?: string;
  onOpenUserProfile?: () => void;
}

/**
 * Stage 1 homepage landing view (Wave 30 — 100% Native Light-Mode Zhihu):
 * - Zone 1: Compact Native Zhihu Ask Strip
 * - Zone 2: Interactive 4-Seat Live Roundtable Preview (100% real preset data, real stance picker, real black-swan launch)
 * - Zone 3: Deduplicated 2-column Zhihu Community Feed (non-hero starters first + numbered Zhihu Hot List)
 */
export function LandingView({
  rawInput,
  detectedQuestionUrl,
  loadingText,
  isBusy,
  activeSession,
  savedHistory,
  categoryFilter,
  filteredStarters,
  hotDilemmas,
  onChangeRawInput,
  onAnalyze,
  onRandomStarter,
  onResumeActiveSession,
  onClearActiveSession,
  onOpenSavedCard,
  onDeleteSavedCard,
  onCheckInSavedCard,
  onChangeCategoryFilter,
  onOpenStarter,
  userProfileSummary = "",
  onOpenUserProfile,
}: LandingViewProps) {
  const t = MESSAGES;
  const [showAllStarters, setShowAllStarters] = useState(false);
  const [activeTopicIdx, setActiveTopicIdx] = useState(0);
  const [activeSeatIdx, setActiveSeatIdx] = useState(0);
  const [selectedLeaning, setSelectedLeaning] = useState<number>(50);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [isRoundtableHovered, setIsRoundtableHovered] = useState(false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const activeTopic = HERO_TOPICS[activeTopicIdx] ?? HERO_TOPICS[0];
  const activePreset = getPresetById(activeTopic.id);
  const heroSeats = activePreset ? activePreset.seats.slice(0, 4) : [];
  const seatCount = heroSeats.length;
  const safeSeatIdx = activeSeatIdx < seatCount ? activeSeatIdx : 0;
  const activeSeat = heroSeats[safeSeatIdx];
  const activeExp = activeSeat?.experiences[0];
  const activeSentiment = activeExp
    ? SENTIMENT_META[activeExp.outcomeSentiment]
    : SENTIMENT_META.mixed;
  const activeExcerpt = (activeExp?.quote || activeExp?.source.excerpt || "").trim();
  const activeVotes = activeExp?.source.voteUpCount ?? 0;
  const activeSourceTitle = activeExp?.source.title ?? activePreset?.title ?? "";

  const isAmbientActive = isAutoPlaying && !prefersReducedMotion && rawInput.length === 0;

  useEffect(() => {
    if (!isAmbientActive || isRoundtableHovered || isBusy || seatCount <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveSeatIdx((prev) => (prev + 1) % seatCount);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [isAmbientActive, isRoundtableHovered, isBusy, seatCount]);

  const handleSelectHeroTopic = (idx: number) => {
    setIsAutoPlaying(false);
    setActiveTopicIdx(idx);
    setActiveSeatIdx(0);
    setSelectedLeaning(50);
  };

  // Deduplicate: when viewing "全部精选", prioritize the 5 non-hero dilemmas first so the 4 visible rows never repeat Zone 2.
  const orderedStarters =
    categoryFilter === "ALL"
      ? [
          ...filteredStarters.filter((item) => !HERO_TOPIC_ID_SET.has(item.id)),
          ...filteredStarters.filter((item) => HERO_TOPIC_ID_SET.has(item.id)),
        ]
      : filteredStarters;

  const canCollapseStarters = categoryFilter === "ALL" && orderedStarters.length > 4;
  const visibleStarters =
    canCollapseStarters && !showAllStarters ? orderedStarters.slice(0, 4) : orderedStarters;

  const renderSeatButton = (idx: number) => {
    const seat = heroSeats[idx];
    if (!seat) return null;
    const isActive = idx === safeSeatIdx;
    const votes = seat.experiences[0]?.source.voteUpCount ?? 0;
    return (
      <button
        key={seat.seatId}
        type="button"
        aria-pressed={isActive}
        onClick={() => {
          setIsAutoPlaying(false);
          setActiveSeatIdx(idx);
        }}
        className={`tactile-btn flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-2 text-left text-[12px] transition-[border-color,background-color,box-shadow] sm:gap-2 sm:px-2.5 sm:text-[12.5px] ${
          isActive
            ? "border-[#0066FF] bg-[#0066FF]/[0.06] ring-2 ring-[#0066FF]/20"
            : "border-[#EBEBEB] bg-white hover:border-[#0066FF]/45 hover:bg-[#FAFBFD]"
        }`}
      >
        <SeatAvatar index={idx} name={seat.label} size={28} speaking={isActive} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight text-[#191B1F]">{seat.label}</p>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium tabular-nums text-[#0066FF]">
            <span aria-hidden="true" className="text-[9px] leading-none">
              ▲
            </span>
            <span>{votes > 0 ? `${votes} 赞` : seat.stanceTag}</span>
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="stage-fade-in mx-auto w-full max-w-[1080px] space-y-3.5 pb-6">
      {/* Returning-User Active Session Resume Banner */}
      {activeSession && activeSession.seats.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#EBEBEB] bg-white px-4 py-2.5 shadow-[0_1px_3px_rgba(18,18,18,0.08)] sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <RotateCcw className="h-4 w-4 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
            <p className="min-w-0 truncate text-xs text-[#191B1F]">
              <span className="font-semibold">发现未散场的圆桌</span>
              <span className="mx-1.5 text-[#646A73]">·</span>
              <span className="text-[#646A73]">
                「{activeSession.breakdown.summary}」（已聊{" "}
                <span className="tabular-nums">{activeSession.turns.length}</span> 条）
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onResumeActiveSession}
              className="tactile-btn min-h-8 rounded-[4px] bg-[#0066FF]/[0.08] px-3 py-1 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-40"
            >
              继续本场
            </button>
            <button
              type="button"
              onClick={onClearActiveSession}
              className="tactile-btn min-h-8 rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
            >
              忽略
            </button>
          </div>
        </div>
      )}

      {/* === ZONE 1: COMPACT NATIVE ZHIHU ASK STRIP === */}
      <section
        aria-label="发起你的圆桌"
        className="rounded-lg border border-[#EBEBEB] bg-white px-4 py-3.5 shadow-[0_1px_3px_rgba(18,18,18,0.08)] sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/kanshan/wave.gif"
            alt="刘看山"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] object-contain p-0.5"
          />
          <h2 className="font-editorial flex flex-wrap items-baseline gap-x-2 gap-y-0.5 leading-snug">
            <span className="text-[17px] font-bold tracking-[-0.015em] text-[#191B1F] sm:text-[18px]">
              别在 200 条回答里独自内耗
            </span>
            <span aria-hidden="true" className="hidden text-xs text-[#8590A6] sm:inline">
              ·
            </span>
            <span className="text-xs font-normal text-[#646A73] sm:text-[13.5px]">
              请 4 位知乎过来人围桌陪你把真话聊透
            </span>
          </h2>
        </div>

        <div className="mt-2.5 rounded-md border border-[#E6E8EE] bg-[#F6F7F9] px-3 py-2 transition-[border-color,background-color,box-shadow] focus-within:border-[#0066FF] focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(0,102,255,0.08)]">
          <label htmlFor="dilemma-input" className="sr-only">
            {t.inputLabel}
          </label>
          <textarea
            id="dilemma-input"
            rows={2}
            maxLength={800}
            value={rawInput}
            onFocus={() => setIsAutoPlaying(false)}
            onChange={(e) => {
              setIsAutoPlaying(false);
              onChangeRawInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isBusy) {
                e.preventDefault();
                onAnalyze();
              }
            }}
            placeholder={ASK_STRIP_PLACEHOLDER}
            className="w-full resize-none border-0 bg-transparent px-0 py-0.5 text-[14px] leading-[1.58] text-[#191B1F] placeholder:text-[#646A73] focus:outline-none"
          />
          <div className="mt-1.5 flex flex-col gap-2 border-t border-[#E6E8EE]/80 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={isBusy}
                title="填入真实知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                onClick={() => {
                  onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                  document.getElementById("dilemma-input")?.focus();
                }}
                className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF] disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>粘贴一条知乎问题试试</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onRandomStarter}
                className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF] disabled:opacity-40"
              >
                <Dices className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>手气不错 · 随机开一桌</span>
              </button>
              {onOpenUserProfile && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onOpenUserProfile}
                  className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium disabled:opacity-40 ${
                    userProfileSummary
                      ? "bg-[#0066FF]/[0.08] text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                      : "text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF]"
                  }`}
                >
                  {userProfileSummary ? (
                    <UserCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  ) : (
                    <UserRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  )}
                  <span>{userProfileSummary ? "已记住我的基本情况" : "设置我的基本情况"}</span>
                </button>
              )}
              {loadingText ? (
                <span role="status" className="text-xs font-medium text-[#0066FF]">
                  {loadingText}
                </span>
              ) : rawInput.length > 0 ? (
                <span className="text-[11px] tabular-nums text-[#646A73]">
                  {rawInput.length}/800
                </span>
              ) : null}
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onAnalyze()}
              className="tactile-btn inline-flex min-h-9 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#0066FF] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#005CE6] disabled:opacity-50 sm:w-auto"
            >
              <span>{loadingText ? t.analyzingCta : t.analyzeCta}</span>
              {!loadingText && (
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {userProfileSummary && onOpenUserProfile && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#DCE8FF] bg-[#F5F9FF] px-3 py-1.5 text-xs text-[#373A40]">
            <span className="min-w-0 flex-1 truncate">
              <span className="font-semibold text-[#0066FF]">开桌自动带入你的情况：</span>
              {userProfileSummary}
            </span>
            <button
              type="button"
              onClick={onOpenUserProfile}
              className="shrink-0 font-medium text-[#0066FF] hover:underline"
            >
              修改
            </button>
          </div>
        )}

        {detectedQuestionUrl && (
          <div className="mt-2 flex items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-3 py-1.5 text-xs font-medium text-[#0066FF]">
            <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>{t.zhihuUrlDetected}</span>
          </div>
        )}
      </section>

      {/* === ZONE 2: STAR CENTERPIECE — INTERACTIVE 4-SEAT NATIVE ZHIHU LIVE ROUNDTABLE === */}
      {activeSeat && (
        <section
          aria-label="现场圆桌预览与立场选择"
          onMouseEnter={() => setIsRoundtableHovered(true)}
          onMouseLeave={() => setIsRoundtableHovered(false)}
          className="overflow-hidden rounded-lg border border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]"
        >
          {/* Top Native Zhihu 3px Blue-Underline Topic Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-[#F0F2F7] px-4 sm:gap-3 sm:px-5">
            <div
              role="tablist"
              aria-label="切换现场预览圆桌议题"
              className="flex min-w-0 items-center gap-3.5 sm:gap-6"
            >
              {HERO_TOPICS.map((topic, idx) => {
                const isActive = idx === activeTopicIdx;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectHeroTopic(idx)}
                    className={`relative min-h-10 shrink-0 whitespace-nowrap py-3 text-[13.5px] transition-colors sm:text-[14px] ${
                      isActive
                        ? "font-semibold text-[#0066FF]"
                        : "font-medium text-[#646A73] hover:text-[#191B1F]"
                    }`}
                  >
                    <span>{topic.tabLabel}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-sm bg-[#0066FF]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {isAmbientActive ? (
              <button
                type="button"
                onClick={() => setIsAutoPlaying(false)}
                title="点击暂停自动试听"
                className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0066FF]/[0.07] px-2.5 py-1 text-[11px] font-medium text-[#0066FF] transition-colors hover:bg-[#0066FF]/[0.14]"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#0066FF]" />
                <span className="hidden sm:inline">自动试听中 · 点击席位接管</span>
                <span className="sm:hidden">自动试听</span>
              </button>
            ) : (
              <span className="hidden shrink-0 text-xs text-[#646A73] sm:inline">
                点击桌边任意席位切换
              </span>
            )}
          </div>

          {/* Main 12-Col Interactive Roundtable Body */}
          <div className="grid grid-cols-1 items-center gap-5 p-4 sm:p-5 lg:grid-cols-12">
            {/* Left 5 cols: Pure-White 4-Seat Zhihu Mini Roundtable Stage */}
            <div className="min-w-0 rounded-xl border border-[#EEF2F8] bg-[#FAFBFD] p-2.5 sm:p-4 lg:col-span-5">
              {/* Top 2 seats (Seat 0 & Seat 1) */}
              <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                {renderSeatButton(0)}
                {renderSeatButton(1)}
              </div>

              {/* Center Circular Zhihu Roundtable Dial */}
              <div className="my-3 flex justify-center">
                <div className="relative flex h-[138px] w-[138px] flex-col items-center justify-center overflow-hidden rounded-full border border-[#0066FF]/20 bg-white px-3 text-center shadow-[0_2px_12px_-4px_rgba(0,102,255,0.14)]">
                  {/* Concentric subtle Zhihu blue rings */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 138 138"
                    fill="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    <circle cx="69" cy="69" r="62" stroke="#E6EEFF" strokeWidth="1" />
                    <circle
                      cx="69"
                      cy="69"
                      r="52"
                      stroke="#F0F2F7"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                  </svg>

                  {/* Smooth Directional Pointer Sweep toward Active Seat */}
                  <div
                    aria-hidden="true"
                    className="salon-spotlight pointer-events-none absolute inset-0 rounded-full"
                    style={{
                      transform: `rotate(${SEAT_DIAL_ANGLES[safeSeatIdx] ?? 0}deg)`,
                      background:
                        "conic-gradient(from -24deg at 50% 50%, rgba(0,102,255,0.18) 0deg, rgba(0,102,255,0.04) 36deg, transparent 52deg)",
                    }}
                  />

                  {/* Centered Liu Kanshan + Topic Summary */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/kanshan/wave.gif"
                    alt="刘看山主持圆桌"
                    width={32}
                    height={32}
                    className="relative z-10 h-8 w-8 rounded-full bg-[#F2F7FF] object-contain p-0.5 ring-1 ring-[#DCE9FF]"
                  />
                  <p className="relative z-10 mt-1 line-clamp-2 text-[11px] font-bold leading-snug text-[#191B1F]">
                    {activeTopic.dialTitle}
                  </p>
                  <span className="relative z-10 mt-0.5 text-[11px] font-medium text-[#0066FF]">
                    {heroSeats.length} 席已入座
                  </span>
                </div>
              </div>

              {/* Bottom 2 seats (Seat 2 & Seat 3) */}
              <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                {renderSeatButton(2)}
                {renderSeatButton(3)}
              </div>
            </div>

            {/* Right 7 cols: Veteran Voice Card + Real Stance Picker + Real Dual Launch */}
            <div className="min-w-0 lg:col-span-7">
              {/* 1) Authentic Zhihu Veteran Voice Card */}
              <div
                key={`${activeTopic.id}_${activeSeat.seatId}`}
                className="clash-switch-fade rounded-lg border border-[#EBEBEB] bg-white p-4 shadow-[0_1px_2px_rgba(18,18,18,0.04)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <SeatAvatar
                      index={safeSeatIdx}
                      name={activeSeat.label}
                      size={34}
                      speaking
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-[#191B1F]">
                          {activeSeat.label}
                        </span>
                        <span
                          className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium ${activeSentiment.badgeClass}`}
                        >
                          {activeSentiment.label}
                        </span>
                        <span className="rounded-[4px] bg-[#F6F7F9] px-1.5 py-0.5 text-[11px] font-medium text-[#646A73]">
                          {activeSeat.stanceTag}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[#646A73]">
                        {activeSeat.personaSummary}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-1 text-xs font-medium tabular-nums text-[#0066FF]">
                    <span aria-hidden="true" className="text-[10px] leading-none">
                      ▲
                    </span>
                    <span>{activeVotes > 0 ? `赞同 ${activeVotes}` : "知乎原帖"}</span>
                  </span>
                </div>

                <p className="mt-3 line-clamp-3 text-[14px] leading-[1.7] text-[#373A40]">
                  “{activeExcerpt}”
                </p>

                <p className="mt-2.5 truncate border-t border-[#F0F2F7] pt-2 text-[11px] text-[#646A73]">
                  源自知乎原帖：《{activeSourceTitle}》 · 入座后可一键核对全文
                </p>
              </div>

              {/* 2) REAL 3-Way Pre-Table Stance Picker */}
              <div className="mt-3.5">
                <p className="text-xs font-medium text-[#646A73]">
                  入座前，你此刻心里更偏哪边？
                </p>
                <div
                  role="group"
                  aria-label="选择入座前倾向"
                  className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  {[
                    { value: 22, label: `偏「${activeTopic.shortOptA}」` },
                    { value: 50, label: "还在中间摇摆" },
                    { value: 78, label: `偏「${activeTopic.shortOptB}」` },
                  ].map((choice) => {
                    const isPicked = selectedLeaning === choice.value;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        aria-pressed={isPicked}
                        onClick={() => {
                          setIsAutoPlaying(false);
                          setSelectedLeaning(choice.value);
                        }}
                        className={`tactile-btn min-h-9 rounded-md border px-3 py-1.5 text-center text-xs transition-colors ${
                          isPicked
                            ? "border-[#0066FF] bg-[#0066FF]/[0.08] font-semibold text-[#0066FF]"
                            : "border-[#EBEBEB] bg-white font-medium text-[#373A40] hover:border-[#0066FF]/45 hover:text-[#0066FF]"
                        }`}
                      >
                        {choice.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3) REAL Dual Launch Buttons */}
              <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    onOpenStarter(activeTopic.id, true, {
                      initialLeaningValue: selectedLeaning,
                    })
                  }
                  className="tactile-btn inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#0066FF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#005CE6] disabled:opacity-50 sm:flex-none"
                >
                  <span>
                    {selectedLeaning === 50 ? "0ms 入桌一起聊" : "带这个立场入桌聊（0ms）"}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    onOpenStarter(activeTopic.id, true, {
                      initialLeaningValue: selectedLeaning,
                      initialShock: {
                        id: activeTopic.shock.id,
                        title: activeTopic.shock.title,
                        prompt: activeTopic.shock.prompt,
                      },
                    })
                  }
                  className="tactile-btn inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-[#FFD6BF] bg-[#FFF6F0] px-3.5 py-2 text-xs font-semibold text-[#D94E00] hover:bg-[#FFECE0] disabled:opacity-50 sm:flex-none"
                >
                  <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>砸黑天鹅：{activeTopic.shock.shortTitle}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* === ZONE 3: CLEAN DEDUPLICATED 2-COLUMN ZHIHU COMMUNITY FEED === */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* LEFT 8 COLS: Saved Archive + Deduplicated Zhihu Tabbed Starter Feed */}
        <div className="min-w-0 space-y-3 lg:col-span-8">
          <ArchiveSection
            items={savedHistory}
            title={t.archiveTitle}
            onOpenCard={onOpenSavedCard}
            onDelete={onDeleteSavedCard}
            onCheckIn={onCheckInSavedCard}
          />

          <section className="overflow-hidden rounded-lg border border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            {/* Signature Zhihu 3px Bottom-Underline Tab Bar */}
            <div
              role="tablist"
              aria-label="精选圆桌分类"
              className="no-scrollbar flex items-center gap-4 overflow-x-auto border-b border-[#F0F2F7] px-4 sm:gap-6 sm:px-5"
            >
              {CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeCategoryFilter(cat.key)}
                    className={`relative shrink-0 whitespace-nowrap py-3.5 text-[14px] transition-colors ${
                      active
                        ? "font-semibold text-[#0066FF]"
                        : "font-medium text-[#646A73] hover:text-[#191B1F]"
                    }`}
                  >
                    <span>{cat.label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-sm bg-[#0066FF]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Zhihu Feed Rows (non-hero dilemmas shown first on ALL) */}
            <div className="divide-y divide-[#F0F2F7]">
              {visibleStarters.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onOpenStarter(item.id, true)}
                  className="group block w-full cursor-pointer px-4 py-4 text-left transition-colors hover:bg-[#FAFBFD] disabled:cursor-not-allowed disabled:opacity-40 sm:px-5"
                >
                  <h3 className="text-[16px] font-bold leading-snug text-[#191B1F] transition-colors group-hover:text-[#0066FF]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-[14px] leading-[1.65] text-[#373A40]">
                    {item.prompt}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-1 text-xs font-medium text-[#0066FF] transition-colors group-hover:bg-[#0066FF] group-hover:text-white">
                      <span aria-hidden="true" className="text-[10px] leading-none">
                        ▲
                      </span>
                      <span>进入圆桌</span>
                    </span>
                    <span className="text-xs text-[#646A73]">4 位真实过来人 · 0ms 秒开</span>
                    <span aria-hidden="true" className="text-xs text-[#DCDFE6]">
                      ·
                    </span>
                    <span className="text-xs text-[#646A73]">{item.tag}</span>
                  </div>
                </button>
              ))}
            </div>

            {canCollapseStarters && (
              <button
                type="button"
                aria-expanded={showAllStarters}
                onClick={() => setShowAllStarters((prev) => !prev)}
                className="block w-full border-t border-[#F0F2F7] py-3 text-center text-xs font-medium text-[#646A73] transition-colors hover:bg-[#FAFBFD] hover:text-[#0066FF]"
              >
                {showAllStarters
                  ? "收起部分圆桌"
                  : `展开其余 ${orderedStarters.length - 4} 场圆桌`}
              </button>
            )}
          </section>
        </div>

        {/* RIGHT 4 COLS: Authentic Numbered Zhihu Hot List ONLY */}
        <aside className="min-w-0 lg:col-span-4">
          <section className="rounded-lg border border-[#EBEBEB] bg-white p-4 shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#191B1F]">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#FF6A00]" />
                <span>{hotDilemmas.length > 0 ? "知乎热榜 · 值得上桌聊" : "知乎热议 · 值得上桌聊"}</span>
              </h3>
              <span className="text-[11px] text-[#646A73]">
                {hotDilemmas.length > 0 ? "直连答主" : "实时搜知乎"}
              </span>
            </div>

            <div className="divide-y divide-[#F0F2F7]">
              {hotDilemmas.length > 0
                ? hotDilemmas.map((h, idx) => {
                    const isDebateHot = h.kind === "debate";
                    const rankClass = HOT_RANK_COLOR[idx] ?? "text-[#646A73]";
                    return (
                      <button
                        key={`${h.url}_${idx}`}
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          onAnalyze(
                            isDebateHot
                              ? `如何看待知乎热议话题「${h.title}」？想听听不同立场亲历者的真实观点。`
                              : `知乎热榜热议「${h.title}」，想听听真正亲历过不同路径的知乎过来人怎么看、怎么权衡。`,
                            undefined,
                            h.url,
                            isDebateHot ? "public_debate" : "personal_choice"
                          )
                        }
                        className="group flex w-full items-start gap-2.5 py-2.5 text-left transition-colors hover:bg-[#FAFBFD] disabled:opacity-40"
                      >
                        <span
                          className={`mt-0.5 w-4 shrink-0 text-center font-mono text-sm font-bold tabular-nums leading-tight ${rankClass}`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[#191B1F] transition-colors group-hover:text-[#0066FF]">
                            {h.title}
                          </p>
                          <span className="mt-1 inline-block text-[11px] text-[#646A73]">
                            {isDebateHot ? "观点圆桌 · 原题答主入座" : "热门抉择 · 过来人权衡"}
                          </span>
                        </div>
                      </button>
                    );
                  })
                : FALLBACK_HOT_ENTRIES.map((entry, idx) => {
                    const rankClass = HOT_RANK_COLOR[idx] ?? "text-[#646A73]";
                    const isDebateHot = entry.kind === "debate";
                    return (
                      <button
                        key={entry.title}
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (entry.starterId) {
                            onOpenStarter(entry.starterId, true);
                          } else {
                            onAnalyze(
                              entry.prompt || entry.title,
                              undefined,
                              undefined,
                              isDebateHot ? "public_debate" : "personal_choice"
                            );
                          }
                        }}
                        className="group flex w-full items-start gap-2.5 py-2.5 text-left transition-colors hover:bg-[#FAFBFD] disabled:opacity-40"
                      >
                        <span
                          className={`mt-0.5 w-4 shrink-0 text-center font-mono text-sm font-bold tabular-nums leading-tight ${rankClass}`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[#191B1F] transition-colors group-hover:text-[#0066FF]">
                            {entry.title}
                          </p>
                          <span className="mt-1 inline-block text-[11px] text-[#646A73]">
                            {isDebateHot ? "热议观点 · 多方交锋" : "高频抉择 · 过来人亲历"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
