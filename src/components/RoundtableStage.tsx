"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import {
  Armchair,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Ear,
  Eye,
  Flame,
  HelpCircle,
  Lightbulb,
  Plus,
  Scale,
  Search,
  Sparkles,
  Swords,
  Target,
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
import { KANSHAN_MOOD_GIF, type KanshanMood } from "./KanshanHost";
import { SeatChairCard, VoiceBars, type SeatShockTag } from "./SeatChairCard";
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
  onSimulateCommit?: (chosenOption: string, otherOption: string) => void;
  biasNudge?: BiasNudgeInfo | null;
  onAcceptBiasNudge?: (prompt: string, seatId: string) => void;
  onDismissBiasNudge?: () => void;
  shockScenarios?: ShockScenarioItem[];
  activeShockTitle?: string | null;
  onTriggerShock?: (scenario: { id: string; title: string; prompt: string }) => void;
  clashPair?: ClashPairInfo | null;
  seatShockTags?: Record<string, SeatShockTag>;
  activeUserName?: string | null;
  quickContextChips?: string[];
  selectedContextParts?: string[];
  onToggleContextChip?: (chip: string) => void;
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
    <div className="stage-fade-in w-full max-w-[460px] rounded-lg border border-[#0066FF]/20 bg-[#F8FBFF] px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#191B1F]">
          <Eye className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
          <span>刘看山 · 防偏听提醒</span>
        </span>
        {onDismiss && (
          <button
            type="button"
            aria-label="收起提醒"
            onClick={onDismiss}
            className="tactile-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-[#8590A6] hover:bg-white hover:text-[#191B1F]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-[#373A40]">{nudge.message}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] text-[#8590A6]">
          建议倾听：{nudge.suggestedSeatLabel}
        </span>
        <button
          type="button"
          onClick={() => onAccept?.(nudge.prompt, nudge.suggestedSeatId)}
          className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md bg-[#0066FF] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#005CE6]"
        >
          <Ear className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>{nudge.ctaLabel.replace(/^👂\s*/u, "")}</span>
        </button>
      </div>
    </div>
  );
}

const STAGE2_GUIDE_STORAGE_KEY = "jiujie_roundtable_stage2_guide_seen_v1";

function subscribeStage2Guide(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function getStage2GuideSeenSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return Boolean(window.localStorage.getItem(STAGE2_GUIDE_STORAGE_KEY));
  } catch {
    return true;
  }
}

