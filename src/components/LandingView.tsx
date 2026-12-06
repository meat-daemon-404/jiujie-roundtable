"use client";

import { useState } from "react";
import { ArrowRight, Dices, Flame, Link2, RotateCcw } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { StarterDilemmaMeta } from "@/lib/roundtable/presets";
import type { ActiveRoundtableSession } from "@/lib/roundtable/session";
import type { DecisionCard, SavedRoundtableRecord } from "@/lib/roundtable/types";
import { ArchiveSection } from "./ArchiveSection";
import type { KanshanMood } from "./KanshanHost";

export type CategoryFilter = "ALL" | StarterDilemmaMeta["category"];

export interface HotDilemmaItem {
  title: string;
  url: string;
  summary: string;
  kind?: "choice" | "debate";
}

interface HeroClashTopic {
  id: string;
  tabLabel: string;
  shockShort: string;
  blueLabel: string;
  redLabel: string;
  seatA: {
    label: string;
    outcome: string;
    votes: number;
    quote: string;
  };
  seatB: {
    label: string;
    outcome: string;
    votes: number;
    quote: string;
  };
}

/**
 * 100% authentic seat archetypes, real Zhihu upvote counts, and faithful excerpts
 * grounded directly in data/presets/starters.json.
 */
const HERO_CLASH_TOPICS: readonly HeroClashTopic[] = [
  {
    id: "ky-vs-work",
    tabLabel: "考研/考公",
    shockShort: "二战落榜无应届",
    blueLabel: "冲一把 · 社招翻身",
    redLabel: "泼冷水 · 应届过期",
    seatA: {
      label: "二战逆袭大厂",
      outcome: "进大厂",
      votes: 135,
      quote:
        "“社招跳槽拿了几家大厂 offer，总包 50 万左右，已经完全释怀当年没考上研的遗憾了，上了研校招也未必拿到。”",
    },
    seatB: {
      label: "考公三年未果",
      outcome: "仍待业",
      votes: 27,
      quote:
        "“表妹专升本考公考编三年至今未上岸——三年应届生身份耗完后，最怕的不是慢一点，而是哪条路都难回头。”",
    },
  },
  {
    id: "bigtech-vs-soe",
    tabLabel: "大厂/国企",
    shockShort: "入职半年裁员",
    blueLabel: "劝逃离 · 国企内耗",
    redLabel: "泼冷水 · 跳槽后悔",
    seatA: {
      label: "后悔进国企",
      outcome: "内耗想逃",
      votes: 799,
      quote:
        "“想在温室里用不多的想法和激情实现工作的正面意义，却在一件件没有结果和落地的专项工作中燃烧殆尽。”",
    },
    seatB: {
      label: "跳槽后悔者",
      outcome: "后悔跳槽",
      votes: 205,
      quote:
        "“以前在垄断国企工作数年，在职时一个个都在吐槽，真正离职后就没几个不后悔的，还有托关系又回来的。”",
    },
  },
  {
    id: "sz-vs-hometown",
    tabLabel: "深圳/二线",
    shockShort: "二线薪资腰斩",
    blueLabel: "离开深 · 卖房定居",
    redLabel: "泼冷水 · 三年返深",
    seatA: {
      label: "卖房回济南",
      outcome: "不后悔",
      votes: 207,
      quote:
        "“在深圳待了 13 年，前几天回去卖掉了攒了小半辈子的房子。落户济南满 2 年，再坐上深圳 5 号线，心里已经很笃定。”",
    },
    seatB: {
      label: "深郑往返者",
      outcome: "三年后返深",
      votes: 143,
      quote:
        "“深圳打拼 6 年后回郑州发展，结果现实给了当头一棒——郑州 3 年的工作经历很曲折，最后还是重新回到深圳。”",
    },
  },
] as const;

const SAMPLE_ZHIHU_QUESTION_INPUT =
  "计算机考研还是直接工作？我也在纠结这个问题 https://www.zhihu.com/question/272058469";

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

