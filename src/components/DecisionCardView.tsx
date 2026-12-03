"use client";

import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Flame,
  FolderOpen,
  Handshake,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  Paperclip,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { MESSAGES } from "@/lib/i18n/messages";
import {
  downloadDecisionCardPng,
  downloadMinutesMarkdown,
  downloadReviewIcs,
} from "@/lib/roundtable/card-export";
import { copyTextToClipboard } from "@/lib/roundtable/clipboard";
import type { DecisionCard, RoundtableTurn } from "@/lib/roundtable/types";
import { DecisionExportBar } from "./DecisionExportBar";
import { LeaningTrajectoryCard } from "./LeaningTrajectoryCard";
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
  const [detailTab, setDetailTab] = useState<"insights" | "sources">("insights");
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(initialCompletedActions.map((i) => [i, true]))
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insightsTabRef = useRef<HTMLButtonElement | null>(null);
  const sourcesTabRef = useRef<HTMLButtonElement | null>(null);
  const t = MESSAGES;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleSavePng = async () => {
    const ok = await downloadDecisionCardPng(card, completedIndices);
    if (ok) {
      toast.success("高清海报已保存到本地");
    } else {
      toast.error("海报导出失败，请稍后重试");
    }
  };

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
      trimmedDeepLink
        ? `${isDebate ? "👇 围观/复现同款知乎一线观点圆桌：" : "👇 围观/复现同款知乎过来人圆桌："}${trimmedDeepLink}`
        : "",
      `#知乎黑客松 2026 #纠结圆桌`,
    ]
      .filter(Boolean)
      .join("\n");
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      toast.error("复制失败，请手动复制文案");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 3000);
    toast.success("知乎想法文案已复制到剪贴板", {
      description: isDebate
        ? "可直接粘贴发布给同样关注这个话题的朋友"
        : "可直接粘贴发布给同样纠结的朋友",
      duration: 5000,
      action: {
        label: "去知乎发想法 ↗",
        onClick: () => {
          window.open("https://www.zhihu.com/pin", "_blank", "noopener,noreferrer");
        },
      },
    });
  };

  return (
    <section className="decision-card-printable salon-desk-card relative rounded-[28px] border-2 border-[#d4b88f]/90 bg-gradient-to-br from-[#fffdf9] via-[#fdfbf6] to-[#f4ead9] p-4 sm:p-8">
      <span
        aria-hidden="true"
        className="print-hide pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent"
      />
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
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1763e8] px-3 py-1 text-xs font-semibold text-white shadow-2xs">
            <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>{isDebate ? "多方观点复盘卡" : t.cardBadge}</span>
          </span>
          <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-[#d4b88f]/90 bg-[#faf7f2] px-2.5 py-1 text-[11px] font-medium text-[#8b5e2b]">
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
            <span aria-hidden="true" className="text-[#c89d66]">
              ·
            </span>
            <span>
              溯源 <strong className="font-semibold tabular-nums">{card.sources.length}</strong>{" "}
              篇原帖
            </span>
          </span>
        </div>

        <DecisionExportBar
          dilemmaTitle={card.dilemmaTitle}
          isDebate={isDebate}
          copied={copied}
          onSavePng={() => void handleSavePng()}
          onCopyShare={handleCopyShare}
          onExportMarkdown={() => {
            downloadMinutesMarkdown(card, turns, completedIndices);
            toast.success("Markdown 纪要已导出");
          }}
          onExportIcs={() => {
            downloadReviewIcs(card);
            toast.success("7 日复盘日历已导出");
          }}
          onPrint={() => window.print()}
          onBackToRoundtable={onBackToRoundtable}
          onReopenTopic={onReopenTopic}
          onRestart={onRestart}
        />
      </div>

      <div className="mt-4 border-t border-[#ebe1d0] pt-4">
        <h2 className="font-editorial break-words text-[22px] font-bold leading-[1.24] tracking-[-0.015em] text-[#1c1917] sm:text-[28px]">
          {card.dilemmaTitle}
        </h2>
      </div>

      {card.leaning && (
        <LeaningTrajectoryCard
          leaning={card.leaning}
          isDebate={isDebate}
          onRecordReturnCheckIn={onRecordReturnCheckIn}
        />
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
            <span className="inline-flex min-w-0 items-center gap-1.5 break-words text-xs font-bold leading-snug">
              <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{listeningMirror.headline}</span>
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
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <Flame className="h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.9} aria-hidden="true" />
              <span>本场现实变数压测实录（按知乎原帖抗压边界）</span>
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
                {shock.reactions.map((r, rIdx) => {
                  const cleanBadge = r.badge.replace(/^(?:🛡️|⚠️|🧭|💬)\s*/u, "");
                  return (
                    <span
                      key={`${shock.title}_${r.seatLabel}_${rIdx}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        r.tone === "shield"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : r.tone === "warn"
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : r.tone === "honest"
                              ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                              : "border-[#dfd2be] bg-[#faf7f2] text-[#3d3833]"
                      }`}
                    >
                      {r.tone === "shield" ? (
                        <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      ) : r.tone === "warn" ? (
                        <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      ) : r.tone === "honest" ? (
                        <Compass className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      ) : (
                        <MessageSquare className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      <span>
                        {r.seatLabel}：{cleanBadge}
                      </span>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {card.topFactors.map((factor, i) => (
          <span
            key={`${factor}_${i}`}
            className="rounded-lg border border-[#dfd2be] bg-[#fffdf9] px-3 py-1 text-xs font-semibold tabular-nums text-[#1c1917]"
          >
            #{i + 1} {factor}
          </span>
        ))}
      </div>

      {(card.consensusPoints?.length || card.coreDivergence) && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {card.consensusPoints && card.consensusPoints.length > 0 && (
            <div className="salon-card-subtle rounded-2xl border border-[#dfd2be] bg-[#faf7f2] p-4">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1c1917]">
                <Handshake className="h-3.5 w-3.5 shrink-0 text-[#8b5e2b]" strokeWidth={1.85} aria-hidden="true" />
                <span>
                  {card.participatingSeatCount &&
                  card.totalSeatCount &&
                  card.participatingSeatCount < card.totalSeatCount
                    ? `已发言 ${card.participatingSeatCount} 席共识（另 ${card.totalSeatCount - card.participatingSeatCount} 席尚未发言，可返回圆桌听完）`
                    : `${card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席"}共识底线（各方都承认）`}
                </span>
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#3d3833]">
                {card.consensusPoints.map((pt, idx) => (
                  <li key={`${pt}_${idx}`}>• {pt}</li>
                ))}
              </ul>
            </div>
          )}
          {card.coreDivergence && (
            <div className="salon-card-subtle rounded-2xl border border-violet-200/80 bg-violet-50/50 p-4">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-900">
                <Zap className="h-3.5 w-3.5 shrink-0 text-violet-700" strokeWidth={1.9} aria-hidden="true" />
                <span>真正吵在哪一层（事实 vs 取舍）</span>
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-violet-950/90">
                {card.coreDivergence}
              </p>
            </div>
          )}
        </div>
      )}

      {card.nextStepActions && card.nextStepActions.length > 0 && (
        <div className="print-avoid-break mt-5 rounded-2xl border border-[#1763e8]/25 bg-[#eaf2ff]/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1c1917]">
              {isDebate ? (
                <Search className="h-4 w-4 shrink-0 text-[#1763e8]" strokeWidth={1.9} aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1763e8]" strokeWidth={1.9} aria-hidden="true" />
              )}
              <span>{isDebate ? "一手信源核查与延伸观察" : t.nextStepTitle}</span>
            </h3>
            <span className="rounded-full border border-[#1763e8]/20 bg-[#fffdf9] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#1354c7]">
              {completedIndices.length}/{card.nextStepActions.length} 已完成
            </span>
          </div>
          <ul className="mt-2.5 space-y-2">
            {card.nextStepActions.map((act, idx) => {
              const done = Boolean(checkedActions[idx]);
              return (
                <li key={`${act}_${idx}`}>
                  <label className="flex min-h-9 cursor-pointer items-start gap-2.5 rounded-xl border border-[#ebe1d0]/80 bg-[#fffdf9] px-3 py-2 text-xs leading-relaxed text-[#292524] transition-colors hover:bg-white">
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
                      className="mt-0.5 rounded border-[#dfd2be] text-[#1763e8]"
                    />
                    <span className={done ? "text-[#8c847a] line-through" : ""}>{act}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="print-avoid-break relative mt-5 overflow-hidden rounded-2xl border border-[#c89d66]/35 bg-[#1c1917] px-5 py-4 text-[#fbf7ef] shadow-[0_12px_30px_-18px_rgba(28,25,23,0.45)] print:border print:border-[#dfd2be] print:bg-[#faf7f2] print:text-[#1c1917] print:shadow-none">
        <span
          aria-hidden="true"
          className="print-hide pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/80 to-transparent"
        />
        <p className="text-xs font-semibold tracking-[0.06em] text-[#e5be84] print:text-[#8b5e2b]">
          {t.hostNoteTitle}
        </p>
        <p className="font-editorial mt-1.5 text-[16px] font-medium leading-[1.68] text-[#fbf7ef] print:text-[#1c1917]">
          {card.hostNote}
        </p>
      </div>

      {/* Deep Review Archive Zone (progressive disclosure on screen, fully expanded in print) */}
      <div className="mt-7 border-t border-[#ebe1d0] pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.06em] text-[#8b5e2b]">
            <FolderOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>深度复盘档案</span>
          </h3>
          <span className="print-hide text-[11px] text-[#6c655d]">
            按需切换深读 · 打印或存 PDF 时两栏将自动完整输出
          </span>
        </div>

        <div
          role="tablist"
          aria-label="深度复盘档案标签页"
          onKeyDown={handleTabKeyDown}
          className="print-hide mt-3 grid grid-cols-1 gap-1.5 rounded-2xl border border-[#dfd2be] bg-[#f4ece0]/90 p-1.5 sm:grid-cols-2"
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
            className={`tactile-btn flex min-h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
              detailTab === "insights"
                ? "bg-white text-[#1c1917] shadow-xs ring-1 ring-[#d4b88f]/75"
                : "text-[#6c655d] hover:bg-white/60 hover:text-[#1c1917]"
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="break-words">观点与避坑深读</span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                detailTab === "insights"
                  ? "bg-amber-100/90 text-amber-900"
                  : "bg-[#e8dcc8] text-[#6c655d]"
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
            className={`tactile-btn flex min-h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
              detailTab === "sources"
                ? "bg-white text-[#1c1917] shadow-xs ring-1 ring-[#d4b88f]/75"
                : "text-[#6c655d] hover:bg-white/60 hover:text-[#1c1917]"
            }`}
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="break-words tabular-nums">
              原帖溯源 ({card.sources.length}) 与延伸讨论
            </span>
            {relatedCount > 0 && (
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  detailTab === "sources"
                    ? "bg-[#eaf2ff] text-[#1354c7]"
                    : "bg-[#e8dcc8] text-[#6c655d]"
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
                  className="salon-card-subtle rounded-2xl border border-[#dfd2be] bg-[#fffdf9] p-4"
                >
                  <h3 className="text-sm font-bold text-[#1c1917]">{item.option}</h3>
                  <p className="mt-1.5 text-[14px] leading-[1.65] text-[#3d3833]">{item.bestFor}</p>
                </div>
              ))}
            </div>
          )}

          {card.resonatedPoints && card.resonatedPoints.length > 0 && (
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                <Lightbulb className="h-4 w-4 shrink-0 text-emerald-700" strokeWidth={1.9} aria-hidden="true" />
                <span>{isDebate ? "本场最具启发的一线亲历者原话" : t.resonatedSectionTitle}</span>
              </h3>
              <ul className="mt-2 space-y-2 text-sm text-emerald-950/90">
                {card.resonatedPoints.map((pt) => (
                  <li
                    key={pt.turnId}
                    className="rounded-xl border border-emerald-200/60 bg-[#fffdf9] px-3 py-2 text-xs leading-relaxed text-[#292524]"
                  >
                    <span className="font-bold text-[#1c1917]">{pt.speakerName}：</span>
                    {pt.excerpt}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="print-avoid-break rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.9} aria-hidden="true" />
              <span>{isDebate ? "讨论中最容易踩的认知误区" : t.pitfallsTitle}</span>
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[14px] leading-[1.65] text-amber-950/90">
              {card.commonPitfalls.map((pit, idx) => (
                <li key={`${pit}_${idx}`}>{pit}</li>
              ))}
            </ol>
          </div>

          {card.unverifiedGaps && card.unverifiedGaps.length > 0 && (
            <div className="rounded-2xl border border-[#dfd2be] bg-[#faf7f2] p-4">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1c1917]">
                {isDebate ? (
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#6c655d]" strokeWidth={1.85} aria-hidden="true" />
                ) : (
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#6c655d]" strokeWidth={1.85} aria-hidden="true" />
                )}
                <span>
                  {isDebate
                    ? "公开讨论尚待验证的盲区（诚实边界 · 需持续观察）"
                    : "过来人替你定不了的盲区（诚实边界 · 需亲自核实）"}
                </span>
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#6c655d]">
                {card.unverifiedGaps.map((gap, idx) => (
                  <li key={`${gap}_${idx}`}>• {gap}</li>
                ))}
              </ul>
            </div>
          )}

          {card.zhidaPerspective && (
            <div className="rounded-2xl border border-indigo-200/75 bg-indigo-50/55 p-4">
              <h3 className="text-xs font-semibold tracking-[0.04em] text-indigo-800">
                {t.zhidaTitle}
              </h3>
              <p className="mt-1.5 text-[14px] leading-[1.68] text-[#292524]">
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
              ? "mt-4 print:mt-6 print:border-t print:border-[#dfd2be] print:pt-4"
              : "hidden print:mt-6 print:block print:border-t print:border-[#dfd2be] print:pt-4"
          }
        >
          <div className="salon-card-subtle rounded-2xl border border-[#dfd2be] bg-[#fffdf9] p-4">
            <p className="text-xs font-semibold text-[#3d3833]">
              {t.sourcesTitle(card.sources.length)}
            </p>
            <ul className="mt-2.5 space-y-2">
              {card.sources.map((src) => (
                <li
                  key={src.sourceId}
                  className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 break-words text-xs leading-relaxed text-[#3d3833]"
                >
                  {src.origin === "direct_question" && (
                    <span className="shrink-0 rounded-full bg-[#eaf2ff] px-1.5 py-0.5 text-[11px] font-medium text-[#1354c7]">
                      原问题直连
                    </span>
                  )}
                  {src.mentionedYear && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f4ece0] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#6c655d]">
                      <Calendar className="h-3 w-3 shrink-0 text-[#8c847a]" strokeWidth={1.85} aria-hidden="true" />
                      <span>{src.mentionedYear}</span>
                    </span>
                  )}
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-baseline gap-0.5 underline decoration-[#c89d66]/60 hover:text-[#1763e8]"
                  >
                    <span>
                      《{src.title}》 — {src.authorName}
                      {src.voteUpCount > 0 ? (
                        <>
                          （<span className="tabular-nums">{src.voteUpCount}</span> 赞）
                        </>
                      ) : src.origin === "direct_question" ? (
                        "（原问题直连回答）"
                      ) : (
                        "（知乎站内回答）"
                      )}
                    </span>
                    <ArrowUpRight className="inline h-3 w-3 shrink-0 self-center" strokeWidth={1.9} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {card.relatedQuestions && card.relatedQuestions.length > 0 && (
            <div className="salon-card-subtle mt-4 rounded-2xl border border-[#dfd2be] bg-[#fffdf9] p-4">
              <p className="text-xs font-semibold text-[#1c1917]">
                {isDebate ? "延伸讨论 · 知乎上大家还在热议的相关问题" : t.relatedTitle}
              </p>
              <ul className="mt-2 space-y-1.5">
                {card.relatedQuestions.map((q, idx) => (
                  <li key={`${q.url}_${idx}`} className="break-words text-xs leading-relaxed">
                    <a
                      href={q.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#1763e8] hover:text-[#1354c7] hover:underline"
                    >
                      <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>{q.title}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-[#8c847a]">{t.disclaimer}</p>
        </div>
      </div>
    </section>
  );
}
