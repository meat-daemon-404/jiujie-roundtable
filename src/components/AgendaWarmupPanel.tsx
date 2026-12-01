"use client";

import type { CSSProperties } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Check,
  Link2,
  Plus,
  Target,
  X,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { DilemmaBreakdown, UserLeaningSnapshot } from "@/lib/roundtable/types";
import { KanshanHost, type KanshanMood } from "./KanshanHost";

interface AgendaWarmupPanelProps {
  mode: "agenda" | "warmup";
  kanshanMood: KanshanMood;
  breakdown: DilemmaBreakdown;
  leaning?: UserLeaningSnapshot;
  contextChips: string[];
  selectedContextParts: string[];
  userContext: string;
  isBusy: boolean;
  loadingText: string | null;
  selectedStarterId?: string;
  onChangeInitialLeaning: (val: number) => void;
  onToggleContextChip: (chip: string) => void;
  onChangeUserContext: (val: string) => void;
  onBackToInput: () => void;
  onCancelWarmup?: () => void;
  onConvene?: (forceLive: boolean) => void;
}

/**
 * Unified editorial card shared between:
 *  - "warmup": Non-blocking 4-second lobby inside Stage 2 while Zhihu veterans take seats
 *  - "agenda": Optional pre-table review (only entered via "先看议程" or <8-char vague input)
 */
