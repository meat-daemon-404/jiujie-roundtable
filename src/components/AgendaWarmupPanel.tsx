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
        className={`salon-desk-card relative overflow-hidden rounded-3xl border p-5 sm:p-6 ${
          isWarmup
            ? "border-[#d4b88f]/90 bg-gradient-to-br from-[#fffdf9] via-[#fbf7ef] to-[#f4ead9]"
            : "border-[#d4b88f]/90 bg-[#fffdf9]"
        }`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent"
        />
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ebe1d0] pb-4">
          <div className={isWarmup ? "flex items-start gap-3" : ""}>
            {isWarmup && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/assets/kanshan/laptop.gif"
                alt="刘看山正在召集知乎过来人"
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 rounded-2xl border border-[#ebe1d0] bg-white/95 object-contain p-1 shadow-2xs"
              />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {isWarmup ? (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1763e8] px-2.5 py-0.5 text-[11px] font-semibold text-white"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300 motion-reduce:animate-none"
                    />
                    {isDebate ? "正在召集 4 位知乎答主入座…" : "正在召集 4 位知乎过来人入座…"}
                  </span>
                ) : (
                  <span className="text-xs font-semibold tracking-[0.06em] text-[#1763e8]">
                    {isDebate ? "多视角思辨议题" : t.agendaTitle}
                  </span>
                )}
                {breakdown.sourceQuestionUrl && (
                  <a
                    href={breakdown.sourceQuestionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-[#c6d8f8]/80 bg-[#eaf2ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#1763e8] transition-colors hover:bg-[#dce9ff]"
                  >
                    <Link2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>直连知乎原问题答主</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  </a>
                )}
              </div>

              <h2
                className={`font-editorial mt-1.5 font-bold leading-[1.24] tracking-[-0.015em] text-[#1c1917] ${
                  isWarmup ? "text-xl sm:text-2xl" : "text-xl sm:text-[26px]"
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
                        ? "border-amber-200/90 bg-amber-50/85 text-amber-900"
                        : isWarmup
                          ? "border-[#dfd2be] bg-white text-[#292524]"
                          : "border-[#dfd2be] bg-[#faf7f2] text-[#292524]"
                    }`}
                  >
                    {i === 2 ? `折中 · ${opt}` : opt}
                  </span>
                ))}
                {!isWarmup &&
                  breakdown.keyFactors.map((f, i) => (
                    <span
                      key={`${f}_${i}`}
                      className="rounded-lg bg-[#eaf2ff]/85 px-2.5 py-0.5 text-xs font-medium text-[#1763e8]"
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
              className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-[#6c655d] hover:border-[#c89d66] hover:bg-white hover:text-[#1c1917]"
            >
              <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>取消并改议题</span>
            </button>
          ) : (
            <span className="hidden shrink-0 whitespace-nowrap rounded-full border border-amber-200/80 bg-amber-50/90 px-3 py-1 text-xs font-medium text-amber-900 sm:inline-block">
              {isDebate ? "4 位一线答主待命中" : t.agendaWaiting}
            </span>
          )}
        </div>

        {/* Interactive Pre-Table Controls (non-blocking in warmup mode) */}
        <div className="mt-4 space-y-3.5">
          {isWarmup && (
            <p className="text-xs font-medium text-[#6c655d]">
              入座间隙可顺手点选（不选也会自动开桌，入座后随时可调整）：
            </p>
          )}

          {leaning && (
            <div
              className={`rounded-2xl border border-[#ebe1d0] p-3.5 sm:p-4 ${
                isWarmup ? "bg-white/90" : "bg-[#faf7f2]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label htmlFor={sliderId} className="font-semibold text-[#1c1917]">
                  {isDebate
                    ? "开桌前，你目前更认同哪一派视角？（选填）"
                    : t.agendaLeaning}
                </label>
                <span className="font-semibold tabular-nums text-[#1763e8]">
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
                        : "border-[#dfd2be] bg-[#fffdf9] text-[#6c655d] hover:border-[#c89d66] hover:bg-white"
                    }`}
                  >
                    折中/第三路：{breakdown.options[2]}
                  </button>
                </div>
              )}

              <div className="mt-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex items-center justify-between text-xs text-[#6c655d] sm:contents">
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
                            ? "bg-[#1763e8]/80"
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
                ? "border-[#c6d8f8]/80 bg-white/90"
                : "border-[#c6d8f8]/70 bg-[#faf7f2]"
            }`}
          >
            {!isWarmup && (
              <>
                <p className="flex flex-wrap items-center gap-1 text-xs font-semibold text-[#1c1917]">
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
                  <p className="mt-1.5 text-xs text-[#6c655d]">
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
                        ? "border-[#1763e8] bg-[#1763e8] text-white shadow-2xs"
                        : isWarmup
                          ? "border-[#dfd2be] bg-[#faf7f2] text-[#292524] hover:border-[#1763e8]/60 hover:bg-[#eaf2ff]/60"
                          : "border-[#dfd2be] bg-[#fffdf9] text-[#292524] hover:border-[#1763e8]/60 hover:bg-[#eaf2ff]/60"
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
              <p className="mt-2 text-[11px] text-[#6c655d]">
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
                className="mt-2.5 w-full rounded-xl border border-[#dfd2be] bg-white px-3 py-2 text-sm text-[#1c1917] placeholder:text-[#8c847a] transition-[border-color,box-shadow] focus:border-[#1763e8]/75 focus:ring-2 focus:ring-[#1763e8]/15"
              />
            )}
          </div>

          {isWarmup ? (
            <details className="text-xs text-[#6c655d]">
              <summary className="cursor-pointer select-none transition-colors hover:text-[#1c1917]">
                查看知乎检索词
              </summary>
              <p className="mt-1 text-[11px] text-[#8c847a]">
                {breakdown.searchQueries.slice(0, 2).join(" · ")}
              </p>
            </details>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebe1d0] pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onBackToInput}
                  className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-3.5 py-2 text-xs font-medium text-[#292524] hover:border-[#c89d66] hover:bg-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>{isDebate ? "修改议题" : "修改纠结"}</span>
                </button>
                <details className="text-xs text-[#6c655d]">
                  <summary className="cursor-pointer select-none transition-colors hover:text-[#1c1917]">
                    查看知乎检索词
                  </summary>
                  <p className="mt-1 text-[11px] text-[#8c847a]">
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
                    className="tactile-btn min-h-9 rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-4 py-2 text-xs font-medium text-[#292524] hover:border-[#c89d66] hover:bg-white disabled:opacity-50"
                  >
                    {t.reSearchZhihu}
                  </button>
                )}
                {onConvene && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onConvene(false)}
                    className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#1763e8] px-5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_-8px_rgba(23,99,232,0.58)] hover:bg-[#1354c7] disabled:opacity-50"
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