function getStage2GuideSeenServerSnapshot(): boolean {
  return true;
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
  onSimulateCommit,
  biasNudge = null,
  onAcceptBiasNudge,
  onDismissBiasNudge,
  shockScenarios,
  activeShockTitle = null,
  onTriggerShock,
  clashPair = null,
  seatShockTags,
  activeUserName = null,
  quickContextChips = [],
  selectedContextParts = [],
  onToggleContextChip,
  contextTrigger,
  contextDrawer,
}: RoundtableStageProps) {
  const [viewMode, setViewMode] = useState<"spatial" | "compare">("spatial");
  const [showAuditDetails, setShowAuditDetails] = useState(false);
  const [showShockSandbox, setShowShockSandbox] = useState(() => Boolean(activeShockTitle?.trim()));
  const [showCustomShock, setShowCustomShock] = useState(false);
  const [customShockInput, setCustomShockInput] = useState("");
  const [simulatedChoice, setSimulatedChoice] = useState<{
    side: "left" | "right";
    label: string;
    otherLabel: string;
  } | null>(null);
  const [gutVerdict, setGutVerdict] = useState<"relief" | "panic" | null>(null);
  const guideSeen = useSyncExternalStore(
    subscribeStage2Guide,
    getStage2GuideSeenSnapshot,
    getStage2GuideSeenServerSnapshot
  );
  const [guideOverride, setGuideOverride] = useState<boolean | null>(null);
  const showQuickGuide = guideOverride ?? !guideSeen;

  const dismissQuickGuide = () => {
    setGuideOverride(false);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(STAGE2_GUIDE_STORAGE_KEY, "1");
      }
    } catch {
      // Ignore storage errors
    }
  };
  const arenaWrapRef = useRef<HTMLDivElement>(null);
  const [isSpatialLayout, setIsSpatialLayout] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 700 : true
  );

  useEffect(() => {
    const el = arenaWrapRef.current;
    if (!el) return;
    const sync = (width: number) => {
      const next = width >= 620;
      setIsSpatialLayout((prev) => (prev === next ? prev : next));
    };
    sync(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") {
      const onResize = () => sync(el.getBoundingClientRect().width);
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === "number" && width > 0) {
        sync(width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
  const topMatchedSeat =
    seats.find((s) => s.matchTier === "high") ??
    seats.find((s) => s.matchTier === "medium") ??
    seats[0] ??
    null;

  const parsedCustomShock = useMemo(
    () =>
      showShockSandbox && showCustomShock && customShockInput.trim().length > 0
        ? buildCustomShockScenario(customShockInput, isDebate)
        : null,
    [showShockSandbox, showCustomShock, customShockInput, isDebate]
  );

  return (
    <div
      ref={arenaWrapRef}
      className="roundtable-arena-wrap salon-desk-card relative overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] bg-white px-4 py-3 sm:rounded-lg sm:border sm:px-5 sm:py-3.5 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]"
    >
      {/* Zhihu Native Stage Status Bar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-1.5 w-1.5 rounded-full bg-[#0066FF]" />
          <span className="text-xs font-semibold text-[#191B1F]">
            {isDebate
              ? `圆桌现场 · ${seats.length} 位知乎答主`
              : t.seatStageTitle(seats.length)}
          </span>
          {spokenSeatIds && seats.length > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-[#8590A6]">
              已发言 {Math.min(spokenSeatIds.size, seats.length)}/{seats.length}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 text-xs">
          <button
            type="button"
            aria-expanded={showQuickGuide}
            onClick={() => (showQuickGuide ? dismissQuickGuide() : setGuideOverride(true))}
            className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
              showQuickGuide
                ? "bg-[#0066FF]/[0.08] text-[#0066FF]"
                : "text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>玩法</span>
          </button>
          {contextTrigger}
          {evidenceAudit && (
            <button
              type="button"
              aria-expanded={showAuditDetails}
              onClick={() => setShowAuditDetails((prev) => !prev)}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium tabular-nums text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
            >
              <Search className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
              <span>
                {evidenceAudit.seatSourceCount} 篇原帖
                {evidenceAudit.totalVotes > 0
                  ? ` · ${evidenceAudit.totalVotes.toLocaleString()}赞`
                  : ""}
              </span>
              {showAuditDetails ? (
                <ChevronUp className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}
          <div
            role="tablist"
            aria-label="圆桌视图切换"
            className="inline-flex rounded-md bg-[#F6F7F9] p-0.5 text-xs"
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
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2.5 py-0.5 font-medium ${
                effectiveViewMode === "spatial"
                  ? "bg-[#0066FF] text-white shadow-xs"
                  : "text-[#646A73] hover:text-[#191B1F]"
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
                className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2.5 py-0.5 font-medium ${
                  effectiveViewMode === "compare"
                    ? "bg-[#0066FF] text-white shadow-xs"
                    : "text-[#646A73] hover:text-[#191B1F]"
                }`}
              >
                <BarChart3
                  className="h-3.5 w-3.5 shrink-0"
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

      {/* Dismissible 3-Step Novice Quick Guide (auto-shown once on 1st visit, reopenable via "玩法") */}
      {showQuickGuide && (
        <div className="stage-fade-in mb-2.5 rounded-md border border-[#DCE8FF] bg-[#F5F9FF] px-3.5 py-2.5 text-xs text-[#373A40]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#0066FF]">新手 3 步玩法 · 60 秒上手纠结圆桌</span>
            <button
              type="button"
              onClick={dismissQuickGuide}
              className="tactile-btn rounded-[4px] bg-white px-2 py-0.5 text-[11px] font-medium text-[#0066FF] shadow-2xs hover:bg-[#EAF2FF]"
            >
              知道了
            </button>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-[4px] bg-white/90 px-2.5 py-1.5">
              <p className="font-semibold text-[#191B1F]">① 看实录 · 核原帖</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#646A73]">
                右侧看 4 位过来人互相拆台，点任意发言里的「来源」核对知乎原帖。
              </p>
            </div>
            <div className="rounded-[4px] bg-white/90 px-2.5 py-1.5">
              <p className="font-semibold text-[#191B1F]">② 点席位 · 砸黑天鹅</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#646A73]">
                点下方任意席位单独追问，或展开「砸黑天鹅」测最坏情况退路。
              </p>
            </div>
            <div className="rounded-[4px] bg-white/90 px-2.5 py-1.5">
              <p className="font-semibold text-[#191B1F]">③ 带走决策卡</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#646A73]">
                聊 1–2 轮后点右下角「生成决策卡」，一键存成海报和行动清单。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Expandable White-Box Evidence Funnel & Sentiment Distribution */}
      {showAuditDetails && evidenceAudit && (
        <div className="stage-fade-in mb-3 space-y-2 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3.5 py-2.5 text-xs tabular-nums text-[#373A40]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#191B1F]">白盒漏斗：</span>
              <span>实查知乎 {evidenceAudit.rawFetched} 帖</span>
              <span className="text-[#8590A6]">→</span>
              <span>
                去重/去噪 {evidenceAudit.dedupOrFiltered} 帖（候选 {evidenceAudit.candidatesKept} 篇）
              </span>
              <span className="text-[#8590A6]">→</span>
              <span className="font-semibold text-[#0066FF]">
                入座 {evidenceAudit.seatSourceCount} 篇原帖
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-[4px] bg-white px-2 py-0.5 font-medium text-[#373A40]">
                {t.positiveTag} {sentimentCounts.positive}
              </span>
              <span className="rounded-[4px] bg-white px-2 py-0.5 font-medium text-[#646A73]">
                {t.mixedTag} {sentimentCounts.mixed}
              </span>
              <span className="rounded-[4px] bg-white px-2 py-0.5 font-medium text-[#646A73]">
                {t.regretTag} {sentimentCounts.regret}
              </span>
              {modeLabel && (
                <span className="rounded-[4px] border border-[#EBEBEB] bg-white px-2 py-0.5 text-[#8590A6]">
                  {modeLabel}
                </span>
              )}
            </div>
          </div>

          {(evidenceAudit.directSourceCount ?? 0) > 0 &&
            (evidenceAudit.supplementSourceCount ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EBEBEB] pt-2 text-[11px] text-[#8590A6]">
                <span className="font-semibold text-[#373A40]">来源血统：</span>
                <span>
                  <span className="font-medium text-[#0066FF]">
                    原问题答主 {evidenceAudit.directSourceCount} 篇
                  </span>
                  {" + "}
                  <span className="font-medium text-[#373A40]">
                    站内延伸补充 {evidenceAudit.supplementSourceCount} 篇
                  </span>
                </span>
              </div>
            )}

          {evidenceAudit.temporalWarning && (
            <div className="flex items-start gap-1.5 border-t border-[#EBEBEB] pt-2 text-[11px] leading-relaxed text-[#646A73]">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
              <span>{evidenceAudit.temporalWarning}</span>
            </div>
          )}
        </div>
      )}

      {/* Honest Sample-Skew Warning (calm editorial note) */}
      {evidenceAudit?.sampleSkewWarning && (
        <div className="mb-2.5 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-1.5 text-xs leading-relaxed text-[#646A73]">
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
      {/* === ALWAYS-VISIBLE 0MS REALITY CONTEXT CHIPS SANDBOX STRIP (1-row horizontal scroll on mobile) === */}
      {quickContextChips.length > 0 && onToggleContextChip && (
        <div className="mb-2.5 rounded-md border border-[#EBEBEB] bg-[#FAFBFD] px-2.5 py-1.5 sm:px-3">
          <div className="relative">
          <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pr-7 sm:flex-wrap sm:overflow-visible sm:pr-0">
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-[#191B1F]">
              <Target className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
              <span>{isDebate ? "关注视角" : "你的底牌"}</span>
            </span>
            <div className="flex shrink-0 flex-nowrap items-center gap-1.5 sm:ml-1 sm:shrink sm:flex-wrap">
              {quickContextChips.map((chip) => {
                const active = selectedContextParts.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleContextChip(chip)}
                    className={`tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-[#0066FF] bg-[#0066FF] text-white"
                        : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                    }`}
                  >
                    {active ? (
                      <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Plus className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
                    )}
                    <span>{chip}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#FAFBFD] via-[#FAFBFD]/85 to-transparent sm:hidden"
          />
          </div>
          {selectedContextParts.length > 0 && topMatchedSeat && (
            <div className="stage-fade-in mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F2F7] pt-2 text-xs">
              <div className="flex min-w-0 items-center gap-1.5 text-[#373A40]">
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0066FF]" />
                <span className="shrink-0 text-[11px] text-[#646A73]">
                  {isDebate ? "当前最契合视角：" : "当前最贴合你："}
                </span>
                <strong className="truncate font-semibold text-[#191B1F]">
                  {topMatchedSeat.label}
                </strong>
                {topMatchedSeat.matchReason && (
                  <span className="hidden truncate text-[11px] text-[#8590A6] sm:inline">
                    · {topMatchedSeat.matchReason}
                  </span>
                )}
              </div>
              {onAskWithWeights && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    onAskWithWeights(
                      isDebate
                        ? `结合我刚勾选的关注视角（${selectedContextParts.join("、")}），请「${topMatchedSeat.label}」直接说说你在一线看到的核心事实和判断依据？`
                        : `结合我刚勾选的现实条件（${selectedContextParts.join("、")}），请「${topMatchedSeat.label}」直接说说你当年是怎么权衡和兜底的？`,
                      topMatchedSeat.seatId
                    )
                  }
                  className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[4px] bg-[#0066FF] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#005CE6] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>{isDebate ? "请 TA 结合视角直说 →" : "请 TA 结合底牌直说 →"}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {/* === SPATIAL CIRCULAR ROUNDTABLE (>= 620px) OR COMPACT MOBILE RING (< 620px): mounts ONLY active 4 chairs === */}
      {isSpatialLayout ? (
      <div className="block">
        <div className="flex flex-col items-center gap-2">
          {/* 12 o'clock Anti-Confirmation-Bias Micro-Nudge */}
          {showBiasNudge && biasNudge && (
            <BiasNudgeCard
              nudge={biasNudge}
              onAccept={onAcceptBiasNudge}
              onDismiss={onDismissBiasNudge}
            />
          )}

          {/* 3-Column Spatial Ring with crisp Zhihu sight-lines */}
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
                    <stop offset="0%" stopColor="#F1403C" />
                    <stop offset="100%" stopColor="#0066FF" />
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
                    stroke={isActiveRay ? "#0066FF" : "#DCDFE6"}
                    strokeWidth={isActiveRay ? 2 : 1}
                    strokeDasharray={isActiveRay ? undefined : "4 4"}
                    opacity={isActiveRay ? 0.85 : 0.7}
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
                  <circle cx={clashFromRay.x1} cy={clashFromRay.y1} r={3.5} fill="#F1403C" opacity={0.9} />
                  <circle cx={clashToRay.x1} cy={clashToRay.y1} r={3.5} fill="#0066FF" opacity={0.9} />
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

            {/* Center: Zhihu Roundtable Centerpiece Dial */}
            <div className="relative z-10 flex items-center justify-center">
              {hasValidClash && clashPair && (
                <div className="stage-fade-in pointer-events-none absolute -top-2.5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-[#EBEBEB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#191B1F] shadow-xs">
                  <Swords className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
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
                kanshanSrc={KANSHAN_MOOD_GIF[kanshanMood]}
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

          {/* 6 o'clock: Only show active targeting pill when user clicks a seat */}
          {targetSeat && (
            <div className="stage-fade-in flex max-w-full items-center gap-2 rounded-full border border-[#DCE8FF] bg-[#F5F9FF] px-3 py-1 text-xs">
              <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#0066FF] text-[10px] font-semibold text-white">
                {trimmedUserName ? trimmedUserName.slice(0, 1) : "你"}
              </span>
              <span className="truncate text-[#373A40]">
                正准备向 <strong className="font-semibold text-[#0066FF]">「{targetSeat.label}」</strong> 追问
              </span>
            </div>
          )}
        </div>
      </div>
      ) : (
      /* === COMPACT MOBILE RING (< 620px) === */
      <div className="block space-y-2.5">
        <div className="flex items-center gap-3 rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={KANSHAN_MOOD_GIF[kanshanMood]}
            alt="刘看山主持"
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-md bg-white object-contain"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-[#191B1F]">刘看山 · 圆桌主持</span>
              {isHostSpeaking && <VoiceBars colorClass="bg-[#0066FF]" />}
              {trimmedShockTitle && (
                <span className="inline-flex max-w-full items-center gap-1 truncate rounded-[4px] bg-[#0066FF] px-2 py-0.5 text-[11px] font-medium text-white">
                  <Flame className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">{trimmedShockTitle}</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#646A73]">{topicSummary}</p>
          </div>
        </div>

        {hasValidClash && clashPair && (
          <div className="stage-fade-in flex items-center justify-center gap-1.5 rounded-md border border-[#EBEBEB] bg-[#F8FBFF] px-3 py-1.5 text-xs font-medium text-[#191B1F]">
            <Swords className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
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

        <div className="flex items-center justify-between text-[11px] text-[#8590A6] sm:hidden">
          <span className="font-medium text-[#646A73]">{seats.length} 位入座知乎过来人</span>
          <span>左右滑动切换 →</span>
        </div>

        <div className="no-scrollbar flex snap-x snap-mandatory items-stretch gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0">
          {seats.map((seat, idx) => {
            const seatSpeaking = speakingSeatId === seat.seatId;
            const seatPreparing = Boolean(
              preparingSpeaker && preparingSpeaker.seatId === seat.seatId
            );
            return (
              <div
                key={seat.seatId}
                className="flex w-[78vw] max-w-[276px] shrink-0 snap-start sm:block sm:w-auto sm:max-w-none"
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
      )}

      {/* === COLLAPSIBLE WHAT-IF REALITY SHOCK PRESSURE SANDBOX === */}
      {effectiveViewMode === "spatial" && shockScenarios && shockScenarios.length > 0 && onTriggerShock && (() => {
        const isCustomShockActive =
          Boolean(trimmedShockTitle) &&
          !shockScenarios.some((s) => s.title === trimmedShockTitle);
        return (
          <div className="mt-2 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={showShockSandbox}
                onClick={() => setShowShockSandbox((prev) => !prev)}
                className="inline-flex min-h-8 flex-1 items-center justify-between gap-2 text-left text-xs font-medium text-[#373A40] transition-colors hover:text-[#0066FF]"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
                  <span className="truncate font-semibold text-[#191B1F]">
                    {isDebate
                      ? "反事实压测 · 砸入变数测各方底线"
                      : "命运快进 · 砸入现实变数测 4 席退路"}
                  </span>
                  {trimmedShockTitle && (
                    <span className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#0066FF]">
                      <Zap className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span className="truncate">{trimmedShockTitle}</span>
                    </span>
                  )}
                </span>
                {showShockSandbox ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
                )}
              </button>
              {showShockSandbox && (
                <button
                  type="button"
                  disabled={isBusy}
                  aria-expanded={showCustomShock}
                  onClick={() => setShowCustomShock((prev) => !prev)}
                  className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.08] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {!showCustomShock && (
                    <Plus className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>{showCustomShock ? "收起" : "自定义变数"}</span>
                </button>
              )}
            </div>
            {showShockSandbox && (
              <div className="stage-fade-in mt-2 border-t border-[#EBEBEB] pt-2 pb-1.5">
                {isCustomShockActive && (
                  <p className="mb-1.5 text-[11px] text-[#8590A6]">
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
                        className={`tactile-btn flex min-h-10 min-w-0 flex-col gap-1 rounded-md border px-2.5 py-2 text-left disabled:cursor-not-allowed disabled:opacity-55 ${
                          isActiveShock
                            ? "border-[#0066FF] bg-[#F8FBFF] ring-1 ring-[#0066FF]/15"
                            : "border-[#EBEBEB] bg-white hover:border-[#0066FF]/40"
                        }`}
                      >
                        <span className="flex w-full min-w-0 items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1">
                            {idx % 3 === 0 ? (
                              <Flame className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                            ) : idx % 3 === 1 ? (
                              <CloudRain className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                            ) : (
                              <TrendingDown className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                            )}
                            <span className="rounded-[3px] bg-[#0066FF]/[0.08] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#0066FF]">
                              {isDebate ? `变数 ${idx + 1}` : `快进 ${idx + 1}`}
                            </span>
                          </span>
                          {isActiveShock && (
                            <span className="text-[10px] font-medium text-[#0066FF]">推演中</span>
                          )}
                        </span>
                        <span className="line-clamp-2 text-xs font-medium leading-snug text-[#191B1F]">
                          {scenario.title}
                        </span>
                        {scenario.impactHint && (
                          <span className="line-clamp-1 text-[11px] leading-snug text-[#8590A6] sm:hidden">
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
                    className="stage-fade-in mt-2 flex flex-col gap-1.5 rounded-md border border-[#EBEBEB] bg-white p-1.5 sm:flex-row sm:items-center"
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
                      className="min-w-0 flex-1 rounded-[4px] bg-[#F6F7F9] px-2.5 py-1.5 text-xs text-[#191B1F] placeholder:text-[#8590A6] focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={isBusy || !parsedCustomShock}
                      className="tactile-btn inline-flex min-h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md bg-[#0066FF] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#005CE6] disabled:cursor-not-allowed disabled:opacity-45"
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
        <div className="mt-2 rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] px-3.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <label htmlFor="leaning-meter" className="inline-flex items-center gap-1.5 font-medium text-[#191B1F]">
              {breakdown?.topicKind === "public_debate" ? (
                <Scale className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <Compass className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>
                {breakdown?.topicKind === "public_debate"
                  ? "此刻更认同哪一派"
                  : t.leaningLabel}
              </span>
            </label>
            <span className="font-semibold tabular-nums text-[#0066FF]">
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
                className={`tactile-btn min-h-8 rounded-[4px] border px-2.5 py-0.5 text-[11px] ${
                  leaning.currentValue >= 40 && leaning.currentValue <= 60
                    ? "border-[#EBEBEB] bg-white font-medium text-[#191B1F]"
                    : "border-transparent bg-transparent text-[#646A73] hover:bg-white hover:text-[#0066FF]"
                }`}
              >
                折中/第三路：{breakdown.options[2]}
              </button>
            </div>
          )}
          <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#646A73] sm:contents">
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
                        ? "bg-[#0066FF]/75"
                        : "bg-[#DCDFE6]"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
          {onSimulateCommit ? (
            <div className="mt-2 border-t border-[#EBEBEB] pt-2">
              {!simulatedChoice ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5">
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#646A73]">
                    <Sparkles className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
                    <span>{isDebate ? "试站队：" : "30秒直觉测试："}</span>
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:contents">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSimulatedChoice({
                        side: "left",
                        label: leaning.leftOption,
                        otherLabel: leaning.rightOption,
                      });
                      setGutVerdict(null);
                      onChangeLeaning(20);
                      onSimulateCommit(leaning.leftOption, leaning.rightOption);
                    }}
                    className="tactile-btn min-h-9 max-w-full truncate rounded-[4px] border border-[#DCE8FF] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-45 sm:min-h-7 sm:px-2 sm:py-0.5 sm:text-[11px]"
                  >
                    {isDebate ? `假装站「${leaning.leftOption}」` : `假装拍板「${leaning.leftOption}」`}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSimulatedChoice({
                        side: "right",
                        label: leaning.rightOption,
                        otherLabel: leaning.leftOption,
                      });
                      setGutVerdict(null);
                      onChangeLeaning(80);
                      onSimulateCommit(leaning.rightOption, leaning.leftOption);
                    }}
                    className="tactile-btn min-h-9 max-w-full truncate rounded-[4px] border border-[#DCE8FF] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-45 sm:min-h-7 sm:px-2 sm:py-0.5 sm:text-[11px]"
                  >
                    {isDebate ? `假装站「${leaning.rightOption}」` : `假装拍板「${leaning.rightOption}」`}
                  </button>
                  </div>
                </div>
              ) : isBusy ? (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#0066FF]">
                  <Sparkles className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>
                    正在模拟{isDebate ? "站队" : "拍板"}「{simulatedChoice.label}」，听听双方过来人的忠告与冷水…
                  </span>
                </p>
              ) : gutVerdict === "relief" ? (
                <div className="stage-fade-in flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[#00875A]">
                    直觉已校准：拍板「{simulatedChoice.label}」让你松了口气，可直接点右下角生成决策卡
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSimulatedChoice(null);
                      setGutVerdict(null);
                    }}
                    className="text-[#8590A6] hover:text-[#0066FF]"
                  >
                    重测
                  </button>
                </div>
              ) : (
                <div className="stage-fade-in flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[#191B1F]">
                    刚假装{isDebate ? "站队" : "拍板"}「{simulatedChoice.label}」，此刻心里是——
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setGutVerdict("relief");
                        onChangeLeaning(simulatedChoice.side === "left" ? 15 : 85);
                      }}
                      className="tactile-btn min-h-7 rounded-[4px] bg-[#E6F7F0] px-2.5 py-0.5 font-semibold text-[#00875A] hover:bg-[#00875A] hover:text-white"
                    >
                      松了口气，踏实了
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        const nextSide = simulatedChoice.side === "left" ? "right" : "left";
                        const nextLabel = simulatedChoice.otherLabel;
                        const nextOther = simulatedChoice.label;
                        setSimulatedChoice({ side: nextSide, label: nextLabel, otherLabel: nextOther });
                        setGutVerdict("panic");
                        onChangeLeaning(nextSide === "left" ? 20 : 80);
                        onSimulateCommit(nextLabel, nextOther);
                      }}
                      className="tactile-btn min-h-7 rounded-[4px] border border-[#EBEBEB] bg-white px-2.5 py-0.5 font-medium text-[#373A40] hover:border-[#0066FF] hover:text-[#0066FF]"
                    >
                      有点发慌，改试另一边
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : showLeaningNudge ? (
            <p className="mt-1.5 flex items-start gap-1.5 border-t border-[#EBEBEB] pt-1.5 text-[11px] leading-snug text-[#646A73]">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
              <span>
                {isDebate
                  ? "听完前两位交锋，拨动滑块记录你的观点认同轨迹"
                  : "听完前两位交锋，拨动滑块记录你的心路轨迹"}
              </span>
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