export function AgendaWarmupPanel({
  mode,
  kanshanMood,
  breakdown,
  leaning,
  contextChips,
  selectedContextParts,
  userContext,
  isBusy,
  loadingText,
  selectedStarterId,
  onChangeInitialLeaning,
  onToggleContextChip,
  onChangeUserContext,
  onBackToInput,
  onCancelWarmup,
  onConvene,
}: AgendaWarmupPanelProps) {
  const t = MESSAGES;
  const isWarmup = mode === "warmup";
  const isDebate = breakdown.topicKind === "public_debate";
  const sliderId = isWarmup ? "warmup-leaning" : "initial-leaning";

  return (
    <div className="stage-fade-in mx-auto w-full max-w-3xl space-y-4">
      {!isWarmup && (
        <KanshanHost
          mood={kanshanMood}
          message={
            loadingText ||
            (isDebate
              ? "议题拆解好了！你可以顺手选一下最关心的视角，或直接摇铃请 4 位一线亲历者入座开聊。"
              : "圆桌议程已拟好！顺手点选一两个贴合你的处境标签，或直接摇铃请 4 位知乎过来人入座。")
          }
        />
      )}

      <div
        className={`rounded-3xl border p-5 shadow-sm sm:p-6 ${
          isWarmup
            ? "border-[#e3d4be] bg-gradient-to-br from-[#fffdf9] via-[#fbf7ef] to-[#f4ece0]"
            : "border-stone-200 bg-white"
        }`}
      >
        {/* Header */}
        <div
          className={`flex flex-wrap items-start justify-between gap-3 border-b pb-4 ${
            isWarmup ? "border-stone-200/70" : "border-stone-100"
          }`}
        >
          <div className={isWarmup ? "flex items-start gap-3" : ""}>
            {isWarmup && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/assets/kanshan/laptop.gif"
                alt="刘看山正在召集知乎过来人"
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 rounded-2xl bg-white/90 object-contain p-1 shadow-2xs"
              />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {isWarmup ? (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300 motion-reduce:animate-none"
                    />
                    {isDebate ? "正在召集 4 位知乎答主入座…" : "正在召集 4 位知乎过来人入座…"}
                  </span>
                ) : (
                  <span className="text-xs font-semibold tracking-wider text-blue-600 uppercase">
                    {isDebate ? "多视角思辨议题" : t.agendaTitle}
                  </span>
                )}
                {breakdown.sourceQuestionUrl && (
                  <a
                    href={breakdown.sourceQuestionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                  >
                    <Link2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>直连知乎原问题答主</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  </a>
                )}
              </div>

              <h2
                className={`mt-1.5 font-bold text-stone-900 ${
                  isWarmup ? "text-lg" : "text-xl"
                }`}
              >
                {breakdown.summary}
              </h2>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {breakdown.options.map((opt, i) => (
                  <span
                    key={`${opt}_${i}`}
                    className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${
                      i === 2
                        ? "border-amber-200 bg-amber-50/80 text-amber-900"
                        : isWarmup
                          ? "border-stone-200 bg-white text-stone-800"
                          : "border-stone-200 bg-[#faf7f2] text-stone-800"
                    }`}
                  >
                    {i === 2 ? `折中 · ${opt}` : opt}
                  </span>
                ))}
                {!isWarmup &&
                  breakdown.keyFactors.map((f, i) => (
                    <span
                      key={`${f}_${i}`}
                      className="rounded-lg bg-blue-50/80 px-2.5 py-0.5 text-xs font-medium text-blue-800"
                    >
                      #{f}
                    </span>
                  ))}
              </div>
            </div>
          </div>

          {isWarmup ? (
            <button
              type="button"
              onClick={onCancelWarmup ?? onBackToInput}
              className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>取消并改议题</span>
            </button>
          ) : (
            <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 sm:inline-block">
              {isDebate ? "4 位一线答主待命中" : t.agendaWaiting}
            </span>
          )}
        </div>

        {/* Interactive Pre-Table Controls (non-blocking in warmup mode) */}
        <div className="mt-4 space-y-3.5">
          {isWarmup && (
            <p className="text-xs font-medium text-stone-600">
              入座间隙可顺手点选（不选也会自动开桌，入座后随时可调整）：
            </p>
          )}

          {leaning && (
            <div
              className={`rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 ${
                isWarmup ? "bg-white/90" : "bg-[#faf7f2]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label htmlFor={sliderId} className="font-semibold text-stone-800">
                  {isDebate
                    ? "开桌前，你目前更认同哪一派视角？（选填）"
                    : t.agendaLeaning}
                </label>
                <span className="font-semibold tabular-nums text-blue-700">
                  {leaning.initialValue < 40
                    ? `偏向「${leaning.leftOption}」`
                    : leaning.initialValue > 60
                      ? `偏向「${leaning.rightOption}」`
                      : breakdown.options[2]
                        ? `居中 · ${breakdown.options[2]}`
                        : "中立观望"}
                  {" · "}
                  {leaning.initialValue}%
                </span>
              </div>

              {breakdown.options[2] && (
                <div className="mt-1.5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => onChangeInitialLeaning(50)}
                    className={`tactile-btn min-h-8 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      leaning.initialValue >= 40 && leaning.initialValue <= 60
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                    }`}
                  >
                    折中/第三路：{breakdown.options[2]}
                  </button>
                </div>
              )}

              <div className="mt-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex items-center justify-between text-xs text-stone-600 sm:contents">
                  <span className="max-w-[46%] truncate sm:max-w-[120px]">
                    {leaning.leftOption}
                  </span>
                  <span className="max-w-[46%] truncate text-right sm:order-3 sm:max-w-[120px]">
                    {leaning.rightOption}
                  </span>
                </div>
                <div className="flex w-full flex-col gap-1 sm:order-2 sm:flex-1">
                  <input
                    id={sliderId}
                    type="range"
                    min={0}
                    max={100}
                    value={leaning.initialValue}
                    onChange={(e) => onChangeInitialLeaning(Number(e.target.value))}
                    style={{ "--progress": `${leaning.initialValue}%` } as CSSProperties}
                    className="leaning-slider h-2 w-full cursor-pointer"
                  />
                  <div aria-hidden="true" className="flex items-center justify-between px-1.5">
                    {[0, 25, 50, 75, 100].map((tick) => (
                      <span
                        key={tick}
                        className={`w-[1.5px] rounded-full transition-colors duration-150 ${
                          tick === 50 ? "h-2" : "h-1.5"
                        } ${
                          leaning.initialValue >= tick
                            ? "bg-blue-500/75"
                            : "bg-[#d6c7b0]"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div
            className={`rounded-2xl border p-3.5 sm:p-4 ${
              isWarmup
                ? "border-blue-100/90 bg-white/85"
                : "border-blue-100 bg-blue-50/40"
            }`}
          >
            {!isWarmup && (
              <>
                <p className="flex flex-wrap items-center gap-1 text-xs font-semibold text-blue-900">
                  {isDebate ? (
                    <span>点选你最想聚焦的视角（可多选，选填）：</span>
                  ) : (
                    <>
                      <span>补充你的个人处境，帮你标出</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                        <Target className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>处境高度相似</span>
                      </span>
                      <span>的过来人（可多选，选填）：</span>
                    </>
                  )}
                </p>
                {breakdown.followUpQuestions.length > 0 && (
                  <p className="mt-1.5 text-xs text-stone-600">
                    刘看山小问：{breakdown.followUpQuestions[0]}
                  </p>
                )}
              </>
            )}

            <div className={`${isWarmup ? "" : "mt-2.5 "}flex flex-wrap gap-1.5`}>
              {contextChips.map((chip) => {
                const active = selectedContextParts.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleContextChip(chip)}
                    className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium ${
                      active
                        ? "border-blue-600 bg-blue-600 text-white shadow-2xs"
                        : isWarmup
                          ? "border-blue-200/80 bg-blue-50/40 text-blue-900 hover:bg-blue-50"
                          : "border-blue-200/80 bg-white text-blue-900 hover:bg-blue-50"
                    }`}
                  >
                    {active ? (
                      <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Plus className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    )}
                    <span>{chip}</span>
                  </button>
                );
              })}
            </div>

            {isWarmup ? (
              <p className="mt-2 text-[11px] text-stone-500">
                {isDebate
                  ? "轻点上方标签即可聚焦关注点；入座后也可随时在顶部抽屉自由输入细节。"
                  : "轻点上方标签即可生效，入座后自动标出最像你的过来人；也可入座后在顶部自由补充文字。"}
              </p>
            ) : (
              <input
                type="text"
                aria-label={isDebate ? "补充想追问的细节或关注视角" : "补充我的个人处境"}
                value={userContext}
                onChange={(e) => onChangeUserContext(e.target.value)}
                placeholder={
                  isDebate
                    ? "也可以自由补充你最想追问的细节，留空直接开桌…"
                    : t.agendaFollowupPlaceholder
                }
                className="mt-2.5 w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm text-stone-900 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
            )}
          </div>

          {isWarmup ? (
            <details className="text-xs text-stone-500">
              <summary className="cursor-pointer select-none hover:text-stone-700">
                查看知乎检索词
              </summary>
              <p className="mt-1 text-[11px] text-stone-500">
                {breakdown.searchQueries.slice(0, 2).join(" · ")}
              </p>
            </details>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onBackToInput}
                  className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>{isDebate ? "修改议题" : "修改纠结"}</span>
                </button>
                <details className="text-xs text-stone-500">
                  <summary className="cursor-pointer select-none hover:text-stone-700">
                    查看知乎检索词
                  </summary>
                  <p className="mt-1 text-[11px] text-stone-500">
                    {breakdown.searchQueries.slice(0, 2).join(" · ")}
                  </p>
                </details>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedStarterId && onConvene && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onConvene(true)}
                    className="tactile-btn min-h-9 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                  >
                    {t.reSearchZhihu}
                  </button>
                )}
                {onConvene && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onConvene(false)}
                    className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                  >
                    <BellRing className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>
                      {loadingText
                        ? "正在摇铃入座…"
                        : isDebate
                          ? "摇铃开桌 · 请答主入座"
                          : t.ringBellCta}
                    </span>
                    {!loadingText && (
                      <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
