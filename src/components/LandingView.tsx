"use client";

import {
  ArrowRight,
  Link2,
  MessageSquare,
  RotateCcw,
  Scale,
  Shuffle,
  Zap,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { StarterDilemmaMeta } from "@/lib/roundtable/presets";
import type { ActiveRoundtableSession } from "@/lib/roundtable/session";
import type { DecisionCard, SavedRoundtableRecord } from "@/lib/roundtable/types";
import { ArchiveSection } from "./ArchiveSection";
import { KanshanHost, type KanshanMood } from "./KanshanHost";
import { SalonAmbientHero } from "./SalonAmbientHero";
import { StagePreviewCard } from "./StagePreviewCard";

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
  { key: "ALL", label: "全部 (8)" },
  { key: "升学深造", label: "升学深造" },
  { key: "求职职场", label: "求职职场" },
  { key: "湾区与生活", label: "湾区与生活" },
];

const CATEGORY_TAG_TONE: Record<StarterDilemmaMeta["category"], string> = {
  升学深造: "border-blue-200/80 bg-blue-50/85 text-blue-800",
  求职职场: "border-amber-200/85 bg-amber-50/90 text-amber-900",
  湾区与生活: "border-emerald-200/85 bg-emerald-50/85 text-emerald-800",
};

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
 * Stage 1 homepage landing view: active-session resume banner, hero input + preview stage,
 * editorial capability showcase, saved archive, 8 categorized presets, and stratified Zhihu hot list.
 */