const HOW_IT_WORKS_STEPS = [
  {
    num: "01",
    title: "抛出纠结或贴链接",
    desc: "直接写下你的处境，或粘贴任意知乎问题链接召唤原题答主。",
  },
  {
    num: "02",
    title: "4 席对线 + 黑天鹅压测",
    desc: "不同结局的过来人同桌交锋，随时点名追问、砸入极端变数测底线。",
  },
  {
    num: "03",
    title: "带走溯源个人决策卡",
    desc: "每句观点直连知乎原帖，一键导出高清海报与 7 日复盘日历。",
  },
] as const;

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
  onOpenStarter: (starterId: string, directConvene: boolean) => void;
}

/**
 * Stage 1 homepage landing view:
 * 1) 100% Native Light-Mode Zhihu Feature Hero Card (left ask composer + right Red-vs-Blue PK live clash card)
 * 2) Clean 2-column Zhihu #F6F6F6 community feed (left 8-col archive + tabbed starter feed, right 4-col Hot List + 3-step guide)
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
}: LandingViewProps) {
  const t = MESSAGES;
  const [showAllStarters, setShowAllStarters] = useState(false);
  const [activeTopicIdx, setActiveTopicIdx] = useState(0);

  const activeTopic = HERO_CLASH_TOPICS[activeTopicIdx] ?? HERO_CLASH_TOPICS[0];
  const totalVotes = Math.max(1, activeTopic.seatA.votes + activeTopic.seatB.votes);
  const blueShare = Math.min(
    70,
    Math.max(30, Math.round((activeTopic.seatA.votes / totalVotes) * 100))
  );
  const redShare = 100 - blueShare;

  const canCollapseStarters = categoryFilter === "ALL" && filteredStarters.length > 4;
  const visibleStarters =
    canCollapseStarters && !showAllStarters ? filteredStarters.slice(0, 4) : filteredStarters;

  return (
    <div className="stage-fade-in mx-auto w-full max-w-[1080px] space-y-4 pb-6">
      {/* Returning-User Active Session Resume Banner */}
      {activeSession && activeSession.seats.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#EBEBEB] bg-white px-4 py-3 shadow-[0_1px_3px_rgba(18,18,18,0.08)] sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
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

      {/* === 1. NATIVE LIGHT-MODE ZHIHU FEATURE HERO CARD (RED-VS-BLUE PK STAGE) === */}
      <section
        aria-label="纠结圆桌主舞台"
        className="zhihu-hero-wash overflow-hidden rounded-xl border border-[#EBEBEB] shadow-[0_2px_12px_rgba(18,18,18,0.06)]"
      >
        {/* Signature crisp 3px top Zhihu Blue bar */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-gradient-to-r from-[#0066FF] via-[#1D7AFF] to-[#60A5FA]"
        />

        <div className="grid items-center gap-6 p-5 sm:p-6 lg:grid-cols-12">
          {/* LEFT 7 COLS: Crisp Zhihu Editorial + Signature Zhihu Ask Box */}
          <div className="min-w-0 space-y-3.5 lg:col-span-7">
            {/* Top identity row: Liu Kanshan + native Zhihu Blue live pill */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/kanshan/wave.gif"
                alt="刘看山主持"
                width={42}
                height={42}
                className="h-[42px] w-[42px] shrink-0 rounded-lg border border-[#DCE9FF] bg-[#F2F7FF] object-contain p-0.5"
              />
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#0066FF]">
                <span
                  aria-hidden="true"
                  className="hero-live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-[#0066FF]"
                />
                <span className="truncate">实时答主圆桌 · 4 席同桌交锋 · 逐句溯源原帖</span>
              </span>
            </div>

            <div>
              <h2 className="font-editorial text-[25px] font-extrabold leading-[1.22] tracking-[-0.02em] text-[#191B1F] sm:text-[30px]">
                <span className="block">{t.heroTitle1}</span>
                <span className="block">
                  请 4 位过来人
                  <span className="text-[#0066FF]">同桌当面吵给你看</span>
                </span>
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[#646A73]">
                告别冷冰冰的 AI 摘要——从知乎拉出走过不同结局的真实答主围桌对线，砸入黑天鹅压测，5 分钟带走个人决策卡。
              </p>
            </div>

            {/* Authentic Zhihu Ask Composer */}
            <div className="mt-4 rounded-lg border border-[#DCDFE6] bg-[#F6F7F9] p-3 transition-[border-color,background-color,box-shadow] focus-within:border-[#0066FF] focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(0,102,255,0.10)]">
              <label htmlFor="dilemma-input" className="sr-only">
                {t.inputLabel}
              </label>
              <textarea
                id="dilemma-input"
                rows={2}
                maxLength={800}
                value={rawInput}
                onChange={(e) => onChangeRawInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isBusy) {
                    e.preventDefault();
                    onAnalyze();
                  }
                }}
                placeholder={t.inputPlaceholder}
                className="w-full resize-none border-0 bg-transparent px-0.5 py-0.5 text-[14px] leading-[1.6] text-[#191B1F] placeholder:text-[#646A73] focus:outline-none"
              />

              {detectedQuestionUrl && (
                <div className="mt-2 flex items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#0066FF]">
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>{t.zhihuUrlDetected}</span>
                </div>
              )}

              <div className="mt-2 flex flex-col gap-2 border-t border-[#E6E8EE] pt-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    title="填入真实知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                    onClick={() => {
                      onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                      document.getElementById("dilemma-input")?.focus();
                    }}
                    className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF] disabled:opacity-40"
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    <span>粘贴一条知乎问题试试</span>
                  </button>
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
                  className="tactile-btn inline-flex min-h-9 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#0066FF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#005CE6] disabled:opacity-50 sm:w-auto"
                >
                  <span>{loadingText ? t.analyzingCta : t.analyzeCta}</span>
                  {!loadingText && (
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Slim footer row beneath composer */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={onRandomStarter}
                className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-3 py-1.5 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-40"
              >
                <Dices className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>手气不错 · 随机开一桌</span>
              </button>
              <p className="text-[11px] font-medium text-[#646A73]">
                直连知乎原帖 · 支持贴问题链接 · 可导出决策卡
              </p>
            </div>
          </div>

          {/* RIGHT 5 COLS: Authentic Light-Mode "知乎红蓝 PK · 实时交锋卡" */}
          <div className="min-w-0 lg:col-span-5">
            <div className="rounded-xl border border-[#E6ECF5] bg-[#F7F9FC] p-4">
              {/* Compact 1-row Zhihu Blue-Underline 3-Topic Tabs */}
              <div className="flex items-center justify-between gap-2 border-b border-[#E6ECF5]">
                <div
                  role="tablist"
                  aria-label="切换热门交锋议题"
                  className="flex min-w-0 items-center gap-4 sm:gap-5"
                >
                  {HERO_CLASH_TOPICS.map((topic, idx) => {
                    const isActive = idx === activeTopicIdx;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveTopicIdx(idx)}
                        className={`relative min-h-8 shrink-0 whitespace-nowrap pb-2 text-xs transition-colors ${
                          isActive
                            ? "font-semibold text-[#0066FF]"
                            : "font-medium text-[#646A73] hover:text-[#191B1F]"
                        }`}
                      >
                        <span>{topic.tabLabel}</span>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2px] rounded-t-sm bg-[#0066FF]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <span className="hidden shrink-0 pb-2 text-[11px] font-medium text-[#646A73] sm:inline">
                  红蓝交锋
                </span>
              </div>

              {/* Animated PK Clash Content */}
              <div key={activeTopic.id} className="clash-switch-fade mt-3 space-y-2.5">
                {/* Signature Zhihu Red-vs-Blue PK Tension Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                    <span className="truncate text-[#0066FF]">{activeTopic.blueLabel}</span>
                    <span className="truncate text-right text-[#F1403C]">
                      {activeTopic.redLabel}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#E6ECF5]"
                  >
                    <span
                      className="h-full bg-[#0066FF] transition-[width] duration-300"
                      style={{ width: `${blueShare}%` }}
                    />
                    <span className="w-[2px] shrink-0 bg-white" />
                    <span
                      className="h-full bg-[#F1403C] transition-[width] duration-300"
                      style={{ width: `${redShare}%` }}
                    />
                  </div>
                </div>

                {/* Mini Answer Card 1 (Blue Side) */}
                <div className="rounded-lg border border-[#EBEBEB] border-l-[3px] border-l-[#0066FF] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(18,18,18,0.04)]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-[#191B1F]">
                        {activeTopic.seatA.label}
                      </span>
                      <span className="shrink-0 rounded-[4px] bg-[#F6F7F9] px-1.5 py-0.5 text-[11px] font-medium text-[#646A73]">
                        {activeTopic.seatA.outcome}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
                      <span aria-hidden="true" className="text-[9px] leading-none">
                        ▲
                      </span>
                      <span>赞同 {activeTopic.seatA.votes}</span>
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.58] text-[#373A40]">
                    {activeTopic.seatA.quote}
                  </p>
                </div>

                {/* Centered Sharp VS Divider */}
                <div className="flex items-center gap-2" aria-hidden="true">
                  <span className="h-px flex-1 bg-[#E6ECF5]" />
                  <span className="inline-flex h-5 items-center rounded-full border border-[#E6ECF5] bg-white px-2 font-mono text-[11px] font-bold tracking-wider text-[#646A73]">
                    VS
                  </span>
                  <span className="h-px flex-1 bg-[#E6ECF5]" />
                </div>

                {/* Mini Answer Card 2 (Red/Coral Side) */}
                <div className="rounded-lg border border-[#EBEBEB] border-l-[3px] border-l-[#F1403C] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(18,18,18,0.04)]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-[#191B1F]">
                        {activeTopic.seatB.label}
                      </span>
                      <span className="shrink-0 rounded-[4px] bg-[#F6F7F9] px-1.5 py-0.5 text-[11px] font-medium text-[#646A73]">
                        {activeTopic.seatB.outcome}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#F1403C]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#F1403C]">
                      <span aria-hidden="true" className="text-[9px] leading-none">
                        ▲
                      </span>
                      <span>赞同 {activeTopic.seatB.votes}</span>
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.58] text-[#373A40]">
                    {activeTopic.seatB.quote}
                  </p>
                </div>

                {/* Bottom Dual Action Row — zero ellipsis truncation at 1440px and 375px */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenStarter(activeTopic.id, true)}
                    className="tactile-btn inline-flex min-h-9 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md bg-[#0066FF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#005CE6] disabled:opacity-50"
                  >
                    <span>0ms 围观交锋</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenStarter(activeTopic.id, true)}
                    className="tactile-btn inline-flex min-h-9 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-[#FFD6BF] bg-[#FFF6F0] px-2.5 py-2 text-xs font-medium text-[#D94E00] hover:bg-[#FFECE0] disabled:opacity-50"
                  >
                    <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>黑天鹅：{activeTopic.shockShort}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* === 2. CLEAN ZHIHU #F6F6F6 COMMUNITY 2-COLUMN FEED === */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* LEFT 8 COLS: Saved Archive + Zhihu Tabbed Starter Feed */}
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

            {/* Zhihu Feed Rows */}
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
                  : `展开其余 ${filteredStarters.length - 4} 场圆桌`}
              </button>
            )}
          </section>
        </div>

        {/* RIGHT 4 COLS: Numbered Zhihu Hot List + Compact 3-Step Guide */}
        <aside className="min-w-0 space-y-3 lg:col-span-4">
          {hotDilemmas.length > 0 && (
            <section className="rounded-lg border border-[#EBEBEB] bg-white p-4 shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#191B1F]">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#FF6A00]" />
                  <span>知乎热榜 · 值得上桌聊</span>
                </h3>
                <span className="text-[11px] text-[#646A73]">直连答主</span>
              </div>

              <div className="divide-y divide-[#F0F2F7]">
                {hotDilemmas.map((h, idx) => {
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
                })}
              </div>
            </section>
          )}

          {/* Compact 3-Step Editorial Guide */}
          <section className="rounded-lg border border-[#EBEBEB] bg-white p-4 shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            <h3 className="text-sm font-bold text-[#191B1F]">一桌怎么聊出结果 · 3 步流程</h3>
            <ol className="mt-3 space-y-3">
              {HOW_IT_WORKS_STEPS.map((step) => (
                <li key={step.num} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-6 shrink-0 items-center justify-center rounded-[4px] bg-[#0066FF]/[0.08] font-mono text-[11px] font-bold tabular-nums text-[#0066FF]">
                    {step.num}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#191B1F]">{step.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#646A73]">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
