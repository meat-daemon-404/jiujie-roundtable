"use client";

import { useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { Check, Plus, Target } from "lucide-react";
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
import type { SeatShockTag } from "./SeatChairCard";
import { LeaningCommitBar } from "./stage/LeaningCommitBar";
import { ShockSandbox, type ShockScenarioItem } from "./stage/ShockSandbox";
import { SpatialArena, type BiasNudgeInfo, type ClashPairInfo } from "./stage/SpatialArena";
import { StageHeaderBar } from "./stage/StageHeaderBar";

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

  const spatialTabRef = useRef<HTMLButtonElement>(null);
  const compareTabRef = useRef<HTMLButtonElement>(null);
  const stageUid = useId();
  const clashGradId = `${stageUid}-clash`;
  const spatialTabId = `${stageUid}-tab-spatial`;
  const compareTabId = `${stageUid}-tab-compare`;
  const spatialPanelId = `${stageUid}-panel-spatial`;
  const comparePanelId = `${stageUid}-panel-compare`;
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
  const showBiasNudge = Boolean(biasNudge) && !isBusy && effectiveViewMode === "spatial";

  const sentimentCounts = seats.reduce(
    (acc, s) => {
      const sent = s.experiences[0]?.outcomeSentiment ?? "mixed";
      acc[sent] += 1;
      return acc;
    },
    { positive: 0, mixed: 0, regret: 0 }
  );

  const topMatchedSeat =
    seats.find((s) => s.matchTier === "high") ??
    seats.find((s) => s.matchTier === "medium") ??
    seats[0] ??
    null;

  return (
    <div className="@container roundtable-arena-wrap salon-desk-card relative overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] bg-white px-4 py-3 sm:rounded-lg sm:border sm:px-5 sm:py-3.5 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
      <StageHeaderBar
        seatCount={seats.length}
        spokenCount={spokenSeatIds ? spokenSeatIds.size : undefined}
        isDebate={isDebate}
        showQuickGuide={showQuickGuide}
        onToggleQuickGuide={() => (showQuickGuide ? dismissQuickGuide() : setGuideOverride(true))}
        onDismissQuickGuide={dismissQuickGuide}
        contextTrigger={contextTrigger}
        contextDrawer={contextDrawer}
        evidenceAudit={evidenceAudit}
        showAuditDetails={showAuditDetails}
        onToggleAuditDetails={() => setShowAuditDetails((prev) => !prev)}
        sentimentCounts={sentimentCounts}
        modeLabel={modeLabel}
        hasCompareView={hasCompareView}
        effectiveViewMode={effectiveViewMode}
        onSelectViewMode={setViewMode}
        onViewTabKeyDown={handleViewTabKeyDown}
        spatialTabRef={spatialTabRef}
        compareTabRef={compareTabRef}
        spatialTabId={spatialTabId}
        compareTabId={compareTabId}
        spatialPanelId={spatialPanelId}
        comparePanelId={comparePanelId}
      />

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
          {/* Always-visible 0ms Reality Context Chips Strip */}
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

          <SpatialArena
            seats={seats}
            spokenSeatIds={spokenSeatIds}
            kanshanMood={kanshanMood}
            topicSummary={topicSummary}
            topicKind={breakdown?.topicKind}
            isHostSpeaking={isHostSpeaking}
            speakingSeatId={speakingSeatId}
            preparingSpeaker={preparingSpeaker}
            targetSeatId={targetSeatId}
            activeQuote={activeQuote}
            spotlightAngle={spotlightAngle}
            isBusy={isBusy}
            clashPair={clashPair}
            clashGradId={clashGradId}
            activeShockTitle={activeShockTitle}
            seatShockTags={seatShockTags}
            activeUserName={activeUserName}
            showBiasNudge={showBiasNudge}
            biasNudge={biasNudge}
            onAcceptBiasNudge={onAcceptBiasNudge}
            onDismissBiasNudge={onDismissBiasNudge}
            onSelectSeat={onSelectSeat}
            onOpenSources={onOpenSources}
          />

          {shockScenarios && shockScenarios.length > 0 && onTriggerShock && (
            <ShockSandbox
              shockScenarios={shockScenarios}
              activeShockTitle={activeShockTitle}
              isDebate={isDebate}
              isBusy={isBusy}
              onTriggerShock={onTriggerShock}
            />
          )}
        </div>
      )}

      {leaning && onChangeLeaning && (
        <LeaningCommitBar
          leaning={leaning}
          breakdown={breakdown}
          isBusy={isBusy}
          showLeaningNudge={showLeaningNudge}
          onChangeLeaning={onChangeLeaning}
          onSimulateCommit={onSimulateCommit}
        />
      )}
    </div>
  );
}
