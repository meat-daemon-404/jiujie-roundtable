"use client";

import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { MESSAGES } from "@/lib/i18n/messages";
import {
  downloadDecisionCardPng,
  downloadMinutesMarkdown,
  downloadReviewIcs,
} from "@/lib/roundtable/card-export";
import type { DecisionCard, RoundtableTurn } from "@/lib/roundtable/types";
import { TimeCapsuleSection } from "./TimeCapsuleSection";

function formatCardDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}.${m}.${d}`;
}

export function DecisionCardView({
  card,
  turns = [],
  initialCompletedActions = [],
  shareDeepLink,
  onToggleAction,
  onRecordReturnCheckIn,
  onRestart,
  onBackToRoundtable,
  onReopenTopic,
}: {
  card: DecisionCard;
  turns?: RoundtableTurn[];
  initialCompletedActions?: number[];
  shareDeepLink?: string;
  onToggleAction?: (completedIndices: number[]) => void;
  onRecordReturnCheckIn?: (newLeaningValue: number) => void;
  onRestart: () => void;
  onBackToRoundtable?: () => void;
  onReopenTopic?: (title: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showInlineCheckIn, setShowInlineCheckIn] = useState(false);
  const [checkInVal, setCheckInVal] = useState(card.leaning?.currentValue ?? 50);
  const [detailTab, setDetailTab] = useState<"insights" | "sources">("insights");
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(initialCompletedActions.map((i) => [i, true]))
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const exportButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const insightsTabRef = useRef<HTMLButtonElement | null>(null);
  const sourcesTabRef = useRef<HTMLButtonElement | null>(null);
  const t = MESSAGES;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    };
  }, []);

  const flashExportToast = (msg: string) => {
    setExportToast(msg);
    if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    exportToastTimerRef.current = setTimeout(() => setExportToast(null), 3200);
  };

  const handleSavePng = async () => {
    const ok = await downloadDecisionCardPng(card, completedIndices);
    flashExportToast(ok ? "✓ 高清海报已保存到本地" : "海报导出失败，请稍后重试");
  };

  const handleExportMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = exportMenuItemRefs.current.filter((el): el is HTMLButtonElement => Boolean(el));
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx: number | null = null;
    if (event.key === "ArrowDown") {
      nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = items.length - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    items[nextIdx]?.focus();
  };

  useEffect(() => {
    if (!showExportMenu) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        exportMenuRef.current &&
        event.target instanceof Node &&
        !exportMenuRef.current.contains(event.target)
      ) {
        setShowExportMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowExportMenu(false);
        exportButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showExportMenu]);

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const tabs: Array<"insights" | "sources"> = ["insights", "sources"];
    const currentIdx = tabs.indexOf(detailTab);
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (currentIdx + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = tabs.length - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    const nextTab = tabs[nextIdx];
    setDetailTab(nextTab);
    (nextTab === "insights" ? insightsTabRef : sourcesTabRef).current?.focus();
  };

  const completedIndices = Object.entries(checkedActions)
    .filter(([, v]) => Boolean(v))
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);

  const formattedDate = formatCardDate(card.generatedAt);
  const isDebate = card.topicKind === "public_debate";
  const insightsCount =
    (card.futureLetters?.length ?? 0) +
    card.optionFits.length +
    (card.resonatedPoints?.length ?? 0) +
    card.commonPitfalls.length +
    (card.unverifiedGaps?.length ?? 0) +
    (card.zhidaPerspective ? 1 : 0);
  const relatedCount = card.relatedQuestions?.length ?? 0;
  const listeningMirror = card.listeningMirror;
  const mirrorSentimentParts = listeningMirror
    ? [
        listeningMirror.sentimentBreakdown.positive > 0
          ? `正向 ${listeningMirror.sentimentBreakdown.positive}`
          : "",
        listeningMirror.sentimentBreakdown.mixed > 0
          ? `中性 ${listeningMirror.sentimentBreakdown.mixed}`
          : "",
        listeningMirror.sentimentBreakdown.regret > 0
          ? `踩坑 ${listeningMirror.sentimentBreakdown.regret}`
          : "",
      ].filter(Boolean)
    : [];

  const handleCopyShare = async () => {
    const trimmedDeepLink = shareDeepLink?.trim() ?? "";
    const text = [
      isDebate
        ? `我在「纠结圆桌」围绕热议话题【${card.dilemmaTitle}】听了几位知乎一线亲历者围坐交锋，整理出多方观点复盘卡：`
        : `我在「纠结圆桌」围绕【${card.dilemmaTitle}】听了几位知乎过来人围坐聊完，整理出自己的决策卡：`,
      card.leaningShiftSummary
        ? `${isDebate ? "观点倾向" : "内心倾向"}：${card.leaningShiftSummary}`
        : "",
      card.testedShocks?.length
        ? `现实变数压测：「${card.testedShocks[0].title}」`
        : "",
      `${isDebate ? "核心焦点" : "核心考量"}：${card.topFactors.join(" / ")}`,
      ...card.optionFits.map((o) => `- ${o.option}：${o.bestFor}`),
      `${isDebate ? "常见误区" : "避坑提醒"}：${card.commonPitfalls[0] ?? ""}`,
      `刘看山说：“${card.hostNote}”`,
      trimmedDeepLink ? `👇 围观/复现同款知乎过来人圆桌：${trimmedDeepLink}` : "",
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
            {isDebate ? "多方观点复盘卡" : t.cardBadge}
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
              溯源 <strong className="font-semibold tabular-nums">{card.sources.length}</strong>{" "}
              篇原帖
            </span>
          </span>
        </div>

        <div className="print-hide flex max-w-full flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSavePng()}
            className="min-h-9 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 sm:px-4"
          >
            {isDebate ? "保存高清复盘卡" : t.savePng}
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
          <div ref={exportMenuRef} className="relative">
            <button
              ref={exportButtonRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={showExportMenu}
              onClick={() => setShowExportMenu((prev) => !prev)}
              className="min-h-9 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              更多导出 ▾
            </button>
            {showExportMenu && (
              <div
                role="menu"
                onKeyDown={handleExportMenuKeyDown}
                className="absolute right-0 z-20 mt-1.5 flex w-44 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-lg"
              >
                <button
                  ref={(el) => {
                    exportMenuItemRefs.current[0] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    downloadMinutesMarkdown(card, turns, completedIndices);
                    setShowExportMenu(false);
                    flashExportToast("✓ Markdown 纪要已导出");
                  }}
                  className="rounded-xl px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  📝 {t.exportMd}
                </button>
                <button
                  ref={(el) => {
                    exportMenuItemRefs.current[1] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    downloadReviewIcs(card);
                    setShowExportMenu(false);
                    flashExportToast("✓ 7 日复盘日历已导出");
                  }}
                  className="rounded-xl px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  {t.exportIcs}
                </button>
                <button
                  ref={(el) => {
                    exportMenuItemRefs.current[2] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowExportMenu(false);
                    requestAnimationFrame(() => window.print());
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
              🔄 以此议题新开一桌
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className="min-h-9 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 sm:px-3.5"
          >
            {isDebate ? "新开一桌讨论" : t.newDilemma}
          </button>
        </div>
      </div>

      <div className="mt-4 border-t border-[#e5d4ba]/75 pt-4">
        <h2 className="break-words text-xl font-bold leading-snug text-stone-900 sm:text-2xl">
          {card.dilemmaTitle}
        </h2>
      </div>

      {card.leaning && (
        <div className="print-avoid-break mt-4 rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-blue-900">
              {isDebate ? "⚖️ 观点认同度演化轨迹" : t.leaningTrajectory}
            </span>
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
                  {isDebate ? "🐾 更新观点倾向" : "🐾 记录复盘倾向"}
                </button>
              )}
            </div>
          </div>
          {showInlineCheckIn && onRecordReturnCheckIn && (
            <div className="print-hide mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-white/95 px-3 py-2 text-xs">
              <span className="font-semibold text-blue-900">新倾向 {checkInVal}%：</span>
              <div className="flex min-w-[180px] flex-1 items-center gap-2">
                <span className="max-w-[30%] truncate text-[11px] font-medium text-stone-600">
                  {card.leaning.leftOption}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={checkInVal}
                  aria-label="记录当前复盘倾向"
                  onChange={(e) => setCheckInVal(Number(e.target.value))}
                  style={{ "--progress": `${checkInVal}%` } as CSSProperties}
                  className="leaning-slider h-2 min-w-[100px] flex-1 cursor-pointer"
                />
                <span className="max-w-[30%] truncate text-right text-[11px] font-medium text-stone-600">
                  {card.leaning.rightOption}
                </span>
              </div>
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
                {isDebate ? "更新观点曲线" : "更新心路曲线"}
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
                viewBox="0 0 360 80"
                className="h-[74px] w-full overflow-visible"
                role="img"
                aria-label={isDebate ? "观点认同度变化折线图" : "内心倾向变化折线图"}
              >
                <line
                  x1="28"
                  y1="30"
                  x2="332"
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
                        : 28 + (i / (pts.length - 1)) * 304;
                    const y = 46 - (Math.max(0, Math.min(100, pt.value)) / 100) * 34;
                    return { x, y, ...pt };
                  });
                  const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
                  const staggerLabels = coords.length >= 4;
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
                            y={staggerLabels && idx % 2 === 1 ? "76" : "63"}
                            textAnchor={
                              idx === 0
                                ? "start"
                                : idx === coords.length - 1
                                  ? "end"
                                  : "middle"
                            }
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

      {listeningMirror && (
        <div
          className={`mt-3 rounded-2xl border px-3.5 py-2.5 ${
            listeningMirror.balanced
              ? "border-emerald-200/85 bg-emerald-50/60 text-emerald-950"
              : "border-amber-200/90 bg-amber-50/70 text-amber-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="min-w-0 break-words text-xs font-bold leading-snug">
              🪞 {listeningMirror.headline}
            </span>
            {mirrorSentimentParts.length > 0 && (
              <span
                className={`max-w-full break-words rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                  listeningMirror.balanced
                    ? "bg-white/80 text-emerald-900 ring-1 ring-emerald-200/80"
                    : "bg-white/80 text-amber-900 ring-1 ring-amber-200/85"
                }`}
              >
                {mirrorSentimentParts.join(" · ")}
              </span>
            )}
          </div>
          <p className="mt-1 break-words text-[11px] leading-relaxed opacity-90">
            {listeningMirror.note}
          </p>
        </div>
      )}

      {card.testedShocks && card.testedShocks.length > 0 && (
        <div className="mt-3 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-[#fffdf8] via-amber-50/45 to-[#fdf7eb] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-950">
              💥 本场现实变数压测实录（按知乎原帖抗压边界）
            </span>
            <span className="text-[11px] tabular-nums text-amber-800/85">
              已推演 {card.testedShocks.length} 项极端变数
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {card.testedShocks.map((shock, sIdx) => (
              <div
                key={`${shock.title}_${sIdx}`}
                className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200/70 bg-white/90 px-2.5 py-1.5 text-xs"
              >
                <span className="font-semibold text-stone-900">「{shock.title}」</span>
                {shock.reactions.map((r, rIdx) => (
                  <span
                    key={`${shock.title}_${r.seatLabel}_${rIdx}`}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      r.tone === "shield"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : r.tone === "warn"
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : r.tone === "honest"
                            ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                            : "border-stone-200 bg-stone-100 text-stone-700"
                    }`}
                  >
                    {r.seatLabel}：{r.badge}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {card.topFactors.map((factor, i) => (
          <span
            key={`${factor}_${i}`}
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
                  : `🤝 ${card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席"}共识底线（各方都承认）`}
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-stone-700">
                {card.consensusPoints.map((pt, idx) => (
                  <li key={`${pt}_${idx}`}>• {pt}</li>
                ))}
              </ul>
            </div>
          )}
          {card.coreDivergence && (
            <div className="rounded-2xl border border-violet-200/80 bg-violet-50/50 p-4">
              <h3 className="text-xs font-bold text-violet-900">
                ⚡ 真正吵在哪一层（事实 vs 取舍）
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-violet-950/90">
                {card.coreDivergence}
              </p>
            </div>
          )}
        </div>
      )}

      {card.nextStepActions && card.nextStepActions.length > 0 && (
        <div className="print-avoid-break mt-5 rounded-2xl border border-blue-200/80 bg-blue-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-blue-950">
              {isDebate ? "🧐 一手信源核查与延伸观察" : t.nextStepTitle}
            </h3>
            <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-blue-700">
              {completedIndices.length}/{card.nextStepActions.length} 已完成
            </span>
          </div>
          <ul className="mt-2.5 space-y-2">
            {card.nextStepActions.map((act, idx) => {
              const done = Boolean(checkedActions[idx]);
              return (
                <li key={`${act}_${idx}`}>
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
                    <span className={done ? "text-stone-500 line-through" : ""}>{act}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="print-avoid-break mt-5 rounded-2xl bg-stone-900 px-5 py-4 text-stone-50 print:border print:border-stone-300 print:bg-stone-50 print:text-stone-900">
        <p className="text-xs font-semibold text-amber-300 print:text-amber-800">
          {t.hostNoteTitle}
        </p>
        <p className="mt-1 text-base font-medium leading-relaxed">{card.hostNote}</p>
      </div>

      {/* Deep Review Archive Zone (progressive disclosure on screen, fully expanded in print) */}
      <div className="mt-7 border-t border-[#e5d4ba]/85 pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-xs font-bold tracking-wide text-[#7c5828]">
            📂 深度复盘档案
          </h3>
          <span className="print-hide text-[11px] text-stone-500">
            按需切换深读 · 打印或存 PDF 时两栏将自动完整输出
          </span>
        </div>

        <div
          role="tablist"
          aria-label="深度复盘档案标签页"
          onKeyDown={handleTabKeyDown}
          className="print-hide mt-3 grid grid-cols-1 gap-1.5 rounded-2xl border border-[#e5d4ba]/85 bg-[#f6efe2]/90 p-1.5 sm:grid-cols-2"
        >
          <button
            ref={insightsTabRef}
            id="decision-tab-insights"
            type="button"
            role="tab"
            tabIndex={detailTab === "insights" ? 0 : -1}
            aria-selected={detailTab === "insights"}
            aria-controls="decision-tab-panel-insights"
            onClick={() => setDetailTab("insights")}
            className={`flex min-h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              detailTab === "insights"
                ? "bg-white text-stone-900 shadow-xs ring-1 ring-[#d6be9c]/80"
                : "text-stone-600 hover:bg-white/60 hover:text-stone-900"
            }`}
          >
            <span className="break-words">🕰️ 观点与避坑深读</span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                detailTab === "insights"
                  ? "bg-amber-100/90 text-amber-900"
                  : "bg-stone-200/80 text-stone-600"
              }`}
            >
              {insightsCount}
            </span>
          </button>

          <button
            ref={sourcesTabRef}
            id="decision-tab-sources"
            type="button"
            role="tab"
            tabIndex={detailTab === "sources" ? 0 : -1}
            aria-selected={detailTab === "sources"}
            aria-controls="decision-tab-panel-sources"
            onClick={() => setDetailTab("sources")}
            className={`flex min-h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              detailTab === "sources"
                ? "bg-white text-stone-900 shadow-xs ring-1 ring-[#d6be9c]/80"
                : "text-stone-600 hover:bg-white/60 hover:text-stone-900"
            }`}
          >
            <span className="break-words tabular-nums">
              📎 原帖溯源 ({card.sources.length}) 与延伸讨论
            </span>
            {relatedCount > 0 && (
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  detailTab === "sources"
                    ? "bg-blue-100/90 text-blue-800"
                    : "bg-stone-200/80 text-stone-600"
                }`}
              >
                +{relatedCount}
              </span>
            )}
          </button>
        </div>

        <div
          id="decision-tab-panel-insights"
          role="tabpanel"
          aria-labelledby="decision-tab-insights"
          className={
            detailTab === "insights"
              ? "mt-4 space-y-4"
              : "hidden print:mt-4 print:block print:space-y-4"
          }
        >
          {card.futureLetters && card.futureLetters.length > 0 && (
            <div className="[&>div]:mt-0">
              <TimeCapsuleSection
                letters={card.futureLetters}
                sources={card.sources}
                topicKind={card.topicKind}
              />
            </div>
          )}

          {card.optionFits.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {card.optionFits.map((item, idx) => (
                <div
                  key={`${item.option}_${idx}`}
                  className="rounded-2xl border border-stone-200/90 bg-white/95 p-4"
                >
                  <h3 className="text-sm font-bold text-stone-900">{item.option}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{item.bestFor}</p>
                </div>
              ))}
            </div>
          )}

          {card.resonatedPoints && card.resonatedPoints.length > 0 && (
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
              <h3 className="text-sm font-bold text-emerald-900">
                {isDebate ? "💡 本场最具启发的一线亲历者原话" : t.resonatedSectionTitle}
              </h3>
              <ul className="mt-2 space-y-2 text-sm text-emerald-950/90">
                {card.resonatedPoints.map((pt) => (
                  <li
                    key={pt.turnId}
                    className="rounded-xl bg-white/80 px-3 py-2 text-xs leading-relaxed"
                  >
                    <span className="font-bold text-stone-900">{pt.speakerName}：</span>
                    {pt.excerpt}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="print-avoid-break rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <h3 className="text-sm font-bold text-amber-900">
              {isDebate ? "⚠️ 讨论中最容易踩的 3 个认知误区" : t.pitfallsTitle}
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-amber-950/90">
              {card.commonPitfalls.map((pit, idx) => (
                <li key={`${pit}_${idx}`}>{pit}</li>
              ))}
            </ol>
          </div>

          {card.unverifiedGaps && card.unverifiedGaps.length > 0 && (
            <div className="rounded-2xl border border-stone-200/90 bg-stone-50/90 p-4">
              <h3 className="text-xs font-bold text-stone-800">
                {isDebate
                  ? "🔍 公开讨论尚待验证的盲区（诚实边界 · 需持续观察）"
                  : "❓ 过来人替你定不了的盲区（诚实边界 · 需亲自核实）"}
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-stone-600">
                {card.unverifiedGaps.map((gap, idx) => (
                  <li key={`${gap}_${idx}`}>• {gap}</li>
                ))}
              </ul>
            </div>
          )}

          {card.zhidaPerspective && (
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                {t.zhidaTitle}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-700">
                {card.zhidaPerspective}
              </p>
            </div>
          )}
        </div>

        <div
          id="decision-tab-panel-sources"
          role="tabpanel"
          aria-labelledby="decision-tab-sources"
          className={
            detailTab === "sources"
              ? "mt-4 print:mt-6 print:border-t print:border-stone-200 print:pt-4"
              : "hidden print:mt-6 print:block print:border-t print:border-stone-200 print:pt-4"
          }
        >
          <div className="rounded-2xl border border-stone-200/80 bg-white/85 p-4">
            <p className="text-xs font-semibold text-stone-600">
              {t.sourcesTitle(card.sources.length)}
            </p>
            <ul className="mt-2.5 space-y-2">
              {card.sources.map((src) => (
                <li
                  key={src.sourceId}
                  className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 break-words text-xs leading-relaxed text-stone-600"
                >
                  {src.origin === "direct_question" && (
                    <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
                      原问题直连
                    </span>
                  )}
                  {src.mentionedYear && (
                    <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-stone-600">
                      📅 {src.mentionedYear}
                    </span>
                  )}
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-stone-300 hover:text-blue-700"
                  >
                    《{src.title}》 — {src.authorName}
                    {src.voteUpCount > 0 ? (
                      <>
                        （<span className="tabular-nums">{src.voteUpCount}</span> 赞）
                      </>
                    ) : (
                      "（原问题直连回答）"
                    )}{" "}
                    ↗
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {card.relatedQuestions && card.relatedQuestions.length > 0 && (
            <div className="mt-4 rounded-2xl border border-stone-200/80 bg-white/85 p-4">
              <p className="text-xs font-semibold text-stone-700">
                {isDebate ? "延伸讨论 · 知乎上大家还在热议的相关问题" : t.relatedTitle}
              </p>
              <ul className="mt-2 space-y-1.5">
                {card.relatedQuestions.map((q, idx) => (
                  <li key={`${q.url}_${idx}`} className="break-words text-xs leading-relaxed">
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

          <p className="mt-4 text-[11px] leading-relaxed text-stone-500">{t.disclaimer}</p>
        </div>
      </div>

      {exportToast &&
        !copied &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="print-hide fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-stone-200 bg-stone-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md"
          >
            <span>{exportToast}</span>
          </div>,
          document.body
        )}

      {copied &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="print-hide fixed bottom-5 left-1/2 z-50 flex w-[min(92vw,520px)] -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-300/90 bg-emerald-50/95 px-4 py-2.5 text-xs text-emerald-950 shadow-xl shadow-emerald-950/15 backdrop-blur-md"
          >
            <span className="min-w-0 flex-1 font-medium leading-relaxed">
              ✓ 知乎想法文案已复制到剪贴板，可直接粘贴
              {isDebate ? "发布给同样关注这个话题的朋友" : "发布给同样纠结的朋友"}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <a
                href="https://www.zhihu.com/pin"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-7 items-center rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                去知乎发想法 ↗
              </a>
              <button
                type="button"
                aria-label="关闭提示"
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
