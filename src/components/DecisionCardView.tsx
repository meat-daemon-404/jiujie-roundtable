"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";
import {
  downloadDecisionCardPng,
  downloadMinutesMarkdown,
  downloadReviewIcs,
} from "@/lib/roundtable/card-export";
import type { DecisionCard, RoundtableTurn } from "@/lib/roundtable/types";
import { FutureLettersSection } from "./FutureLettersSection";

function formatCardDate(iso: string, locale: Locale): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  if (locale === "en") {
    return parsed.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "2-digit",
    });
  }
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}.${m}.${d}`;
}

export function DecisionCardView({
  card,
  turns = [],
  locale = "zh",
  initialCompletedActions = [],
  onToggleAction,
  onRecordReturnCheckIn,
  onRestart,
  onBackToRoundtable,
  onReopenTopic,
}: {
  card: DecisionCard;
  turns?: RoundtableTurn[];
  locale?: Locale;
  initialCompletedActions?: number[];
  onToggleAction?: (completedIndices: number[]) => void;
  onRecordReturnCheckIn?: (newLeaningValue: number) => void;
  onRestart: () => void;
  onBackToRoundtable?: () => void;
  onReopenTopic?: (title: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showInlineCheckIn, setShowInlineCheckIn] = useState(false);
  const [checkInVal, setCheckInVal] = useState(card.leaning?.currentValue ?? 50);
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(initialCompletedActions.map((i) => [i, true]))
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = MESSAGES[locale];

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const completedIndices = Object.entries(checkedActions)
    .filter(([, v]) => Boolean(v))
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);

  const formattedDate = formatCardDate(card.generatedAt, locale);

  const handleCopyShare = async () => {
    const text = [
      `我在「纠结圆桌」围绕【${card.dilemmaTitle}】听了几位知乎过来人围坐聊完，整理出自己的决策卡：`,
      card.leaningShiftSummary ? `内心倾向：${card.leaningShiftSummary}` : "",
      `核心考量：${card.topFactors.join(" / ")}`,
      ...card.optionFits.map((o) => `- ${o.option}：${o.bestFor}`),
      `避坑提醒：${card.commonPitfalls[0] ?? ""}`,
      `刘看山说：“${card.hostNote}”`,
      `#知乎黑客松 2026 #纠结圆桌`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for restricted clipboard contexts
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 4500);
  };

  return (
    <section className="decision-card-printable relative rounded-[28px] border-2 border-[#d6be9c]/85 bg-gradient-to-br from-[#fbf8f2] via-white to-[#f6efe2] p-4 shadow-md sm:p-8">
      {/* Subtle vintage brass corner flourishes matching the HD poster */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-3 left-3 h-3.5 w-3.5 rounded-tl-md border-t border-l border-[#c8a675]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-3 right-3 h-3.5 w-3.5 rounded-tr-md border-t border-r border-[#c8a675]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 left-3 h-3.5 w-3.5 rounded-bl-md border-b border-l border-[#c8a675]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3 bottom-3 h-3.5 w-3.5 rounded-br-md border-r border-b border-[#c8a675]/75"
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-2xs">
            {t.cardBadge}
          </span>
          <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-[#d6be9c]/90 bg-gradient-to-r from-[#fbf5e8] via-[#fdfaf3] to-[#f6ebd7] px-2.5 py-1 text-[11px] font-medium text-[#7c5828]">
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle cx="8" cy="8" r="6.75" stroke="#b3884d" strokeWidth="1.2" />
              <circle
                cx="8"
                cy="8"
                r="4.2"
                stroke="#cfa96e"
                strokeWidth="0.9"
                strokeDasharray="1.8 1.4"
              />
              <circle cx="8" cy="8" r="1.3" fill="#9c7138" />
            </svg>
            <span className="tabular-nums">{formattedDate}</span>
            <span aria-hidden="true" className="text-[#c8a675]">
              ·
            </span>
            <span>
              {locale === "en" ? (
                <>
                  <strong className="font-semibold tabular-nums">{card.sources.length}</strong>{" "}
                  Zhihu sources
                </>
              ) : (
                <>
                  溯源 <strong className="font-semibold tabular-nums">{card.sources.length}</strong>{" "}
                  篇原帖
                </>
              )}
            </span>
          </span>
        </div>

        <div className="print-hide flex max-w-full flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadDecisionCardPng(card, completedIndices)}
            className="min-h-9 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 sm:px-4"
          >
            {t.savePng}
          </button>
          <button
            type="button"
            onClick={handleCopyShare}
            className={`min-h-9 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:px-3.5 ${
              copied
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80"
                : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            {copied ? t.copiedIdea : t.copyIdea}
          </button>
          <div className="relative">
            <button
              type="button"
              aria-expanded={showExportMenu}
              onClick={() => setShowExportMenu((prev) => !prev)}
              className="min-h-9 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              更多导出 ▾
            </button>
            {showExportMenu && (
              <div className="absolute left-0 z-20 mt-1.5 flex w-44 flex-col gap-1 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-lg sm:right-0 sm:left-auto">
                <button
                  type="button"
                  onClick={() => {
                    downloadMinutesMarkdown(card, turns, completedIndices);
                    setShowExportMenu(false);
                  }}
                  className="rounded-xl px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  📝 {t.exportMd}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadReviewIcs(card);
                    setShowExportMenu(false);
                  }}
                  className="rounded-xl px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  {t.exportIcs}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    window.print();
                  }}
                  className="rounded-xl px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  🖨️ 打印 / 存 PDF
                </button>
              </div>
            )}
          </div>
          {onBackToRoundtable && (
            <button
              type="button"
              onClick={onBackToRoundtable}
              className="min-h-9 rounded-xl px-2.5 py-2 text-xs font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
            >
              {t.backToTable}
            </button>
          )}
          {!onBackToRoundtable && onReopenTopic && (
            <button
              type="button"
              onClick={() => onReopenTopic(card.dilemmaTitle)}
              className="min-h-9 rounded-xl border border-amber-300/90 bg-amber-50/90 px-3 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-100 sm:px-3.5"
            >
              {locale === "en" ? "🔄 Reopen This Topic" : "🔄 以此议题新开一桌"}
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className="min-h-9 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 sm:px-3.5"
          >
            {t.newDilemma}
          </button>
        </div>
      </div>

      <div className="mt-4 border-t border-[#e5d4ba]/75 pt-4">
        <h2 className="break-words text-xl font-bold leading-snug text-stone-900 sm:text-2xl">
          {card.dilemmaTitle}
        </h2>
      </div>

      {card.leaning && (
        <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-blue-900">{t.leaningTrajectory}</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="tabular-nums text-blue-700">
                {`开桌 ${card.leaning.initialValue}% → 当前 ${card.leaning.currentValue}%`}
              </span>
              {onRecordReturnCheckIn && !showInlineCheckIn && (
                <button
                  type="button"
                  onClick={() => {
                    setCheckInVal(card.leaning?.currentValue ?? 50);
                    setShowInlineCheckIn(true);
                  }}
                  className="print-hide rounded-lg bg-amber-100/90 px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-200/80"
                >
                  🐾 记录复盘倾向
                </button>
              )}
            </div>
          </div>
          {showInlineCheckIn && onRecordReturnCheckIn && (
            <div className="print-hide mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-white/95 px-3 py-2 text-xs">
              <span className="font-semibold text-blue-900">新倾向 {checkInVal}%：</span>
              <input
                type="range"
                min={0}
                max={100}
                value={checkInVal}
                onChange={(e) => setCheckInVal(Number(e.target.value))}
                className="h-2 min-w-[120px] flex-1 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setShowInlineCheckIn(false)}
                className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs text-stone-600 hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onRecordReturnCheckIn(checkInVal);
                  setShowInlineCheckIn(false);
                }}
                className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
              >
                更新心路曲线
              </button>
            </div>
          )}
          <div className="mt-2.5 flex items-center gap-3 text-[11px] font-medium text-stone-600">
            <span className="max-w-[36%] truncate">{card.leaning.leftOption}</span>
            <div className="relative h-2 min-w-[60px] flex-1 rounded-full bg-stone-200">
              <div
                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow-xs"
                style={{ left: `${card.leaning.currentValue}%` }}
              />
            </div>
            <span className="max-w-[36%] truncate text-right">{card.leaning.rightOption}</span>
          </div>
          {card.leaning.history && card.leaning.history.length >= 2 && (
            <div className="mt-3 rounded-xl bg-white/80 px-3 py-2">
              <svg
                viewBox="0 0 360 66"
                className="h-14 w-full overflow-visible"
                role="img"
                aria-label="内心倾向变化折线图"
              >
                <line
                  x1="18"
                  y1="30"
                  x2="342"
                  y2="30"
                  stroke="#cbd5e1"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                {(() => {
                  const rawPts = card.leaning.history!;
                  const pts =
                    rawPts.length <= 5
                      ? rawPts
                      : [
                          rawPts[0],
                          rawPts[Math.floor(rawPts.length * 0.25)],
                          rawPts[Math.floor(rawPts.length * 0.5)],
                          rawPts[Math.floor(rawPts.length * 0.75)],
                          rawPts[rawPts.length - 1],
                        ];
                  const coords = pts.map((pt, i) => {
                    const x =
                      pts.length === 1
                        ? 180
                        : 18 + (i / (pts.length - 1)) * 324;
                    const y = 48 - (Math.max(0, Math.min(100, pt.value)) / 100) * 36;
                    return { x, y, ...pt };
                  });
                  const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
                  return (
                    <>
                      <polyline
                        fill="none"
                        stroke="#1763e8"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={poly}
                      />
                      {coords.map((c, idx) => (
                        <g key={`${c.label}_${idx}`}>
                          <circle
                            cx={c.x}
                            cy={c.y}
                            r="3.8"
                            fill="#ffffff"
                            stroke="#1763e8"
                            strokeWidth="2"
                          />
                          <text
                            x={c.x}
                            y="62"
                            textAnchor="middle"
                            fontSize="10.5"
                            fill="#475569"
                          >
                            {c.label} {c.value}%
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </div>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {card.topFactors.map((factor, i) => (
          <span
            key={factor}
            className="rounded-lg border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-800"
          >
            #{i + 1} {factor}
          </span>
        ))}
      </div>

      {(card.consensusPoints?.length || card.coreDivergence) && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {card.consensusPoints && card.consensusPoints.length > 0 && (
            <div className="rounded-2xl border border-stone-200/90 bg-[#faf7f2] p-4">
              <h3 className="text-xs font-bold text-stone-800">
                {card.participatingSeatCount &&
                card.totalSeatCount &&
                card.participatingSeatCount < card.totalSeatCount
                  ? `🤝 已发言 ${card.participatingSeatCount} 席共识（另 ${card.totalSeatCount - card.participatingSeatCount} 席尚未发言，可返回圆桌听完）`
                  : "🤝 四席共识底线（各方都承认）"}
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-stone-700">
                {card.consensusPoints.map((pt) => (
                  <li key={pt}>• {pt}</li>
                ))}
              </ul>
            </div>
          )}
          {card.coreDivergence && (
            <div className="rounded-2xl border border-violet-200/80 bg-violet-50/50 p-4">
              <h3 className="text-xs font-bold text-violet-900">
                {locale === "en"
                  ? "⚡ Core Divergence (Facts vs. Value Choice)"
                  : "⚡ 真正吵在哪一层（事实 vs 取舍）"}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-violet-950/90">
                {card.coreDivergence}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {card.optionFits.map((item) => (
          <div
            key={item.option}
            className="rounded-2xl border border-stone-200/90 bg-white/95 p-4"
          >
            <h3 className="text-sm font-bold text-stone-900">{item.option}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{item.bestFor}</p>
          </div>
        ))}
      </div>

      {card.futureLetters && card.futureLetters.length > 0 && (
        <FutureLettersSection letters={card.futureLetters} sources={card.sources} />
      )}

      {card.resonatedPoints && card.resonatedPoints.length > 0 && (
        <div className="mt-6 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
          <h3 className="text-sm font-bold text-emerald-900">{t.resonatedSectionTitle}</h3>
          <ul className="mt-2 space-y-2 text-sm text-emerald-950/90">
            {card.resonatedPoints.map((pt) => (
              <li key={pt.turnId} className="rounded-xl bg-white/80 px-3 py-2 text-xs leading-relaxed">
                <span className="font-bold text-stone-900">{pt.speakerName}：</span>
                {pt.excerpt}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
        <h3 className="text-sm font-bold text-amber-900">{t.pitfallsTitle}</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-amber-950/90">
          {card.commonPitfalls.map((pit) => (
            <li key={pit}>{pit}</li>
          ))}
        </ol>
      </div>

      {card.unverifiedGaps && card.unverifiedGaps.length > 0 && (
        <div className="mt-4 rounded-2xl border border-stone-200/90 bg-stone-50/90 p-4">
          <h3 className="text-xs font-bold text-stone-800">
            {locale === "en"
              ? "❓ Honest Blind Spots (What Neither Veterans Nor AI Can Verify For You)"
              : "❓ 过来人替你定不了的盲区（诚实边界 · 需亲自核实）"}
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-stone-600">
            {card.unverifiedGaps.map((gap) => (
              <li key={gap}>• {gap}</li>
            ))}
          </ul>
        </div>
      )}

      {card.nextStepActions && card.nextStepActions.length > 0 && (
        <div className="mt-4 rounded-2xl border border-blue-200/80 bg-blue-50/50 p-4">
          <h3 className="text-sm font-bold text-blue-950">{t.nextStepTitle}</h3>
          <ul className="mt-2.5 space-y-2">
            {card.nextStepActions.map((act, idx) => {
              const done = Boolean(checkedActions[idx]);
              return (
                <li key={act}>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-white/85 px-3 py-2 text-xs leading-relaxed text-stone-800 transition hover:bg-white">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => {
                        const next = { ...checkedActions, [idx]: !checkedActions[idx] };
                        setCheckedActions(next);
                        const completed = Object.entries(next)
                          .filter(([, v]) => Boolean(v))
                          .map(([k]) => Number(k));
                        onToggleAction?.(completed);
                      }}
                      className="mt-0.5 rounded border-stone-300 text-blue-600"
                    />
                    <span className={done ? "text-stone-400 line-through" : ""}>{act}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {card.zhidaPerspective && (
        <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            {t.zhidaTitle}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-700">
            {card.zhidaPerspective}
          </p>
        </div>
      )}

      <div className="mt-6 rounded-2xl bg-stone-900 px-5 py-4 text-stone-50">
        <p className="text-xs font-semibold text-amber-300">{t.hostNoteTitle}</p>
        <p className="mt-1 text-base font-medium leading-relaxed">{card.hostNote}</p>
      </div>

      <div className="mt-6 border-t border-stone-200 pt-4">
        <p className="text-xs font-semibold text-stone-500">
          {t.sourcesTitle(card.sources.length)}
        </p>
        <ul className="mt-2 space-y-1.5">
          {card.sources.map((src) => (
            <li key={src.sourceId} className="break-words text-xs text-stone-600">
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-stone-300 hover:text-blue-700"
              >
                《{src.title}》 — {src.authorName}（<span className="tabular-nums">{src.voteUpCount}</span> 赞）↗
              </a>
            </li>
          ))}
        </ul>

        {card.relatedQuestions && card.relatedQuestions.length > 0 && (
          <div className="mt-5 rounded-2xl border border-stone-200/80 bg-white/80 p-4">
            <p className="text-xs font-semibold text-stone-700">{t.relatedTitle}</p>
            <ul className="mt-2 space-y-1.5">
              {card.relatedQuestions.map((q) => (
                <li key={q.url} className="break-words text-xs">
                  <a
                    href={q.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-blue-700 hover:underline"
                  >
                    → {q.title} ↗
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-4 text-[11px] text-stone-400">{t.disclaimer}</p>
      </div>

      {copied &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="print-hide fixed bottom-5 left-1/2 z-50 flex w-[min(92vw,520px)] -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-300/90 bg-emerald-50/95 px-4 py-2.5 text-xs text-emerald-950 shadow-xl shadow-emerald-950/15 backdrop-blur-md"
          >
            <span className="min-w-0 flex-1 font-medium leading-relaxed">
              {locale === "en"
                ? "✓ Zhihu Idea copy saved to clipboard — ready to paste and share."
                : "✓ 知乎想法文案已复制到剪贴板，可直接粘贴发布给同样纠结的朋友"}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <a
                href="https://www.zhihu.com/pin"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-7 items-center rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                {locale === "en" ? "Post on Zhihu ↗" : "去知乎发想法 ↗"}
              </a>
              <button
                type="button"
                aria-label={locale === "en" ? "Dismiss notice" : "关闭提示"}
                onClick={() => {
                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                  setCopied(false);
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-emerald-700/80 transition hover:bg-emerald-100 hover:text-emerald-950"
              >
                ✕
              </button>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
