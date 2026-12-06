"use client";

import { useState } from "react";
import { ArrowRight, ArrowUpRight, Flame, Link2, RotateCcw } from "lucide-react";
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

const SAMPLE_ZHIHU_QUESTION_INPUT =
  "计算机考研还是直接工作？我也在纠结这个问题 https://www.zhihu.com/question/272058469";

const CATEGORIES: Array<{ key: CategoryFilter; label: string }> = [
  { key: "ALL", label: "全部" },
  { key: "升学深造", label: "升学深造" },
  { key: "求职职场", label: "求职职场" },
  { key: "湾区与生活", label: "湾区与生活" },
];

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
 * Stage 1 homepage landing view: asymmetric 2-column gallery editorial hero
 * (focused composer left + clickable real-Zhihu clash preview right),
 * compact 4-column starter strip, saved archive, and 2-column Zhihu hot list.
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

  const canCollapseStarters = categoryFilter === "ALL" && filteredStarters.length > 4;
  const visibleStarters =
    canCollapseStarters && !showAllStarters ? filteredStarters.slice(0, 4) : filteredStarters;

  return (
    <div className="stage-fade-in mx-auto w-full max-w-6xl space-y-8 pt-2 pb-4 sm:pt-4">
      {/* Asymmetric 2-Column Editorial Hero */}
      <section className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left Column: Thesis + Focused Composer */}
        <div className="space-y-5 lg:col-span-6">
          {activeSession && activeSession.seats.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#F4F4F2] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
                <p className="min-w-0 truncate text-xs text-[#111111]">
                  <span className="font-semibold">未散场圆桌</span>
                  <span className="mx-1 text-[#71717A]">·</span>
                  <span className="text-[#52525B]">「{activeSession.breakdown.summary}」</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onResumeActiveSession}
                  className="tactile-btn min-h-8 rounded-lg bg-[#111111] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
                >
                  继续聊
                </button>
                <button
                  type="button"
                  onClick={onClearActiveSession}
                  className="tactile-btn min-h-8 rounded-lg px-2 py-1 text-xs font-medium text-[#52525B] hover:bg-[#E5E5E2]/70 hover:text-[#111111]"
                >
                  忽略
                </button>
              </div>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold tracking-wide text-[#1763e8]">
              知乎真实过来人 · 4 席圆桌交锋
            </p>
            <h2 className="font-editorial mt-2 text-[32px] font-bold leading-[1.16] tracking-[-0.03em] text-[#0A0A0A] sm:text-[40px]">
              <span className="block">{t.heroTitle1}</span>
              <span className="block">{t.heroTitle2}</span>
            </h2>
            <p className="mt-3 text-[14px] leading-relaxed text-[#52525B]">
              输入你的纠结或粘贴知乎链接，刘看山请出 4 位不同结局的真实答主同桌交锋，每句可溯源原帖。
            </p>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-[0_4px_24px_-6px_rgba(0,0,0,0.08)] ring-1 ring-black/[0.09] transition-[box-shadow,ring-color] focus-within:shadow-[0_6px_28px_-6px_rgba(23,99,232,0.16)] focus-within:ring-2 focus-within:ring-[#1763e8]/30">
            <label htmlFor="dilemma-input" className="sr-only">
              {t.inputLabel}
            </label>
            <textarea
              id="dilemma-input"
              rows={3}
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
              className="w-full resize-none border-0 bg-transparent px-0 py-0.5 text-[15px] leading-[1.65] text-[#111111] placeholder:text-[#71717A] focus:outline-none"
            />

            {detectedQuestionUrl && (
              <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-[#EFF6FF] px-3 py-1.5 text-xs font-medium text-[#1763e8]">
                <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>{t.zhihuUrlDetected}</span>
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  title="填入真实知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                  onClick={() => {
                    onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                    document.getElementById("dilemma-input")?.focus();
                  }}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111] disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>试试粘贴真实知乎问题</span>
                </button>
                {loadingText ? (
                  <span role="status" className="text-xs font-medium text-[#1763e8]">
                    {loadingText}
                  </span>
                ) : rawInput.length > 0 ? (
                  <span className="text-[11px] tabular-nums text-[#71717A]">
                    {rawInput.length}/800
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAnalyze()}
                className="tactile-btn inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1763e8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1354c7] disabled:opacity-50 sm:w-auto"
              >
                <span>{loadingText ? t.analyzingCta : t.analyzeCta}</span>
                {!loadingText && (
                  <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Clickable Live Editorial Clash Showcase Card */}
        <div className="lg:col-span-6">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onOpenStarter("ky-vs-work", true)}
            className="tactile-btn group block w-full rounded-2xl border border-[#E5E5E2] bg-white p-5 text-left shadow-[0_8px_32px_-14px_rgba(0,0,0,0.08)] transition-[border-color,box-shadow] hover:border-[#111111]/30 hover:shadow-[0_12px_36px_-14px_rgba(0,0,0,0.12)] disabled:opacity-50"
          >
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFEC] pb-3.5">
              <div className="flex min-w-0 items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/kanshan/wave.gif"
                  alt="刘看山主持"
                  width={24}
                  height={24}
                  className="h-6 w-6 shrink-0 rounded-full bg-[#FAFAFA] object-contain p-0.5 ring-1 ring-black/10"
                />
                <span className="truncate text-xs font-semibold text-[#111111]">
                  真实原帖交锋预览 · 考研、工作还是考公？
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1763e8] group-hover:underline">
                <span>0ms 进场围观</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
              </span>
            </div>

            {/* Contrasting Real Zhihu Quotes */}
            <div className="mt-4 space-y-3.5">
              {/* Seat 1 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-xs font-bold text-[#1D4ED8]"
                    >
                      逆
                    </span>
                    <span className="text-xs font-semibold text-[#111111]">二战逆袭大厂</span>
                  </div>
                  <span className="font-mono text-[11px] font-medium tabular-nums text-[#71717A]">
                    [来源 · 135赞]
                  </span>
                </div>
                <p className="pl-8 text-[13.5px] leading-[1.62] text-[#27272A]">
                  “我二战没上岸，社招跳槽才拿了大厂 50 万 offer。前提是社招得攒出能打的经历，不是一毕业硬冲。”
                </p>
              </div>

              {/* VS Divider */}
              <div className="flex items-center gap-3" aria-hidden="true">
                <span className="h-px flex-1 bg-[#EFEFEC]" />
                <span className="font-mono text-[11px] font-semibold tracking-widest text-[#71717A]">
                  VS
                </span>
                <span className="h-px flex-1 bg-[#EFEFEC]" />
              </div>

              {/* Seat 2 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] text-xs font-bold text-[#6D28D9]"
                    >
                      考
                    </span>
                    <span className="text-xs font-semibold text-[#111111]">考公三年未果</span>
                  </div>
                  <span className="font-mono text-[11px] font-medium tabular-nums text-[#71717A]">
                    [来源 · 27赞]
                  </span>
                </div>
                <p className="pl-8 text-[13.5px] leading-[1.62] text-[#27272A]">
                  “可你漏了最狠的一刀——应届生身份是有保质期的。三年一过，最怕的不是选错，是拖到哪条路都关门。”
                </p>
              </div>
            </div>

            {/* Bottom Reality Shock Hook Strip */}
            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-[#F7F7F5] px-3.5 py-2.5 text-xs text-[#3F3F46]">
              <span className="inline-flex min-w-0 items-center gap-1.5 leading-snug">
                <Flame className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.9} aria-hidden="true" />
                <span>
                  压力沙盘：砸入「二战落榜且无应届身份」，5 秒看 4 位过来人亮明退路与硬伤
                </span>
              </span>
            </div>
          </button>
        </div>
      </section>

      <ArchiveSection
        items={savedHistory}
        title={t.archiveTitle}
        onOpenCard={onOpenSavedCard}
        onDelete={onDeleteSavedCard}
        onCheckIn={onCheckInSavedCard}
      />

      {/* Compact 4-Column Desktop Starter Strip */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-semibold text-[#52525B]">{t.startersTitle}</h3>
            {canCollapseStarters && (
              <button
                type="button"
                aria-expanded={showAllStarters}
                onClick={() => setShowAllStarters((prev) => !prev)}
                className="tactile-btn min-h-8 rounded-lg px-2 py-1 text-xs font-medium text-[#1763e8] hover:bg-[#EFF6FF]"
              >
                {showAllStarters ? "收起部分议题" : `展开全部 ${filteredStarters.length} 场`}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                aria-pressed={categoryFilter === cat.key}
                onClick={() => onChangeCategoryFilter(cat.key)}
                className={`tactile-btn min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  categoryFilter === cat.key
                    ? "bg-[#111111] text-white"
                    : "text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visibleStarters.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={isBusy}
              onClick={() => onOpenStarter(item.id, true)}
              className="tactile-btn group flex flex-col justify-between rounded-xl border border-[#E5E5E2] bg-white p-3.5 text-left transition-[border-color,box-shadow] hover:border-[#111111]/35 hover:shadow-[0_4px_12px_-6px_rgba(0,0,0,0.08)] disabled:opacity-40"
            >
              <div>
                <p className="text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-[#111111] group-hover:text-[#1763e8]">
                  {item.title}
                </p>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#52525B]">
                  {item.prompt}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Compact 2-Column Monochrome Zhihu Hot List */}
      {hotDilemmas.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#52525B]">今日知乎热榜</h3>
            <span className="text-[11px] text-[#71717A]">点击直连原问题答主入座</span>
          </div>
          <div className="grid grid-cols-1 gap-x-8 border-t border-[#EFEFEC] md:grid-cols-2">
            {hotDilemmas.map((h, idx) => {
              const isDebateHot = h.kind === "debate";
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
                  className="tactile-btn group flex min-h-10 w-full items-center justify-between gap-3 border-b border-[#EFEFEC] px-1.5 py-2.5 text-left transition-colors hover:bg-[#F4F4F2]/75 disabled:opacity-40"
                >
                  <div className="flex min-w-0 items-baseline gap-2.5">
                    <span className="shrink-0 font-mono text-[11px] font-medium text-[#71717A]">
                      {isDebateHot ? "观点" : "抉择"}
                    </span>
                    <span className="line-clamp-1 text-[13px] font-medium leading-snug text-[#27272A] group-hover:text-[#111111]">
                      {h.title}
                    </span>
                  </div>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-[#71717A] transition-colors group-hover:text-[#111111]"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
