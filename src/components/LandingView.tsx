"use client";

import { useState } from "react";
import { ArrowRight, ArrowUpRight, Link2, RotateCcw } from "lucide-react";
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
 * Stage 1 homepage landing view: crisp gallery alabaster centered composer,
 * 4 borderless hover starter tiles (expandable to 8), saved archive,
 * and monochrome hairline-divided Zhihu hot-topic rows.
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
    <div className="stage-fade-in mx-auto w-full max-w-[740px] space-y-6 pt-2 pb-4 sm:pt-5">
      {activeSession && activeSession.seats.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F4F4F2] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <RotateCcw className="h-4 w-4 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#111111]">
                上次未散场的圆桌 · 已聊{" "}
                <span className="tabular-nums">{activeSession.turns.length}</span> 条
              </p>
              <p className="truncate text-xs text-[#52525B]">
                「{activeSession.breakdown.summary}」
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onResumeActiveSession}
              className="tactile-btn min-h-8 rounded-lg bg-[#111111] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
            >
              继续本场
            </button>
            <button
              type="button"
              onClick={onClearActiveSession}
              className="tactile-btn min-h-8 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#E5E5E2]/70 hover:text-[#111111]"
            >
              忽略
            </button>
          </div>
        </div>
      )}

      {/* Centered Gallery Editorial Composer Hero */}
      <section className="space-y-4">
        <div className="text-center">
          <h2 className="font-editorial text-balance text-[28px] font-semibold leading-[1.22] tracking-[-0.03em] text-[#111111] sm:text-[36px]">
            {t.heroTitle1}
            {t.heroTitle2}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#52525B]">
            基于知乎真实经历，4 席对立交锋，逐句可溯源原帖。
          </p>
        </div>

        <div className="rounded-2xl bg-white px-5 pt-4 pb-3.5 shadow-[0_2px_16px_-4px_rgba(0,0,0,0.08)] ring-1 ring-black/[0.08] transition-[box-shadow,ring-color] focus-within:shadow-[0_4px_24px_-6px_rgba(23,99,232,0.16)] focus-within:ring-2 focus-within:ring-[#1763e8]/30">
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
            className="w-full resize-none border-0 bg-transparent px-0 py-1 text-[15px] leading-[1.65] text-[#111111] placeholder:text-[#71717A] focus:outline-none"
          />

          {detectedQuestionUrl && (
            <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-[#EFF6FF] px-3 py-1.5 text-xs font-medium text-[#1763e8]">
              <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{t.zhihuUrlDetected}</span>
            </div>
          )}

          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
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
      </section>

      <ArchiveSection
        items={savedHistory}
        title={t.archiveTitle}
        onOpenCard={onOpenSavedCard}
        onDelete={onDeleteSavedCard}
        onCheckIn={onCheckInSavedCard}
      />

      {/* Curated One-Click Starter Tiles (borderless flat #F4F4F2 hover tiles) */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-[#71717A]">{t.startersTitle}</h3>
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

        <div className="grid gap-2.5 sm:grid-cols-2">
          {visibleStarters.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={isBusy}
              onClick={() => onOpenStarter(item.id, true)}
              className="tactile-btn group rounded-xl bg-[#F4F4F2]/85 px-4 py-3 text-left transition-colors hover:bg-[#ECECE8] disabled:opacity-40"
            >
              <p className="text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-[#111111]">
                {item.title}
              </p>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#52525B]">
                {item.prompt}
              </p>
            </button>
          ))}
        </div>

        {canCollapseStarters && (
          <div className="flex justify-center pt-0.5">
            <button
              type="button"
              aria-expanded={showAllStarters}
              onClick={() => setShowAllStarters((prev) => !prev)}
              className="tactile-btn min-h-8 rounded-lg px-3 py-1 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
            >
              {showAllStarters
                ? "收起部分议题"
                : `展开更多 ${filteredStarters.length - 4} 场议题`}
            </button>
          </div>
        )}
      </section>

      {/* Ultra-Clean Monochrome Typographic Zhihu Hot Topics */}
      {hotDilemmas.length > 0 && (
        <section className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-medium text-[#71717A]">今日知乎热榜</h3>
            <span className="text-[11px] text-[#71717A]">直连原问题答主入座</span>
          </div>
          <div className="divide-y divide-[#EFEFEC] border-t border-[#EFEFEC]">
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
                  className="tactile-btn group flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[#F4F4F2]/80 disabled:opacity-40"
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