export function LandingView({
  kanshanMood,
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
  return (
    <div className="stage-fade-in space-y-7">
      {activeSession && activeSession.seats.length > 0 && (
        <div className="salon-card-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c6d8f8] bg-gradient-to-r from-[#eaf2ff]/85 via-[#fffdf9] to-[#faf7f2] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1763e8] text-white shadow-2xs">
              <RotateCcw className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#1c1917]">
                发现上次未散场的圆桌 · 已聊{" "}
                <span className="tabular-nums text-[#1763e8]">{activeSession.turns.length}</span> 条
              </p>
              <p className="truncate text-xs text-[#6c655d]">
                「{activeSession.breakdown.summary}」
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onResumeActiveSession}
              className="tactile-btn min-h-8 rounded-lg bg-[#1763e8] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#1354c7] disabled:opacity-40"
            >
              一键续聊
            </button>
            <button
              type="button"
              onClick={onClearActiveSession}
              className="tactile-btn min-h-8 rounded-lg border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1.5 text-xs font-medium text-[#6c655d] hover:border-[#c89d66] hover:bg-white"
            >
              忽略
            </button>
          </div>
        </div>
      )}

      <section className="grid items-center gap-6 lg:grid-cols-12">
        <div className="space-y-3.5 lg:col-span-7">
          <div>
            <h2 className="font-editorial text-[32px] font-bold leading-[1.16] tracking-[-0.02em] text-[#1c1917] sm:text-[42px]">
              {t.heroTitle1}
              <span className="relative inline-block text-[#1763e8]">
                {t.heroTitle2}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0.5 -z-10 h-2.5 rounded-full bg-[#1763e8]/15"
                />
              </span>
            </h2>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#8b5e2b]">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                知乎真实经历
              </span>
              <span aria-hidden="true" className="text-[#c89d66]">
                ·
              </span>
              <span>4 席对立交锋</span>
              <span aria-hidden="true" className="text-[#c89d66]">
                ·
              </span>
              <span>逐句可溯源</span>
            </p>
          </div>

          <KanshanHost
            mood={kanshanMood}
            compact
            message="说出你的纠结，或直接贴一条知乎问题链接。我会把真正走过每条路的过来人请到圆桌前，陪你交锋权衡，最后还能拆开附带真实知乎原话的「过来人时间胶囊」。"
          />

          <div className="salon-desk-card relative overflow-hidden rounded-3xl border border-[#d4b88f]/90 bg-[#fffdf9] p-5 transition-[border-color,box-shadow] focus-within:border-[#1763e8]/65 focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_18px_48px_-24px_rgba(23,99,232,0.22)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="dilemma-input"
                className="block text-sm font-bold text-[#1c1917]"
              >
                {t.inputLabel}
              </label>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#c6d8f8]/85 bg-[#eaf2ff]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#1763e8]">
                <Link2 className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>{t.zhihuUrlHint}</span>
              </span>
            </div>
            <textarea
              id="dilemma-input"
              rows={4}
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
              className="mt-2.5 w-full resize-none rounded-2xl border border-[#dfd2be] bg-[#faf7f2] p-4 text-sm leading-[1.6] text-[#1c1917] placeholder:text-[#8c847a] transition-[border-color,background-color,box-shadow] focus:border-[#1763e8]/75 focus:bg-white focus:ring-2 focus:ring-[#1763e8]/15"
            />
            <div className="mt-1.5 flex items-center justify-end text-[11px] tabular-nums text-[#8c847a]">
              {loadingText ? (
                <span role="status" className="font-medium text-[#1763e8]">
                  {loadingText}
                </span>
              ) : (
                <span>
                  {t.shortcutHint} · {rawInput.length}/800
                </span>
              )}
            </div>
            {detectedQuestionUrl && (
              <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-[#c6d8f8] bg-[#eaf2ff]/80 px-3 py-1.5 text-xs font-medium text-[#1763e8]">
                <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>{t.zhihuUrlDetected}</span>
              </div>
            )}
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  title="示例知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                  onClick={() => {
                    onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                    document.getElementById("dilemma-input")?.focus();
                  }}
                  className="tactile-btn inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#c6d8f8] bg-[#eaf2ff]/70 px-3 py-1 text-xs font-semibold text-[#1763e8] hover:bg-[#dce9ff] disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>试用真实知乎问题</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRandomStarter}
                  className="tactile-btn inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-3 py-1 text-xs font-semibold text-[#292524] hover:border-[#c89d66] hover:bg-white disabled:opacity-40"
                >
                  <Shuffle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>随机秒开一桌</span>
                </button>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAnalyze()}
                className="tactile-btn inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1763e8] px-5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_-8px_rgba(23,99,232,0.58)] hover:bg-[#1354c7] disabled:opacity-50 sm:w-auto"
              >
                <span>{loadingText ? t.analyzingCta : t.analyzeCta}</span>
                {!loadingText && (
                  <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <StagePreviewCard kanshanMood={kanshanMood} />
        </div>
      </section>

      <SalonAmbientHero
        disabled={isBusy}
        onTryZhihuUrl={() => {
          onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
          document.getElementById("dilemma-input")?.focus();
        }}
        onTryRandom={onRandomStarter}
      />

      <ArchiveSection
        items={savedHistory}
        title={t.archiveTitle}
        onOpenCard={onOpenSavedCard}
        onDelete={onDeleteSavedCard}
        onCheckIn={onCheckInSavedCard}
      />

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#c89d66]" />
            <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[#6c655d]">
              {t.startersTitle}
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                aria-pressed={categoryFilter === cat.key}
                onClick={() => onChangeCategoryFilter(cat.key)}
                className={`tactile-btn min-h-8 rounded-full px-3 py-1 text-xs font-medium tabular-nums ${
                  categoryFilter === cat.key
                    ? "bg-[#1c1917] text-[#fbf7ef]"
                    : "border border-[#dfd2be] bg-[#fffdf9] text-[#6c655d] hover:border-[#c89d66] hover:bg-white hover:text-[#1c1917]"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filteredStarters.map((item) => (
            <article
              key={item.id}
              className="salon-hover-lift salon-card-subtle group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#dfd2be]/90 bg-[#fffdf9] p-4 hover:border-[#c89d66] hover:bg-white hover:shadow-[0_14px_30px_-18px_rgba(84,53,21,0.28)]"
            >
              <div>
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    CATEGORY_TAG_TONE[item.category] ?? "border-[#dfd2be] bg-[#faf7f2] text-[#6c655d]"
                  }`}
                >
                  {item.tag}
                </span>
                <p className="mt-2.5 text-sm font-bold leading-[1.38] tracking-[-0.01em] text-[#1c1917]">
                  {item.title}
                </p>
                <p className="mt-1.5 line-clamp-2 text-xs leading-[1.55] text-[#6c655d]">
                  {item.prompt}
                </p>
              </div>
              <div className="mt-3.5 flex items-center gap-2 border-t border-[#ebe1d0] pt-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onOpenStarter(item.id, true)}
                  className="tactile-btn inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-[#1c1917] px-2.5 py-1.5 text-xs font-semibold text-[#fbf7ef] hover:bg-[#1763e8] hover:text-white disabled:opacity-40"
                >
                  <Zap className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>{t.instantJoin}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onOpenStarter(item.id, false)}
                  className="tactile-btn min-h-9 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#6c655d] hover:bg-[#f4ece0]/80 hover:text-[#1c1917] disabled:opacity-40"
                >
                  {t.viewAgenda}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {hotDilemmas.length > 0 && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1763e8]" />
              <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[#6c655d]">
                今日知乎热榜 · 直连原问题答主入座
              </h3>
            </div>
            <span className="text-[11px] text-[#8c847a]">
              自动区分个人抉择与公共观点交锋
            </span>
          </div>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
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
                  className="tactile-btn salon-hover-lift salon-card-subtle flex items-start gap-2.5 rounded-2xl border border-[#dfd2be]/90 bg-[#fffdf9] px-3.5 py-3 text-left text-xs font-medium text-[#292524] hover:border-[#c89d66] hover:bg-white disabled:opacity-40"
                >
                  <span
                    className={`mt-0.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                      isDebateHot
                        ? "border-[#c6d8f8]/80 bg-[#eaf2ff] text-[#1763e8]"
                        : "border-amber-200/80 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {isDebateHot ? (
                      <>
                        <MessageSquare className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                        <span>观点圆桌</span>
                      </>
                    ) : (
                      <>
                        <Scale className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                        <span>热门抉择</span>
                      </>
                    )}
                  </span>
                  <span className="line-clamp-2 leading-[1.5] text-[#292524]">{h.title}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
