"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  Armchair,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Ear,
  Eye,
  Flame,
  Lightbulb,
  Plus,
  Scale,
  Search,
  Swords,
  TrendingDown,
  X,
  Zap,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { buildCustomShockScenario, isValidClashPair } from "@/lib/roundtable/bias-mirror";
import { SEAT_PALETTE } from "@/lib/roundtable/constants";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  RoundtableSeat,
  SourceReference,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";
import { FocusLensPanel } from "./FocusLensPanel";
import type { KanshanMood } from "./KanshanHost";
import { SeatChairCard, VoiceBars, type SeatShockTag } from "./SeatChairCard";
import { KANSHAN_MOOD_GIF } from "./StagePreviewCard";
import { TabletopArt } from "./TabletopArt";

interface BiasNudgeInfo {
  key: string;
  kind: string;
  message: string;
  suggestedSeatId: string;
  suggestedSeatLabel: string;
  ctaLabel: string;
  prompt: string;
}

interface ShockScenarioItem {
  id: string;
  badge: string;
  title: string;
  impactHint: string;
  prompt: string;
}

interface ClashPairInfo {
  fromIdx: number;
  toIdx: number;
  label?: string;
}

interface RoundtableStageProps {
  breakdown?: DilemmaBreakdown | null;
  topicSummary?: string;
  seats: RoundtableSeat[];
  spokenSeatIds?: ReadonlySet<string>;
  kanshanMood: KanshanMood;
  speakingSpeakerType?: "host" | "seat" | null;
  speakingSeatId?: string | null;
  targetSeatId?: string;
  activeQuote?: string;
  modeLabel?: string;
  evidenceAudit?: EvidenceAudit | null;
  isBusy?: boolean;
  leaning?: UserLeaningSnapshot;
  showLeaningNudge?: boolean;
  onChangeLeaning?: (val: number) => void;
  onSelectSeat?: (seatId: string) => void;
  onOpenSources?: (sources: SourceReference[], seatLabel?: string) => void;
  onAskWithWeights?: (prompt: string, topSeatId?: string) => void;
  biasNudge?: BiasNudgeInfo | null;
  onAcceptBiasNudge?: (prompt: string, seatId: string) => void;
  onDismissBiasNudge?: () => void;
  shockScenarios?: ShockScenarioItem[];
  activeShockTitle?: string | null;
  onTriggerShock?: (scenario: { id: string; title: string; prompt: string }) => void;
  clashPair?: ClashPairInfo | null;
  seatShockTags?: Record<string, SeatShockTag>;
  activeUserName?: string | null;
}

const RAY_POINTS = [
  { idx: 0, x1: 170, y1: 80 },
  { idx: 1, x1: 430, y1: 80 },
  { idx: 2, x1: 170, y1: 220 },
  { idx: 3, x1: 430, y1: 220 },
] as const;

