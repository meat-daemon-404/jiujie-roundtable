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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200/90 bg-gradient-to-r from-blue-50/90 via-[#fdfbf7] to-amber-50/60 px-4 py-3 shadow-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-2xs">
              <RotateCcw className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-stone-900">
                发现上次未散场的圆桌 · 已聊{" "}
                <span className="tabular-nums text-blue-700">{activeSession.turns.length}</span> 条
              </p>
              <p className="truncate text-xs text-stone-600">
                「{activeSession.breakdown.summary}」
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onResumeActiveSession}
              className="tactile-btn min-h-8 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700 disabled:opacity-40"
            >
              一键续聊
            </button>
            <button
              type="button"
              onClick={onClearActiveSession}
              className="tactile-btn min-h-8 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              忽略
            </button>
          </div>
        </div>
      )}

      <section className="grid items-center gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div>
            <h2 className="font-editorial text-3xl font-bold leading-[1.18] tracking-tight text-stone-900 sm:text-[42px]">
              {t.heroTitle1}
              <span className="relative inline-block text-blue-700">
                {t.heroTitle2}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0.5 -z-10 h-2.5 rounded-full bg-blue-200/55"
                />
              </span>
            </h2>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#7d5221]">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                知乎真实经历
              </span>
              <span aria-hidden="true" className="text-[#c8a675]">
                ·
              </span>
              <span>4 席对立交锋</span>
              <span aria-hidden="true" className="text-[#c8a675]">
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

          <div className="salon-desk-card relative overflow-hidden rounded-3xl border border-[#ded0ba]/90 bg-white/95 p-5 transition-[border-color,box-shadow] focus-within:border-blue-300/90 focus-within:shadow-[0_18px_48px_-24px_rgba(23,99,232,0.22)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/70 to-transparent"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="dilemma-input"
                className="block text-sm font-bold text-stone-900"
              >
                {t.inputLabel}
              </label>
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200/80 bg-blue-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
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
              className="mt-2.5 w-full resize-none rounded-2xl border border-[#e3d7c5] bg-[#faf7f2] p-4 text-sm leading-relaxed text-stone-900 placeholder:text-stone-400 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
            {detectedQuestionUrl && (
              <div className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-800">
                <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>{t.zhihuUrlDetected}</span>
              </div>
            )}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  title="示例知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                  onClick={() => {
                    onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                    document.getElementById("dilemma-input")?.focus();
                  }}
                  className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-blue-200/85 bg-blue-50/70 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>试用真实知乎问题</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRandomStarter}
                  className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#dfd2be] bg-[#faf6ee] px-3 py-1 text-xs font-semibold text-stone-700 hover:border-[#c89d66] hover:bg-white disabled:opacity-40"
                >
                  <Shuffle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>随机秒开一桌</span>
                </button>
                <span className="hidden text-xs tabular-nums text-stone-500 sm:inline">
                  {loadingText || `${t.shortcutHint} · ${rawInput.length}/800`}
                </span>
              </div>
              {loadingText && (
                <p role="status" className="text-xs font-medium text-blue-700 sm:hidden">
                  {loadingText}
                </p>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAnalyze()}
                className="tactile-btn inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(23,99,232,0.7)] hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 sm:w-auto"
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
          <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
            {t.startersTitle}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                aria-pressed={categoryFilter === cat.key}
                onClick={() => onChangeCategoryFilter(cat.key)}
                className={`tactile-btn min-h-8 rounded-full px-3 py-1 text-xs font-medium ${
                  categoryFilter === cat.key
                    ? "bg-stone-900 text-white"
                    : "border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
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
              className="salon-hover-lift group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#dfd2be]/90 bg-white/95 p-4 shadow-[0_6px_20px_-14px_rgba(92,58,20,0.22)] hover:border-[#c89d66] hover:bg-white hover:shadow-[0_14px_30px_-18px_rgba(92,58,20,0.32)]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    CATEGORY_TAG_TONE[item.category] ?? "border-stone-200 bg-stone-100 text-stone-600"
                  }`}
                >
                  {item.tag}
                </span>
                <p className="mt-2.5 text-sm font-bold leading-snug text-stone-900">{item.title}</p>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone-500">
                  {item.prompt}
                </p>
              </div>
              <div className="mt-3.5 flex items-center gap-2 border-t border-[#eee4d4] pt-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onOpenStarter(item.id, true)}
                  className="tactile-btn inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-amber-50 hover:bg-blue-700 hover:text-white disabled:opacity-40"
                >
                  <Zap className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>{t.instantJoin}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onOpenStarter(item.id, false)}
                  className="tactile-btn min-h-9 rounded-xl px-2.5 py-1.5 text-xs font-medium text-stone-500 hover:bg-[#f6efe2] hover:text-stone-900 disabled:opacity-40"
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
            <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
              今日知乎热榜 · 直连原问题答主入座
            </h3>
            <span className="text-[11px] text-stone-500">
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
                  className={`tactile-btn flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 ${
                    isDebateHot
                      ? "border-blue-200/80 bg-blue-50/40 hover:border-blue-400 hover:bg-blue-50/80"
                      : "border-amber-200/70 bg-amber-50/50 hover:border-amber-400 hover:bg-amber-50"
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                      isDebateHot
                        ? "bg-blue-100/90 text-blue-800"
                        : "bg-amber-100/90 text-amber-900"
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
                  <span className="line-clamp-2 leading-snug">{h.title}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
