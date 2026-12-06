"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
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
  preparingSpeaker?: { seatId: string; speakerName: string } | null;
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
  contextTrigger?: ReactNode;
  contextDrawer?: ReactNode;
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
    <div className="stage-fade-in w-full max-w-[460px] rounded-xl border border-[#E5E5E2] bg-[#FAFAFA] px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#111111]">
          <Eye className="h-3.5 w-3.5 shrink-0 text-[#1763e8]" strokeWidth={1.9} aria-hidden="true" />
          <span>刘看山 · 防偏听提醒</span>
        </span>
        {onDismiss && (
          <button
            type="button"
            aria-label="收起提醒"
            onClick={onDismiss}
            className="tactile-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold text-[#71717A] hover:bg-[#F4F4F2] hover:text-[#111111]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-[#27272A]">{nudge.message}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] text-[#71717A]">
          建议倾听：{nudge.suggestedSeatLabel}
        </span>
        <button
          type="button"
          onClick={() => onAccept?.(nudge.prompt, nudge.suggestedSeatId)}
          className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-[#111111] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#1763e8]"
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
  preparingSpeaker = null,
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
  contextTrigger,
  contextDrawer,
}: RoundtableStageProps) {
  const [viewMode, setViewMode] = useState<"spatial" | "compare">("spatial");
  const [showAuditDetails, setShowAuditDetails] = useState(false);
  const [showShockSandbox, setShowShockSandbox] = useState(false);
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
    <div className="roundtable-arena-wrap salon-desk-card relative overflow-hidden rounded-2xl border border-[#E5E5E2] bg-white px-4 py-3 sm:px-5 sm:py-3.5">
      {/* Gallery Editorial Status Bar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
          <span className="text-xs font-semibold text-[#111111]">
            {isDebate
              ? `圆桌现场 · ${seats.length} 位知乎答主`
              : t.seatStageTitle(seats.length)}
          </span>
          {spokenSeatIds && seats.length > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
              已发言 {Math.min(spokenSeatIds.size, seats.length)}/{seats.length}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 text-xs">
          {contextTrigger}
          {evidenceAudit && (
            <button
              type="button"
              aria-expanded={showAuditDetails}
              onClick={() => setShowAuditDetails((prev) => !prev)}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium tabular-nums text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
            >
              <Search className="h-3 w-3 shrink-0 text-[#71717A]" strokeWidth={1.85} aria-hidden="true" />
              <span>
                {evidenceAudit.seatSourceCount} 篇原帖
                {evidenceAudit.totalVotes > 0
                  ? ` · ${evidenceAudit.totalVotes.toLocaleString()}赞`
                  : ""}
              </span>
              {showAuditDetails ? (
                <ChevronUp className="h-3 w-3 shrink-0 text-[#71717A]" strokeWidth={2} aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3 shrink-0 text-[#71717A]" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}
          <div
            role="tablist"
            aria-label="圆桌视图切换"
            className="inline-flex rounded-lg bg-[#F4F4F2] p-0.5 text-xs"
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
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-0.5 font-medium ${
                effectiveViewMode === "spatial"
                  ? "bg-white text-[#111111] shadow-xs"
                  : "text-[#52525B] hover:text-[#111111]"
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
                className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-0.5 font-medium ${
                  effectiveViewMode === "compare"
                    ? "bg-white text-[#111111] shadow-xs"
                    : "text-[#52525B] hover:text-[#111111]"
                }`}
              >
                <BarChart3
                  className={`h-3.5 w-3.5 shrink-0 ${
                    effectiveViewMode === "compare" ? "text-[#1763e8]" : ""
                  }`}
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span>理性对照</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {contextDrawer}

      {/* Expandable White-Box Evidence Funnel & Sentiment Distribution */}
      {showAuditDetails && evidenceAudit && (
        <div className="stage-fade-in mb-3 space-y-2 rounded-xl border border-[#EFEFEC] bg-[#FAFAFA] px-3.5 py-2.5 text-xs tabular-nums text-[#27272A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#111111]">白盒漏斗：</span>
              <span>实查知乎 {evidenceAudit.rawFetched} 帖</span>
              <span className="text-[#71717A]">→</span>
              <span>
                去重/去噪 {evidenceAudit.dedupOrFiltered} 帖（候选 {evidenceAudit.candidatesKept} 篇）
              </span>
              <span className="text-[#71717A]">→</span>
              <span className="font-semibold text-[#1763e8]">
                入座 {evidenceAudit.seatSourceCount} 篇原帖
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-md bg-[#F4F4F2] px-2 py-0.5 font-medium text-[#27272A]">
                {t.positiveTag} {sentimentCounts.positive}
              </span>
              <span className="rounded-md bg-[#F4F4F2] px-2 py-0.5 font-medium text-[#52525B]">
                {t.mixedTag} {sentimentCounts.mixed}
              </span>
              <span className="rounded-md bg-[#F4F4F2] px-2 py-0.5 font-medium text-[#52525B]">
                {t.regretTag} {sentimentCounts.regret}
              </span>
              {modeLabel && (
                <span className="rounded-md border border-[#E5E5E2] bg-white px-2 py-0.5 text-[#71717A]">
                  {modeLabel}
                </span>
              )}
            </div>
          </div>

          {(evidenceAudit.directSourceCount ?? 0) > 0 &&
            (evidenceAudit.supplementSourceCount ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EFEFEC] pt-2 text-[11px] text-[#71717A]">
                <span className="font-semibold text-[#27272A]">来源血统：</span>
                <span>
                  <span className="font-medium text-[#1763e8]">
                    原问题答主 {evidenceAudit.directSourceCount} 篇
                  </span>
                  {" + "}
                  <span className="font-medium text-[#27272A]">
                    站内延伸补充 {evidenceAudit.supplementSourceCount} 篇
                  </span>
                </span>
              </div>
            )}

          {evidenceAudit.temporalWarning && (
            <div className="flex items-start gap-1.5 border-t border-[#EFEFEC] pt-2 text-[11px] leading-relaxed text-[#52525B]">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={1.85} aria-hidden="true" />
              <span>{evidenceAudit.temporalWarning}</span>
            </div>
          )}
        </div>
      )}

      {/* Honest Sample-Skew Warning (calm editorial note) */}
      {evidenceAudit?.sampleSkewWarning && (
        <div className="mb-2.5 rounded-xl border border-[#EFEFEC] bg-[#FAFAFA] px-3 py-1.5 text-xs leading-relaxed text-[#52525B]">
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
        <div className="flex flex-col items-center gap-2">
          {/* 12 o'clock: Compact Liu Kanshan Host Line */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-1.5 transition-[border-color,background-color] ${
              isHostSpeaking
                ? "border-[#1763e8]/45 bg-[#FAFAFA]"
                : "border-[#EFEFEC] bg-[#FAFAFA]"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={KANSHAN_MOOD_GIF[kanshanMood]}
              alt="刘看山主持人"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain"
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold text-[#111111]">刘看山</span>
              <span className="text-[11px] text-[#71717A]">{t.hostRole}</span>
              {isHostSpeaking && <VoiceBars colorClass="bg-[#1763e8]" />}
              <span className="text-[#D4D4CF]" aria-hidden="true">·</span>
              <span className="text-xs text-[#52525B]">
                {isHostSpeaking
                  ? "正在主持串场…"
                  : preparingSpeaker
                    ? `正在请「${preparingSpeaker.speakerName}」核校原帖回应…`
                    : speakingSeat
                      ? `正在倾听「${speakingSeat.label}」发言`
                      : "点击四周席位可点名追问"}
              </span>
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

          {/* 3-Column Spatial Ring with crisp monochrome sight-lines */}
          <div className="relative grid w-full grid-cols-[minmax(0,1fr)_208px_minmax(0,1fr)] items-center gap-2">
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
                    <stop offset="0%" stopColor="#111111" />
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
                    stroke={isActiveRay ? "#1763e8" : "#D4D4CF"}
                    strokeWidth={isActiveRay ? 2 : 1}
                    strokeDasharray={isActiveRay ? undefined : "4 4"}
                    opacity={isActiveRay ? 0.8 : 0.55}
                    className={isActiveRay ? "active-ray-line" : undefined}
                  />
                );
              })}
              {clashFromRay && clashToRay && (
                <g>
                  <path
                    d={`M ${clashFromRay.x1} ${clashFromRay.y1} Q ${clashCtrlX} ${clashCtrlY} ${clashToRay.x1} ${clashToRay.y1}`}
                    stroke={`url(#${clashGradId})`}
                    strokeWidth={2}
                    strokeDasharray="6 5"
                    strokeLinecap="round"
                    fill="none"
                    className="active-ray-line"
                  />
                  <circle cx={clashFromRay.x1} cy={clashFromRay.y1} r={3.5} fill="#111111" opacity={0.85} />
                  <circle cx={clashToRay.x1} cy={clashToRay.y1} r={3.5} fill="#1763e8" opacity={0.85} />
                </g>
              )}
            </svg>

            <div className="relative z-10 flex flex-col gap-2.5">
              {leftSeats.map((seat) => {
                const realIdx = seats.findIndex((s) => s.seatId === seat.seatId);
                const seatSpeaking = speakingSeatId === seat.seatId;
                const seatPreparing = Boolean(
                  preparingSpeaker && preparingSpeaker.seatId === seat.seatId
                );
                return (
                  <SeatChairCard
                    key={seat.seatId}
                    seat={seat}
                    idx={realIdx}
                    isSpeaking={seatSpeaking}
                    isPreparing={seatPreparing}
                    hasActiveSpeaker={Boolean(speakingSeatId)}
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

            {/* Center: Architectural Monochrome Precision Dial */}
            <div className="relative z-10 flex items-center justify-center">
              {hasValidClash && clashPair && (
                <div className="stage-fade-in pointer-events-none absolute -top-2.5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-[#E5E5E2] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#111111] shadow-xs">
                  <Swords className="h-3 w-3 shrink-0 text-[#1763e8]" strokeWidth={2} aria-hidden="true" />
                  <span>{clashPair.label || "针锋相对"}</span>
                </div>
              )}
              <TabletopArt
                topicSummary={topicSummary}
                activeQuote={
                  preparingSpeaker && !isHostSpeaking ? "核校知乎原帖中…" : activeQuote
                }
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

            <div className="relative z-10 flex flex-col gap-2.5">
              {rightSeats.map((seat) => {
                const realIdx = seats.findIndex((s) => s.seatId === seat.seatId);
                const seatSpeaking = speakingSeatId === seat.seatId;
                const seatPreparing = Boolean(
                  preparingSpeaker && preparingSpeaker.seatId === seat.seatId
                );
                return (
                  <SeatChairCard
                    key={seat.seatId}
                    seat={seat}
                    idx={realIdx}
                    isSpeaking={seatSpeaking}
                    isPreparing={seatPreparing}
                    hasActiveSpeaker={Boolean(speakingSeatId)}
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

          {/* 6 o'clock: Quiet User Seat Strip */}
          <div className="flex max-w-full items-center gap-2 rounded-full bg-[#F4F4F2] px-3 py-1 text-xs">
            <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#111111] text-[10px] font-semibold text-white">
              {trimmedUserName ? trimmedUserName.slice(0, 1) : "你"}
            </span>
            <span className="max-w-[180px] truncate whitespace-nowrap font-medium text-[#111111]">
              {trimmedUserName
                ? `${trimmedUserName}（${isDebate ? "观战者" : "当事者"}）`
                : isDebate
                  ? "观战席位"
                  : t.userSeatTitle}
            </span>
            <span className="text-[#D4D4CF]">·</span>
            <span className="truncate text-[#52525B]">
              {targetSeat ? (
                <>
                  正准备向{" "}
                  <strong className="font-semibold text-[#1763e8]">「{targetSeat.label}」</strong> 追问
                </>
              ) : (
                t.userSeatIdle
              )}
            </span>
          </div>
        </div>
      </div>

      {/* === COMPACT MOBILE RING (@container < 620px) === */}
      <div className="roundtable-compact space-y-2.5">
        <div className="flex items-center gap-3 rounded-xl border border-[#EFEFEC] bg-[#FAFAFA] p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={KANSHAN_MOOD_GIF[kanshanMood]}
            alt="刘看山主持"
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-[#111111]">刘看山 · 圆桌主持</span>
              {isHostSpeaking && <VoiceBars colorClass="bg-[#1763e8]" />}
              {trimmedShockTitle && (
                <span className="inline-flex max-w-full items-center gap-1 truncate rounded-md bg-[#111111] px-2 py-0.5 text-[11px] font-medium text-white">
                  <Flame className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">{trimmedShockTitle}</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#52525B]">{topicSummary}</p>
          </div>
        </div>

        {hasValidClash && clashPair && (
          <div className="stage-fade-in flex items-center justify-center gap-1.5 rounded-xl border border-[#E5E5E2] bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-[#111111]">
            <Swords className="h-3.5 w-3.5 shrink-0 text-[#1763e8]" strokeWidth={2} aria-hidden="true" />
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

        <div className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0">
          {seats.map((seat, idx) => {
            const seatSpeaking = speakingSeatId === seat.seatId;
            const seatPreparing = Boolean(
              preparingSpeaker && preparingSpeaker.seatId === seat.seatId
            );
            return (
              <div
                key={seat.seatId}
                className="w-[78vw] max-w-[272px] shrink-0 snap-start sm:w-auto sm:max-w-none"
              >
                <SeatChairCard
                  seat={seat}
                  idx={idx}
                  isSpeaking={seatSpeaking}
                  isPreparing={seatPreparing}
                  hasActiveSpeaker={Boolean(speakingSeatId)}
                  hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
                  isTargeted={targetSeatId === seat.seatId}
                  isBestMatch={bestMatchSeatId === seat.seatId}
                  isBusy={isBusy}
                  topicKind={breakdown?.topicKind}
                  activeQuote={
                    seatPreparing ? "核校知乎原帖中…" : seatSpeaking ? activeQuote : undefined
                  }
                  shockTag={seatShockTags?.[seat.seatId]}
                  onSelectSeat={onSelectSeat}
                  onOpenSources={onOpenSources}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* === COLLAPSIBLE WHAT-IF REALITY SHOCK PRESSURE SANDBOX === */}
      {effectiveViewMode === "spatial" && shockScenarios && shockScenarios.length > 0 && onTriggerShock && (() => {
        const isCustomShockActive =
          Boolean(trimmedShockTitle) &&
          !shockScenarios.some((s) => s.title === trimmedShockTitle);
        const parsedCustomShock = buildCustomShockScenario(customShockInput, isDebate);
        return (
          <div className="mt-2 rounded-xl bg-[#F4F4F2]/80 px-3 py-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={showShockSandbox}
                onClick={() => setShowShockSandbox((prev) => !prev)}
                className="inline-flex min-h-8 flex-1 items-center justify-between gap-2 text-left text-xs font-medium text-[#52525B] transition-colors hover:text-[#111111]"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
                  <span className="truncate">压力沙盘：砸入现实变数测试底线</span>
                  {trimmedShockTitle && (
                    <span className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-[#111111]">
                      <Zap className="h-3 w-3 shrink-0 text-[#1763e8]" strokeWidth={2} aria-hidden="true" />
                      <span className="truncate">{trimmedShockTitle}</span>
                    </span>
                  )}
                </span>
                {showShockSandbox ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={2} aria-hidden="true" />
                )}
              </button>
              {showShockSandbox && (
                <button
                  type="button"
                  disabled={isBusy}
                  aria-expanded={showCustomShock}
                  onClick={() => setShowCustomShock((prev) => !prev)}
                  className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[#52525B] hover:bg-white hover:text-[#111111] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {!showCustomShock && (
                    <Plus className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>{showCustomShock ? "收起" : "自定义变数"}</span>
                </button>
              )}
            </div>
            {showShockSandbox && (
              <div className="stage-fade-in mt-2 border-t border-[#E5E5E2] pt-2 pb-1.5">
                {isCustomShockActive && (
                  <p className="mb-1.5 text-[11px] text-[#71717A]">
                    当前已投入自定义变数：「{trimmedShockTitle}」
                  </p>
                )}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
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
                        className={`tactile-btn flex min-h-9 min-w-0 flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-55 sm:flex-row sm:items-center sm:gap-1.5 ${
                          isActiveShock
                            ? "border-[#111111] bg-white ring-1 ring-[#111111]/10"
                            : "border-[#E5E5E2] bg-white hover:border-[#D4D4CF]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {idx % 3 === 0 ? (
                            <Flame className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
                          ) : idx % 3 === 1 ? (
                            <CloudRain className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
                          ) : (
                            <TrendingDown className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
                          )}
                          <span className="truncate text-xs font-medium text-[#111111]">
                            {scenario.title}
                          </span>
                        </span>
                        {scenario.impactHint && (
                          <span className="line-clamp-1 pl-5 text-[11px] leading-snug text-[#71717A] sm:hidden">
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
                    className="stage-fade-in mt-2 flex flex-col gap-1.5 rounded-lg border border-[#E5E5E2] bg-white p-1.5 sm:flex-row sm:items-center"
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
                      className="min-w-0 flex-1 rounded-md bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#111111] placeholder:text-[#71717A] focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={isBusy || !parsedCustomShock}
                      className="tactile-btn inline-flex min-h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-[#111111] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1763e8] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>砸上圆桌</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        );
      })()}
        </div>
      )}

      {/* === INTERACTIVE GUT-FEELING LEANING METER === */}
      {leaning && onChangeLeaning && (
        <div
          className={`mt-2 rounded-xl border px-3.5 py-2 transition-colors ${
            showLeaningNudge
              ? "border-[#1763e8]/40 bg-[#FAFAFA]"
              : "border-[#EFEFEC] bg-[#FAFAFA]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <label htmlFor="leaning-meter" className="inline-flex items-center gap-1.5 font-medium text-[#111111]">
              {breakdown?.topicKind === "public_debate" ? (
                <Scale className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <Compass className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>
                {breakdown?.topicKind === "public_debate"
                  ? "此刻更认同哪一派"
                  : t.leaningLabel}
              </span>
            </label>
            <span className="font-semibold tabular-nums text-[#1763e8]">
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
            <div className="mt-1 flex justify-center">
              <button
                type="button"
                onClick={() => onChangeLeaning(50)}
                className={`tactile-btn min-h-8 rounded-lg px-2.5 py-0.5 text-[11px] ${
                  leaning.currentValue >= 40 && leaning.currentValue <= 60
                    ? "bg-[#111111] font-medium text-white"
                    : "bg-[#F4F4F2] text-[#52525B] hover:bg-[#ECECE8] hover:text-[#111111]"
                }`}
              >
                折中/第三路：{breakdown.options[2]}
              </button>
            </div>
          )}
          <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#52525B] sm:contents">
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
                        ? "bg-[#1763e8]/75"
                        : "bg-[#D4D4CF]"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
          {showLeaningNudge && (
            <p className="mt-1.5 flex items-start gap-1.5 border-t border-[#EFEFEC] pt-1.5 text-[11px] leading-snug text-[#52525B]">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1763e8]" strokeWidth={1.9} aria-hidden="true" />
              <span>
                {isDebate
                  ? "听完前两位交锋，拨动滑块记录你的观点认同轨迹"
                  : "听完前两位交锋，拨动滑块记录你的心路轨迹"}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