function BiasNudgeCard({
  nudge,
  onAccept,
  onDismiss,
}: {
  nudge: BiasNudgeInfo;
  onAccept?: (prompt: string, seatId: string) => void;
  onDismiss?: () => void;
}) {
  return (
    <div className="stage-fade-in w-full max-w-[460px] rounded-2xl border border-indigo-200/85 bg-gradient-to-r from-indigo-50/90 via-[#fdfbf7] to-amber-50/85 px-3.5 py-2.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-indigo-900">
          <Eye className="h-3.5 w-3.5 shrink-0 text-indigo-700" strokeWidth={1.9} aria-hidden="true" />
          <span>刘看山 · 防偏听提醒</span>
        </span>
        {onDismiss && (
          <button
            type="button"
            aria-label="收起提醒"
            onClick={onDismiss}
            className="tactile-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-stone-500 hover:bg-stone-200/70 hover:text-stone-800"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-stone-700">{nudge.message}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] text-stone-500">
          建议倾听：{nudge.suggestedSeatLabel}
        </span>
        <button
          type="button"
          onClick={() => onAccept?.(nudge.prompt, nudge.suggestedSeatId)}
          className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white shadow-2xs hover:bg-indigo-700"
        >
          <Ear className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>{nudge.ctaLabel.replace(/^👂\s*/u, "")}</span>
        </button>
      </div>
    </div>
  );
}

export function RoundtableStage({
  breakdown = null,
  topicSummary,
  seats,
  spokenSeatIds,
  kanshanMood,
  speakingSpeakerType = null,
  speakingSeatId = null,
  targetSeatId = "",
  activeQuote,
  modeLabel,
  evidenceAudit,
  isBusy = false,
  leaning,
  showLeaningNudge = false,
  onChangeLeaning,
  onSelectSeat,
  onOpenSources,
  onAskWithWeights,
  biasNudge = null,
  onAcceptBiasNudge,
  onDismissBiasNudge,
  shockScenarios,
  activeShockTitle = null,
  onTriggerShock,
  clashPair = null,
  seatShockTags,
  activeUserName = null,
}: RoundtableStageProps) {
  const [viewMode, setViewMode] = useState<"spatial" | "compare">("spatial");
  const [showAuditDetails, setShowAuditDetails] = useState(false);
  const [showCustomShock, setShowCustomShock] = useState(false);
  const [customShockInput, setCustomShockInput] = useState("");
  const spatialTabRef = useRef<HTMLButtonElement>(null);
  const compareTabRef = useRef<HTMLButtonElement>(null);
  const stageUid = useId();
  const clashGradId = `${stageUid}-clash`;
  const spatialTabId = `${stageUid}-tab-spatial`;
  const compareTabId = `${stageUid}-tab-compare`;
  const spatialPanelId = `${stageUid}-panel-spatial`;
  const comparePanelId = `${stageUid}-panel-compare`;
  const t = MESSAGES;
  const isDebate = breakdown?.topicKind === "public_debate";
  const hasCompareView = Boolean(breakdown);
  const effectiveViewMode: "spatial" | "compare" =
    viewMode === "compare" && hasCompareView ? "compare" : "spatial";

  const handleViewTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!hasCompareView) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next: "spatial" | "compare" = effectiveViewMode === "spatial" ? "compare" : "spatial";
      setViewMode(next);
      (next === "spatial" ? spatialTabRef : compareTabRef).current?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      setViewMode("spatial");
      spatialTabRef.current?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      setViewMode("compare");
      compareTabRef.current?.focus();
    }
  };
  const activeSeatIdx = seats.findIndex((s) => s.seatId === speakingSeatId);
  const targetSeatIdx = seats.findIndex((s) => s.seatId === targetSeatId);
  const spotlightAngle =
    speakingSpeakerType === "host"
      ? 0
      : activeSeatIdx >= 0
        ? SEAT_PALETTE[activeSeatIdx % SEAT_PALETTE.length].angle
        : targetSeatIdx >= 0
          ? SEAT_PALETTE[targetSeatIdx % SEAT_PALETTE.length].angle
          : null;

  const isHostSpeaking = speakingSpeakerType === "host";
  const targetSeat = seats.find((s) => s.seatId === targetSeatId);
  const speakingSeat = seats.find((s) => s.seatId === speakingSeatId);

  const hasValidClash = isValidClashPair(clashPair);

  const clashFromRay = hasValidClash && clashPair ? RAY_POINTS[clashPair.fromIdx] : null;
  const clashToRay = hasValidClash && clashPair ? RAY_POINTS[clashPair.toIdx] : null;
  const isSameLeftClash =
    hasValidClash && clashPair !== null && clashPair.fromIdx % 2 === 0 && clashPair.toIdx % 2 === 0;
  const isSameRightClash =
    hasValidClash && clashPair !== null && clashPair.fromIdx % 2 === 1 && clashPair.toIdx % 2 === 1;
  const clashCtrlX = isSameLeftClash ? 210 : isSameRightClash ? 390 : 300;
  const clashCtrlY = isSameLeftClash || isSameRightClash ? 150 : 118;
  const showBiasNudge = Boolean(biasNudge) && !isBusy && effectiveViewMode === "spatial";
  const trimmedUserName = activeUserName?.trim() || "";
  const trimmedShockTitle = activeShockTitle?.trim() || "";

  const sentimentCounts = seats.reduce(
    (acc, s) => {
      const sent = s.experiences[0]?.outcomeSentiment ?? "mixed";
      acc[sent] += 1;
      return acc;
    },
    { positive: 0, mixed: 0, regret: 0 }
  );

  const leftSeats = [seats[0], seats[2]].filter((s): s is RoundtableSeat => Boolean(s));
  const rightSeats = [seats[1], seats[3]].filter((s): s is RoundtableSeat => Boolean(s));
  const bestMatchSeatId = seats.find((s) => s.matchTier === "high")?.seatId ?? null;

  return (
    <div className="roundtable-arena-wrap salon-desk-card relative overflow-hidden rounded-[28px] border border-[#dcc8a9]/90 bg-gradient-to-b from-[#fffdf9] via-[#fbf7ef] to-[#f4ebdc]/85 p-4 sm:p-5">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/75 to-transparent"
      />
      {/* Decluttered Top Status Bar: 2 sharp views + single-line expandable evidence pill */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/15" />
          <span className="text-xs font-bold text-stone-900">
            {isDebate
              ? `圆桌现场 · ${seats.length} 位知乎答主已入座`
              : t.seatStageTitle(seats.length)}
          </span>
          {spokenSeatIds && seats.length > 0 && (
            <span className="rounded-full border border-[#e6d9c4] bg-white/95 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-stone-700 shadow-2xs">
              已发言 {Math.min(spokenSeatIds.size, seats.length)}/{seats.length}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {evidenceAudit && (
            <button
              type="button"
              aria-expanded={showAuditDetails}
              onClick={() => setShowAuditDetails((prev) => !prev)}
              className="tactile-btn inline-flex items-center gap-1 rounded-full border border-[#dfd1bc] bg-white/95 px-2.5 py-1 text-[11px] font-medium tabular-nums text-stone-700 hover:border-blue-300 hover:text-blue-700"
            >
              <Search className="h-3 w-3 shrink-0 text-stone-500" strokeWidth={1.85} aria-hidden="true" />
              <span>
                {evidenceAudit.seatSourceCount} 篇知乎原帖
                {evidenceAudit.totalVotes > 0
                  ? ` · ${evidenceAudit.totalVotes.toLocaleString()}赞`
                  : ""}
              </span>
              {showAuditDetails ? (
                <ChevronUp className="h-3 w-3 shrink-0 text-stone-500" strokeWidth={2} aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3 shrink-0 text-stone-500" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}
          <div
            role="tablist"
            aria-label="圆桌视图切换"
            className="inline-flex rounded-full border border-stone-200 bg-white p-0.5 text-xs"
          >
            <button
              ref={spatialTabRef}
              id={spatialTabId}
              type="button"
              role="tab"
              aria-selected={effectiveViewMode === "spatial"}
              aria-controls={spatialPanelId}
              tabIndex={effectiveViewMode === "spatial" ? 0 : -1}
              onKeyDown={handleViewTabKeyDown}
              onClick={() => setViewMode("spatial")}
              className={`tactile-btn inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                effectiveViewMode === "spatial"
                  ? "bg-stone-900 text-white"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <Armchair className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>围坐圆桌</span>
            </button>
            {hasCompareView && (
              <button
                ref={compareTabRef}
                id={compareTabId}
                type="button"
                role="tab"
                aria-selected={effectiveViewMode === "compare"}
                aria-controls={comparePanelId}
                tabIndex={effectiveViewMode === "compare" ? 0 : -1}
                onKeyDown={handleViewTabKeyDown}
                onClick={() => setViewMode("compare")}
                className={`tactile-btn inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                  effectiveViewMode === "compare"
                    ? "bg-blue-600 text-white"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>理性对照</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Expandable White-Box Evidence Funnel & Sentiment Distribution */}
      {showAuditDetails && evidenceAudit && (
        <div className="stage-fade-in mb-3 space-y-2 rounded-2xl border border-stone-200/80 bg-white/90 px-3.5 py-2.5 text-xs tabular-nums text-stone-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-stone-800">白盒漏斗：</span>
              <span>实查知乎 {evidenceAudit.rawFetched} 帖</span>
              <span className="text-stone-300">→</span>
              <span>
                去重/去噪 {evidenceAudit.dedupOrFiltered} 帖（候选 {evidenceAudit.candidatesKept} 篇）
              </span>
              <span className="text-stone-300">→</span>
              <span className="font-semibold text-blue-700">
                入座 {evidenceAudit.seatSourceCount} 篇原帖
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                {t.positiveTag} {sentimentCounts.positive}
              </span>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-700">
                {t.mixedTag} {sentimentCounts.mixed}
              </span>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                {t.regretTag} {sentimentCounts.regret}
              </span>
              {modeLabel && (
                <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-stone-600">
                  {modeLabel}
                </span>
              )}
            </div>
          </div>

          {(evidenceAudit.directSourceCount ?? 0) > 0 &&
            (evidenceAudit.supplementSourceCount ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-stone-100 pt-2 text-[11px] text-stone-600">
                <span className="font-semibold text-stone-700">来源血统：</span>
                <span>
                  <span className="font-medium text-blue-700">
                    原问题答主 {evidenceAudit.directSourceCount} 篇
                  </span>
                  {" + "}
                  <span className="font-medium text-stone-700">
                    站内延伸补充 {evidenceAudit.supplementSourceCount} 篇
                  </span>
                </span>
              </div>
            )}

          {evidenceAudit.temporalWarning && (
            <div className="flex items-start gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50/85 px-3 py-1.5 text-[11px] leading-relaxed text-amber-950">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.85} aria-hidden="true" />
              <span>{evidenceAudit.temporalWarning}</span>
            </div>
          )}
        </div>
      )}

      {/* Honest Sample-Skew Warning (never pretends false balance) */}
      {evidenceAudit?.sampleSkewWarning && (
        <div className="mb-3 rounded-2xl border border-amber-300/80 bg-amber-50/85 px-3.5 py-2 text-xs leading-relaxed text-amber-950">
          {evidenceAudit.sampleSkewWarning}
        </div>
      )}

      {/* === UNIFIED RATIONAL COMPARISON VIEW (Focus Lens + Ranked 4-Seat Matrix) === */}
      {effectiveViewMode === "compare" && breakdown ? (
        <div id={comparePanelId} role="tabpanel" aria-labelledby={compareTabId}>
          <FocusLensPanel
            key={breakdown.summary}
            breakdown={breakdown}
            seats={seats}
            targetSeatId={targetSeatId}
            isBusy={isBusy}
            onSelectSeat={(seatId) => {
              onSelectSeat?.(seatId);
              setViewMode("spatial");
            }}
            onOpenSources={onOpenSources}
            onAskWithWeights={(prompt, topSeatId) => {
              setViewMode("spatial");
              onAskWithWeights?.(prompt, topSeatId);
            }}
          />
        </div>
      ) : (
        <div id={spatialPanelId} role="tabpanel" aria-labelledby={spatialTabId}>
      {/* === SPATIAL CIRCULAR ROUNDTABLE (@container >= 620px) === */}
      <div className="roundtable-spatial">
        <div className="flex flex-col items-center gap-3.5">
          {/* 12 o'clock: Liu Kanshan Host Chair */}
          <div
            className={`flex items-center gap-3 rounded-2xl border bg-white/95 px-4 py-2 shadow-sm transition-[border-color,box-shadow] ${
              isHostSpeaking
                ? "border-blue-400 ring-2 ring-blue-500/40"
                : "border-stone-200/90"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={KANSHAN_MOOD_GIF[kanshanMood]}
              alt="刘看山主持人"
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-xl bg-blue-50/70 object-contain"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-stone-900">刘看山</span>
                <span className="whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  {t.hostRole}
                </span>
                {isHostSpeaking && <VoiceBars colorClass="bg-blue-600" />}
              </div>
              <p className="mt-0.5 text-xs text-stone-500">
                {isHostSpeaking
                  ? "正在主持串场…"
                  : speakingSeat
                    ? `正在倾听「${speakingSeat.label}」发言`
                    : "点击四周席位可点名追问"}
              </p>
            </div>
          </div>

          {/* 12 o'clock Anti-Confirmation-Bias Micro-Nudge */}
          {showBiasNudge && biasNudge && (
            <BiasNudgeCard
              nudge={biasNudge}
              onAccept={onAcceptBiasNudge}
              onDismiss={onDismissBiasNudge}
            />
          )}

          {/* 3-Column Spatial Ring with active speaking / targeting / clash sight-lines */}
          <div className="relative grid w-full grid-cols-[minmax(0,1fr)_208px_minmax(0,1fr)] items-center gap-2.5">
            <svg
              aria-hidden="true"
              viewBox="0 0 600 300"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              {clashFromRay && clashToRay && (
                <defs>
                  <linearGradient
                    id={clashGradId}
                    x1={clashFromRay.x1}
                    y1={clashFromRay.y1}
                    x2={clashToRay.x1}
                    y2={clashToRay.y1}
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#e11d48" />
                    <stop offset="100%" stopColor="#1763e8" />
                  </linearGradient>
                </defs>
              )}
              {RAY_POINTS.map((ray) => {
                const seat = seats[ray.idx];
                if (!seat) return null;
                const isActiveRay =
                  speakingSeatId === seat.seatId || targetSeatId === seat.seatId;
                return (
                  <line
                    key={ray.idx}
                    x1={ray.x1}
                    y1={ray.y1}
                    x2={300}
                    y2={150}
                    stroke={isActiveRay ? "#1763e8" : "#c89d66"}
                    strokeWidth={isActiveRay ? 2.4 : 1.2}
                    strokeDasharray={isActiveRay ? undefined : "4 4"}
                    opacity={isActiveRay ? 0.88 : 0.45}
                    className={isActiveRay ? "active-ray-line" : undefined}
                  />
                );
              })}
              {clashFromRay && clashToRay && (
                <g>
                  <path
                    d={`M ${clashFromRay.x1} ${clashFromRay.y1} Q ${clashCtrlX} ${clashCtrlY} ${clashToRay.x1} ${clashToRay.y1}`}
                    stroke={`url(#${clashGradId})`}
                    strokeWidth={6}
                    strokeOpacity={0.14}
                    strokeLinecap="round"
                    fill="none"
                  />
                  <path
                    d={`M ${clashFromRay.x1} ${clashFromRay.y1} Q ${clashCtrlX} ${clashCtrlY} ${clashToRay.x1} ${clashToRay.y1}`}
                    stroke={`url(#${clashGradId})`}
                    strokeWidth={2.6}
                    strokeDasharray="7 5"
                    strokeLinecap="round"
                    fill="none"
                    className="active-ray-line"
                  />
                  <circle cx={clashFromRay.x1} cy={clashFromRay.y1} r={4} fill="#e11d48" opacity={0.9} />
                  <circle cx={clashToRay.x1} cy={clashToRay.y1} r={4} fill="#1763e8" opacity={0.9} />
                </g>
              )}
            </svg>

            <div className="relative z-10 flex flex-col gap-3">
              {leftSeats.map((seat) => {
                const realIdx = seats.findIndex((s) => s.seatId === seat.seatId);
                const seatSpeaking = speakingSeatId === seat.seatId;
                return (
                  <SeatChairCard
                    key={seat.seatId}
                    seat={seat}
                    idx={realIdx}
                    isSpeaking={seatSpeaking}
                    hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
                    isTargeted={targetSeatId === seat.seatId}
                    isBestMatch={bestMatchSeatId === seat.seatId}
                    isBusy={isBusy}
                    topicKind={breakdown?.topicKind}
                    shockTag={seatShockTags?.[seat.seatId]}
                    onSelectSeat={onSelectSeat}
                    onOpenSources={onOpenSources}
                  />
                );
              })}
            </div>

            {/* Center: Flagship 3D Warm Oak & Brass Editorial Tabletop */}
            <div className="relative z-10 flex items-center justify-center">
              {hasValidClash && clashPair && (
                <div className="stage-fade-in pointer-events-none absolute -top-2.5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-rose-200/90 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-stone-800 shadow-[0_4px_12px_-4px_rgba(225,29,72,0.28)] backdrop-blur-xs">
                  <Swords className="h-3 w-3 shrink-0 text-rose-600" strokeWidth={2} aria-hidden="true" />
                  <span className="text-rose-700">{clashPair.label || "针锋相对"}</span>
                </div>
              )}
              <TabletopArt
                topicSummary={topicSummary}
                activeQuote={activeQuote}
                speakingSeatLabel={speakingSeat?.label}
                isHostSpeaking={isHostSpeaking}
                spotlightAngle={spotlightAngle}
                topicBadge={t.topicBadge}
                spokenCount={spokenSeatIds ? spokenSeatIds.size : 0}
                totalSeats={seats.length}
                activeShockTitle={activeShockTitle}
                clashPair={clashPair}
              />
            </div>

            <div className="relative z-10 flex flex-col gap-3">
              {rightSeats.map((seat) => {
                const realIdx = seats.findIndex((s) => s.seatId === seat.seatId);
                const seatSpeaking = speakingSeatId === seat.seatId;
                return (
                  <SeatChairCard
                    key={seat.seatId}
                    seat={seat}
                    idx={realIdx}
                    isSpeaking={seatSpeaking}
                    hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
                    isTargeted={targetSeatId === seat.seatId}
                    isBestMatch={bestMatchSeatId === seat.seatId}
                    isBusy={isBusy}
                    topicKind={breakdown?.topicKind}
                    shockTag={seatShockTags?.[seat.seatId]}
                    onSelectSeat={onSelectSeat}
                    onOpenSources={onOpenSources}
                  />
                );
              })}
            </div>
          </div>

          {/* 6 o'clock: User's Own Chair */}
          <div className="flex max-w-full items-center gap-2 rounded-full border border-stone-300/80 bg-white px-4 py-1.5 text-xs shadow-xs">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stone-900 text-[11px] font-bold text-white">
              {trimmedUserName ? trimmedUserName.slice(0, 1) : "你"}
            </span>
            <span className="max-w-[180px] truncate whitespace-nowrap font-semibold text-stone-800">
              {trimmedUserName
                ? `${trimmedUserName}（${isDebate ? "观战者" : "当事者"}）`
                : isDebate
                  ? "观战席位"
                  : t.userSeatTitle}
            </span>
            <span className="text-stone-400">·</span>
            <span className="truncate text-stone-600">
              {targetSeat ? (
                <>
                  正准备向{" "}
                  <strong className="text-blue-700">「{targetSeat.label}」</strong> 追问
                </>
              ) : (
                t.userSeatIdle
              )}
            </span>
          </div>
        </div>
      </div>

      {/* === COMPACT MOBILE RING (@container < 620px) === */}
      <div className="roundtable-compact space-y-3">
        <div
          className={`salon-tabletop flex items-center gap-3 rounded-2xl border-2 p-3 transition-colors motion-reduce:transition-none ${
            trimmedShockTitle ? "border-amber-400/90" : "border-[#d6be9c]"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={KANSHAN_MOOD_GIF[kanshanMood]}
            alt="刘看山主持"
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-xl bg-white/85 object-contain"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-stone-900">刘看山 · 圆桌主持</span>
              {isHostSpeaking && <VoiceBars colorClass="bg-blue-600" />}
              {trimmedShockTitle && (
                <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-amber-950/90 px-2 py-0.5 text-[11px] font-medium text-amber-100">
                  <Flame className="h-3 w-3 shrink-0 text-amber-300" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">{trimmedShockTitle}</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-stone-700">{topicSummary}</p>
          </div>
        </div>

        {hasValidClash && clashPair && (
          <div className="stage-fade-in flex items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-rose-50/85 px-3 py-1.5 text-xs font-semibold text-rose-800 shadow-2xs">
            <Swords className="h-3.5 w-3.5 shrink-0 text-rose-600" strokeWidth={2} aria-hidden="true" />
            <span className="truncate">{clashPair.label || "针锋相对"}</span>
          </div>
        )}

        {showBiasNudge && biasNudge && (
          <BiasNudgeCard
            nudge={biasNudge}
            onAccept={onAcceptBiasNudge}
            onDismiss={onDismissBiasNudge}
          />
        )}

        <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
          {seats.map((seat, idx) => {
            const seatSpeaking = speakingSeatId === seat.seatId;
            return (
              <SeatChairCard
                key={seat.seatId}
                seat={seat}
                idx={idx}
                isSpeaking={seatSpeaking}
                hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
                isTargeted={targetSeatId === seat.seatId}
                isBestMatch={bestMatchSeatId === seat.seatId}
                isBusy={isBusy}
                topicKind={breakdown?.topicKind}
                activeQuote={seatSpeaking ? activeQuote : undefined}
                shockTag={seatShockTags?.[seat.seatId]}
                onSelectSeat={onSelectSeat}
                onOpenSources={onOpenSources}
              />
            );
          })}
        </div>
      </div>

      {/* === COMPACT WHAT-IF REALITY SHOCK PRESSURE SANDBOX STRIP === */}
      {effectiveViewMode === "spatial" && shockScenarios && shockScenarios.length > 0 && onTriggerShock && (() => {
        const isCustomShockActive =
          Boolean(trimmedShockTitle) &&
          !shockScenarios.some((s) => s.title === trimmedShockTitle);
        const parsedCustomShock = buildCustomShockScenario(customShockInput, isDebate);
        return (
          <div className="mt-3 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-[#fffdf8] to-amber-50/45 px-3 py-2 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-800">
                  <Flame className="h-3.5 w-3.5 shrink-0 text-amber-600" strokeWidth={1.9} aria-hidden="true" />
                  <span>砸入现实变数 · 压力沙盘</span>
                </h3>
                {isCustomShockActive && (
                  <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-amber-300 bg-amber-100/80 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
                    <Zap className="h-3 w-3 shrink-0 text-amber-700" strokeWidth={2} aria-hidden="true" />
                    <span className="truncate">{trimmedShockTitle}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden text-[11px] text-stone-500 sm:inline">
                  按知乎原帖抗压边界推演
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  aria-expanded={showCustomShock}
                  onClick={() => setShowCustomShock((prev) => !prev)}
                  className="tactile-btn inline-flex items-center gap-1 rounded-full border border-amber-300/90 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {!showCustomShock && (
                    <Plus className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>{showCustomShock ? "收起" : "自定义变数"}</span>
                </button>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {shockScenarios.map((scenario, idx) => {
                const isActiveShock = Boolean(trimmedShockTitle) && trimmedShockTitle === scenario.title;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    title={scenario.impactHint}
                    disabled={isBusy}
                    aria-pressed={isActiveShock}
                    onClick={() =>
                      onTriggerShock({
                        id: scenario.id,
                        title: scenario.title,
                        prompt: scenario.prompt,
                      })
                    }
                    className={`tactile-btn flex min-h-9 min-w-0 flex-col gap-0.5 rounded-xl border px-2.5 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-55 sm:flex-row sm:items-center sm:gap-1.5 ${
                      isActiveShock
                        ? "border-amber-400 bg-amber-50/95 ring-1 ring-amber-400/50 shadow-2xs"
                        : "border-stone-200/90 bg-white/95 hover:border-amber-300 hover:bg-amber-50/40"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {idx % 3 === 0 ? (
                        <Flame className="h-3.5 w-3.5 shrink-0 text-amber-600" strokeWidth={1.9} aria-hidden="true" />
                      ) : idx % 3 === 1 ? (
                        <CloudRain className="h-3.5 w-3.5 shrink-0 text-sky-600" strokeWidth={1.9} aria-hidden="true" />
                      ) : (
                        <TrendingDown className="h-3.5 w-3.5 shrink-0 text-rose-600" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      <span
                        className={`truncate text-xs font-semibold ${
                          isActiveShock ? "text-amber-950" : "text-stone-800"
                        }`}
                      >
                        {scenario.title}
                      </span>
                    </span>
                    {scenario.impactHint && (
                      <span className="line-clamp-1 pl-5 text-[11px] leading-snug text-stone-500 sm:hidden">
                        {scenario.impactHint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {showCustomShock && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isBusy || !parsedCustomShock) return;
                  onTriggerShock({
                    id: parsedCustomShock.id,
                    title: parsedCustomShock.title,
                    prompt: parsedCustomShock.prompt,
                  });
                  setCustomShockInput("");
                  setShowCustomShock(false);
                }}
                className="stage-fade-in mt-2 flex flex-col gap-1.5 rounded-xl border border-amber-200/90 bg-white/95 p-2 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={customShockInput}
                  onChange={(e) => setCustomShockInput(e.target.value)}
                  maxLength={28}
                  disabled={isBusy}
                  aria-label="自定义现实变数标题"
                  placeholder={
                    isDebate
                      ? "输入你想测的反事实变数（4-28字，如：明年行业补贴突然取消）"
                      : "输入你最担心的突发变数（4-28字，如：家里突然要还一笔大额开销）"
                  }
                  className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-stone-50/60 px-2.5 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-400 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={isBusy || !parsedCustomShock}
                  className="tactile-btn inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>砸上圆桌</span>
                </button>
              </form>
            )}
          </div>
        );
      })()}
        </div>
      )}

      {/* === INTERACTIVE GUT-FEELING LEANING METER (supports optional 3rd midpoint path) === */}
      {leaning && onChangeLeaning && (
        <div
          className={`mt-4 rounded-2xl border px-4 py-3 transition-colors ${
            showLeaningNudge
              ? "border-amber-300/85 bg-white/95"
              : "border-stone-200/80 bg-white/90"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <label htmlFor="leaning-meter" className="inline-flex items-center gap-1.5 font-semibold text-stone-800">
              {breakdown?.topicKind === "public_debate" ? (
                <Scale className="h-3.5 w-3.5 shrink-0 text-blue-700" strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <Compass className="h-3.5 w-3.5 shrink-0 text-blue-700" strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>
                {breakdown?.topicKind === "public_debate"
                  ? "听完各方观点，你目前更认同哪一派？"
                  : t.leaningLabel}
              </span>
            </label>
            <span className="font-medium tabular-nums text-blue-700">
              {leaning.currentValue < 40
                ? t.leaningToward(leaning.leftOption)
                : leaning.currentValue > 60
                  ? t.leaningToward(leaning.rightOption)
                  : breakdown?.options[2]
                    ? `居中折中 · ${breakdown.options[2]}`
                    : t.leaningNeutral}
              {" · "}
              {leaning.currentValue}%
            </span>
          </div>
          {breakdown?.options[2] && (
            <div className="mt-1.5 flex justify-center">
              <button
                type="button"
                onClick={() => onChangeLeaning(50)}
                className={`tactile-btn rounded-full border px-2 py-0.5 text-[11px] ${
                  leaning.currentValue >= 40 && leaning.currentValue <= 60
                    ? "border-amber-300 bg-amber-50 font-semibold text-amber-900"
                    : "border-stone-200 bg-stone-50 text-stone-500 hover:bg-stone-100"
                }`}
              >
                折中/第三路：{breakdown.options[2]}
              </button>
            </div>
          )}
          <div className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-stone-600 sm:contents">
              <span className="max-w-[46%] truncate sm:max-w-[112px]">
                {leaning.leftOption}
              </span>
              <span className="max-w-[46%] truncate text-right sm:order-3 sm:max-w-[112px]">
                {leaning.rightOption}
              </span>
            </div>
            <div className="flex w-full flex-col gap-1 sm:order-2 sm:flex-1">
              <input
                id="leaning-meter"
                type="range"
                min={0}
                max={100}
                value={leaning.currentValue}
                onChange={(e) => onChangeLeaning(Number(e.target.value))}
                style={{ "--progress": `${leaning.currentValue}%` } as React.CSSProperties}
                className="leaning-slider h-2 w-full cursor-pointer"
              />
              <div aria-hidden="true" className="flex items-center justify-between px-1.5">
                {[0, 25, 50, 75, 100].map((tick) => (
                  <span
                    key={tick}
                    className={`w-[1.5px] rounded-full transition-colors duration-150 ${
                      tick === 50 ? "h-2" : "h-1.5"
                    } ${
                      leaning.currentValue >= tick
                        ? "bg-blue-500/75"
                        : "bg-[#d6c7b0]"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
          {showLeaningNudge && (
            <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-200/80 bg-amber-50/75 px-3 py-1.5 text-[11px] leading-snug text-amber-900">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.9} aria-hidden="true" />
              <span>
                {isDebate
                  ? "听完前两位交锋，你目前更认同哪一派？拨动滑块记录你的观点认同轨迹"
                  : "听完前两位交锋，心里有没有稍微偏向哪一边？拨动滑块记录你的心路轨迹"}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
