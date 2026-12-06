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
  title: string;
  shockLabel: string;
  seatA: {
    label: string;
    stance: string;
    votes: number;
    quote: string;
  };
  seatB: {
    label: string;
    stance: string;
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
    tabLabel: "考研/工作/考公",
    title: "双非计算机大三：考研、工作还是考公？",
    shockLabel: "二战落榜且应届身份过期",
    seatA: {
      label: "二战逆袭大厂",
      stance: "考研翻身 · 进大厂",
      votes: 135,
      quote:
        "“社招跳槽拿了几家大厂 offer，总包 50 万左右，已经完全释怀当年没考上研的遗憾了，上了研校招也未必拿到。”",
    },
    seatB: {
      label: "考公三年未果",
      stance: "听家考公 · 仍待业",
      votes: 27,
      quote:
        "“表妹专升本考公考编三年至今未上岸——三年应届生身份耗完后，最怕的不是慢一点，而是哪条路都难回头。”",
    },
  },
  {
    id: "bigtech-vs-soe",
    tabLabel: "大厂 vs 国企",
    title: "大厂高薪加班 vs 国企低薪稳定",
    shockLabel: "入职半年部门裁撤缩编",
    seatA: {
      label: "后悔进国企",
      stance: "选国企 · 内耗想逃",
      votes: 799,
      quote:
        "“想在温室里用不多的想法和激情实现工作的正面意义，却在一件件没有结果和落地的专项工作中燃烧殆尽。”",
    },
    seatB: {
      label: "跳槽后悔者",
      stance: "选大厂 · 后悔跳槽",
      votes: 205,
      quote:
        "“以前在垄断国企工作数年，在职时一个个都在吐槽，真正离职后就没几个不后悔的，还有托关系又回来的。”",
    },
  },
  {
    id: "sz-vs-hometown",
    tabLabel: "留深圳 vs 回二线",
    title: "深圳工作三年：留湾区还是回二线省会？",
    shockLabel: "二线薪资腰斩且岗位锐减",
    seatA: {
      label: "卖房回济南",
      stance: "离开深圳 · 不后悔",
      votes: 207,
      quote:
        "“在深圳待了 13 年，前几天回去卖掉了攒了小半辈子的房子。落户济南满 2 年，再坐上深圳 5 号线，心里已经很笃定。”",
    },
    seatB: {
      label: "深郑往返者",
      stance: "回省会 · 三年后返深",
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
 * 1) Full-width deep-sapphire "Zhihu Night Roundtable" Hero Stage (composer + interactive 3-topic clash theater)
 * 2) Clean 2-column Zhihu community feed (left 8-col archive + tabbed starter feed, right 4-col Hot List + 3-step guide)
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

      {/* === 1. FULL-WIDTH "ZHIHU NIGHT ROUNDTABLE" HERO STAGE CARD === */}
      <section
        aria-label="纠结圆桌主舞台"
        className="hero-stage-surface relative overflow-hidden rounded-2xl border border-[#1E3A8A]/45 p-5 shadow-[0_20px_50px_-24px_rgba(7,20,46,0.68)] sm:p-7"
      >
        {/* Subtle decorative concentric 4-seat roundtable rings */}
        <svg
          aria-hidden="true"
          viewBox="0 0 420 420"
          fill="none"
          className="pointer-events-none absolute -top-24 -right-24 h-[420px] w-[420px] opacity-[0.14]"
        >
          <circle cx="210" cy="210" r="185" stroke="#BAE6FD" strokeWidth="1" strokeDasharray="4 6" />
          <circle cx="210" cy="210" r="136" stroke="#FFFFFF" strokeWidth="1" />
          <circle cx="210" cy="210" r="88" stroke="#7DD3FC" strokeWidth="1" />
          <circle cx="210" cy="74" r="5" fill="#7DD3FC" />
          <circle cx="346" cy="210" r="5" fill="#FFFFFF" />
          <circle cx="210" cy="346" r="5" fill="#7DD3FC" />
          <circle cx="74" cy="210" r="5" fill="#FFFFFF" />
        </svg>

        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-12">
          {/* LEFT 7 COLS: Editorial Hook + Floating Pure-White Command Composer */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[11px] font-medium text-[#E0F2FE]">
              <span
                aria-hidden="true"
                className="hero-live-dot h-2 w-2 shrink-0 rounded-full bg-emerald-400"
              />
              <span className="truncate">知乎实时答主圆桌 · 4 席同桌交锋 · 逐句溯源原帖</span>
            </div>

            <div>
              <h2 className="font-editorial text-[26px] font-extrabold leading-[1.22] tracking-[-0.02em] text-white sm:text-[32px]">
                <span className="block">{t.heroTitle1}</span>
                <span className="block">
                  请 4 位知乎过来人
                  <span className="text-[#7DD3FC]">同桌当面吵给你看</span>
                </span>
              </h2>
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-white/80">
                告别冷冰冰的 AI 摘要——真实答主围桌对线、砸入黑天鹅变量压测，5 分钟带走逐句可溯源的个人决策卡。
              </p>
            </div>

            {/* Elevated Pure-White Command Composer */}
            <div className="rounded-xl bg-white p-3 shadow-[0_14px_38px_rgba(3,10,28,0.36)] ring-1 ring-white/20">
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
                className="w-full resize-none border-0 bg-transparent px-1 py-0.5 text-[14px] leading-[1.6] text-[#191B1F] placeholder:text-[#646A73] focus:outline-none"
              />

              {detectedQuestionUrl && (
                <div className="mt-2 flex items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-1.5 text-xs font-medium text-[#0066FF]">
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>{t.zhihuUrlDetected}</span>
                </div>
              )}

              <div className="mt-2 flex flex-col gap-2 border-t border-[#F0F2F7] pt-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    title="填入真实知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                    onClick={() => {
                      onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                      document.getElementById("dilemma-input")?.focus();
                    }}
                    className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF] disabled:opacity-40"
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

            {/* Secondary Action + Trust Row on Sapphire Stage */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={onRandomStarter}
                className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-40"
              >
                <Dices className="h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" strokeWidth={1.9} aria-hidden="true" />
                <span>手气不错 · 随机开一桌</span>
              </button>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-white/80">
                <span>直连知乎原帖</span>
                <span aria-hidden="true" className="text-white/40">
                  ·
                </span>
                <span>4 席不同结局</span>
                <span aria-hidden="true" className="text-white/40">
                  ·
                </span>
                <span>可导出决策卡</span>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: Interactive 3-Topic Live Clash Theater */}
          <div className="min-w-0 lg:col-span-5">
            <div className="rounded-xl border border-white/15 bg-white/[0.08] p-4 backdrop-blur-md">
              {/* Interactive 3-Topic Switcher Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-[#BAE6FD]">
                  此刻桌边正在交锋
                </span>
                <div
                  role="tablist"
                  aria-label="切换热门交锋议题"
                  className="flex flex-wrap items-center gap-1"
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
                        className={`tactile-btn min-h-8 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          isActive
                            ? "bg-white font-semibold text-[#0B2252] shadow-xs"
                            : "bg-white/[0.08] text-white/80 hover:bg-white/15 hover:text-white"
                        }`}
                      >
                        {topic.tabLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Animated Clash Preview Content */}
              <div key={activeTopic.id} className="clash-switch-fade mt-3 space-y-2.5">
                {/* Liu Kanshan Host Row */}
                <div className="flex items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/kanshan/wave.gif"
                    alt="刘看山主持"
                    width={38}
                    height={38}
                    className="h-[38px] w-[38px] shrink-0 rounded-full bg-white/95 object-contain p-0.5 ring-2 ring-white/30"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-[#7DD3FC]">刘看山主持</span>
                      <span className="rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-medium text-white/90">
                        4 席原帖包
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-bold text-white">
                      {activeTopic.title}
                    </p>
                  </div>
                </div>

                {/* Seat A Quote Bubble */}
                <div className="rounded-lg border border-white/12 bg-[#07142E]/45 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white">
                        {activeTopic.seatA.label}
                      </span>
                      <span className="shrink-0 rounded bg-[#38BDF8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#BAE6FD]">
                        {activeTopic.seatA.stance}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#0066FF]/40 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#E0F2FE]">
                      <span aria-hidden="true" className="text-[9px] leading-none">
                        ▲
                      </span>
                      <span>{activeTopic.seatA.votes}</span>
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.58] text-white/90">
                    {activeTopic.seatA.quote}
                  </p>
                </div>

                {/* Glowing VS Divider */}
                <div className="flex items-center gap-2.5" aria-hidden="true">
                  <span className="h-px flex-1 bg-white/15" />
                  <span className="font-mono text-[11px] font-bold tracking-widest text-[#7DD3FC]">
                    VS
                  </span>
                  <span className="h-px flex-1 bg-white/15" />
                </div>

                {/* Seat B Quote Bubble */}
                <div className="rounded-lg border border-white/12 bg-[#07142E]/45 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white">
                        {activeTopic.seatB.label}
                      </span>
                      <span className="shrink-0 rounded bg-[#F59E0B]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#FDE68A]">
                        {activeTopic.seatB.stance}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#0066FF]/40 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#E0F2FE]">
                      <span aria-hidden="true" className="text-[9px] leading-none">
                        ▲
                      </span>
                      <span>{activeTopic.seatB.votes}</span>
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.58] text-white/90">
                    {activeTopic.seatB.quote}
                  </p>
                </div>

                {/* High-Voltage Dual CTA Row */}
                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-[auto_minmax(0,1fr)]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenStarter(activeTopic.id, true)}
                    className="tactile-btn inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#0B2252] hover:bg-[#EFF6FF] disabled:opacity-50"
                  >
                    <span>0ms 围观这场交锋</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    title={`砸入黑天鹅变数：${activeTopic.shockLabel}`}
                    onClick={() => onOpenStarter(activeTopic.id, true)}
                    className="tactile-btn inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-[#FF9F43]/40 bg-[#FF6A00]/20 px-2.5 py-2 text-xs font-medium text-[#FFD8B0] hover:bg-[#FF6A00]/35 disabled:opacity-50"
                  >
                    <Flame className="h-3.5 w-3.5 shrink-0 text-[#FFB76B]" strokeWidth={2} aria-hidden="true" />
                    <span className="truncate">黑天鹅：{activeTopic.shockLabel}</span>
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
              className="no-scrollbar flex items-center gap-6 overflow-x-auto border-b border-[#F0F2F7] px-5"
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
                  className="group block w-full cursor-pointer px-5 py-4 text-left transition-colors hover:bg-[#FAFBFD] disabled:cursor-not-allowed disabled:opacity-40"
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
