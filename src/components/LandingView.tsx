"use client";

import { useState } from "react";
import { ArrowRight, Flame, Link2, RotateCcw } from "lucide-react";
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
 * Stage 1 homepage landing view: authentic Zhihu 2-column community layout
 * (left 8-col composer + tabbed Zhihu answer feed, right 4-col live clash card + numbered Zhihu Hot List).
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
    <div className="stage-fade-in mx-auto grid w-full max-w-[1080px] grid-cols-1 items-start gap-4 pb-4 lg:grid-cols-12">
      {/* === LEFT MAIN COLUMN (8 cols): Composer + Archive + Classic Zhihu Feed === */}
      <div className="space-y-3 lg:col-span-8">
        {activeSession && activeSession.seats.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#EBEBEB] bg-white px-5 py-3 shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            <div className="flex min-w-0 items-center gap-2.5">
              <RotateCcw className="h-4 w-4 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
              <p className="min-w-0 truncate text-xs text-[#191B1F]">
                <span className="font-semibold">发现未散场的圆桌</span>
                <span className="mx-1.5 text-[#8590A6]">·</span>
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
                className="tactile-btn min-h-8 rounded-md px-2 py-1 text-xs font-medium text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
              >
                忽略
              </button>
            </div>
          </div>
        )}

        {/* Top Card: Zhihu Roundtable Composer */}
        <section className="rounded-lg border border-[#EBEBEB] bg-white p-5 shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/kanshan/wave.gif"
              alt="刘看山"
              width={36}
              height={36}
              className="mt-0.5 h-9 w-9 shrink-0 rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] object-contain p-0.5"
            />
            <div className="min-w-0 flex-1">
              <h2 className="font-editorial text-[19px] font-bold leading-snug tracking-[-0.015em] text-[#191B1F] sm:text-[21px]">
                {t.heroTitle1}，{t.heroTitle2}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8590A6]">
                输入你的纠结或粘贴知乎链接，4 位不同结局的真实答主同桌交锋，每句可溯源原帖。
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-md border border-[#E6E8EE] bg-[#F6F7F9] px-3.5 py-2.5 transition-[border-color,background-color] focus-within:border-[#0066FF] focus-within:bg-white">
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
              className="w-full resize-none border-0 bg-transparent px-0 py-0.5 text-[14px] leading-[1.65] text-[#191B1F] placeholder:text-[#8590A6] focus:outline-none"
            />
          </div>

          {detectedQuestionUrl && (
            <div className="mt-2.5 flex items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-3 py-1.5 text-xs font-medium text-[#0066FF]">
              <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{t.zhihuUrlDetected}</span>
            </div>
          )}

          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isBusy}
                title="填入真实知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                onClick={() => {
                  onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                  document.getElementById("dilemma-input")?.focus();
                }}
                className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#0066FF] disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>粘贴一条知乎问题试试</span>
              </button>
              {loadingText ? (
                <span role="status" className="text-xs font-medium text-[#0066FF]">
                  {loadingText}
                </span>
              ) : rawInput.length > 0 ? (
                <span className="text-[11px] tabular-nums text-[#8590A6]">
                  {rawInput.length}/800
                </span>
              ) : null}
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onAnalyze()}
              className="tactile-btn inline-flex min-h-9 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#0066FF] px-4 py-2 text-sm font-medium text-white hover:bg-[#005CE6] disabled:opacity-50 sm:w-auto"
            >
              <span>{loadingText ? t.analyzingCta : t.analyzeCta}</span>
              {!loadingText && (
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              )}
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

        {/* Feed Card: Unified Zhihu Community Feed */}
        <section className="overflow-hidden rounded-lg border border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          {/* Signature Zhihu Feed Tab Bar */}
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
                  <span className="text-xs text-[#8590A6]">4 位真实过来人 · 0ms 秒开</span>
                  <span aria-hidden="true" className="text-xs text-[#DCDFE6]">
                    ·
                  </span>
                  <span className="text-xs text-[#8590A6]">{item.tag}</span>
                </div>
              </button>
            ))}
          </div>

          {canCollapseStarters && (
            <button
              type="button"
              aria-expanded={showAllStarters}
              onClick={() => setShowAllStarters((prev) => !prev)}
              className="block w-full border-t border-[#F0F2F7] py-3 text-center text-xs font-medium text-[#8590A6] transition-colors hover:bg-[#FAFBFD] hover:text-[#0066FF]"
            >
              {showAllStarters
                ? "收起部分圆桌"
                : `展开其余 ${filteredStarters.length - 4} 场圆桌`}
            </button>
          )}
        </section>
      </div>

      {/* === RIGHT SIDEBAR (4 cols): Live Clash Card + Numbered Zhihu Hot List === */}
      <aside className="space-y-3 lg:col-span-4">
        {/* Card 1: Zhihu Roundtable Live Clash Showcase */}
        <section className="overflow-hidden rounded-lg border border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onOpenStarter("ky-vs-work", true)}
            className="tactile-btn group block w-full text-left disabled:opacity-50"
          >
            {/* Signature Zhihu Blue Top Accent Band */}
            <div className="bg-gradient-to-r from-[#0066FF] to-[#1D7AFF] px-4 py-3 text-white">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-white/90">
                <span>圆桌实录 · 正在交锋</span>
                <span className="inline-flex items-center gap-0.5 group-hover:underline">
                  <span>点击 0ms 围观</span>
                  <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
                </span>
              </div>
              <p className="mt-1 text-sm font-bold text-white">考研、工作还是考公？</p>
            </div>

            <div className="space-y-3 p-4">
              {/* Quote 1 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#191B1F]">二战逆袭大厂</span>
                  <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
                    <span aria-hidden="true" className="text-[9px] leading-none">
                      ▲
                    </span>
                    <span>135</span>
                  </span>
                </div>
                <p className="text-[13px] leading-[1.6] text-[#373A40]">
                  “我二战没上岸，社招跳槽才拿了大厂 50 万 offer。前提是社招得攒出能打的经历，不是一毕业硬冲。”
                </p>
              </div>

              {/* VS Divider */}
              <div className="flex items-center gap-2.5" aria-hidden="true">
                <span className="h-px flex-1 bg-[#F0F2F7]" />
                <span className="font-mono text-[11px] font-semibold tracking-widest text-[#8590A6]">
                  VS
                </span>
                <span className="h-px flex-1 bg-[#F0F2F7]" />
              </div>

              {/* Quote 2 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#191B1F]">考公三年未果</span>
                  <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
                    <span aria-hidden="true" className="text-[9px] leading-none">
                      ▲
                    </span>
                    <span>27</span>
                  </span>
                </div>
                <p className="text-[13px] leading-[1.6] text-[#373A40]">
                  “可你漏了最狠的一刀——应届生身份是有保质期的。三年一过，最怕的不是选错，是拖到哪条路都关门。”
                </p>
              </div>

              {/* Reality Shock Callout */}
              <div className="flex items-start gap-1.5 rounded-md bg-[#F6F7F9] px-3 py-2 text-xs leading-relaxed text-[#646A73]">
                <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6A00]" strokeWidth={1.9} aria-hidden="true" />
                <span>压力沙盘：砸入「二战落榜且无应届身份」，5 秒看 4 位过来人亮明退路与硬伤</span>
              </div>
            </div>
          </button>
        </section>

        {/* Card 2: Authentic Numbered Zhihu Hot List */}
        {hotDilemmas.length > 0 && (
          <section className="rounded-lg border border-[#EBEBEB] bg-white p-4 shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#191B1F]">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#FF6A00]" />
                <span>知乎热榜 · 值得上桌聊</span>
              </h3>
              <span className="text-[11px] text-[#8590A6]">直连答主</span>
            </div>

            <div className="divide-y divide-[#F0F2F7]">
              {hotDilemmas.map((h, idx) => {
                const isDebateHot = h.kind === "debate";
                const rankClass = HOT_RANK_COLOR[idx] ?? "text-[#8590A6]";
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
                      <span className="mt-1 inline-block text-[11px] text-[#8590A6]">
                        {isDebateHot ? "观点圆桌 · 原题答主入座" : "热门抉择 · 过来人权衡"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}
