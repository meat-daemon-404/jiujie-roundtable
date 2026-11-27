"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { MESSAGES } from "@/lib/i18n/messages";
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
import { SeatAvatar } from "./SeatAvatar";
import { TabletopArt } from "./TabletopArt";

const MOOD_GIF: Record<KanshanMood, string> = {
  wave: "/assets/kanshan/wave.gif",
  laptop: "/assets/kanshan/laptop.gif",
  idle: "/assets/kanshan/idle.gif",
  sway: "/assets/kanshan/sway.gif",
  dribble: "/assets/kanshan/dribble.gif",
};

function VoiceBars({ colorClass }: { colorClass: string }) {
  return (
    <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
      <span
        className={`voice-bar voice-bar-active h-full w-[2.5px] rounded-full ${colorClass}`}
        style={{ animationDelay: "0ms" }}
      />
      <span
        className={`voice-bar voice-bar-active h-full w-[2.5px] rounded-full ${colorClass}`}
        style={{ animationDelay: "180ms" }}
      />
      <span
        className={`voice-bar voice-bar-active h-full w-[2.5px] rounded-full ${colorClass}`}
        style={{ animationDelay: "360ms" }}
      />
    </span>
  );
}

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

interface SeatShockTag {
  badge: string;
  tone: "shield" | "warn" | "honest" | "neutral";
}

interface RoundtableStageProps {
  mode: "preview" | "live";
  breakdown?: DilemmaBreakdown | null;
  topicSummary?: string;
  seats?: RoundtableSeat[];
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

const SHOCK_TAG_TONE: Record<SeatShockTag["tone"], string> = {
  shield: "border-emerald-300/90 bg-emerald-50 text-emerald-800",
  warn: "border-amber-300/90 bg-amber-50 text-amber-900",
  honest: "border-indigo-300/90 bg-indigo-50 text-indigo-800",
  neutral: "border-stone-200 bg-stone-100 text-stone-700",
};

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
        <span className="text-[11px] font-semibold tracking-wide text-indigo-900">
          🪞 刘看山 · 防偏听提醒
        </span>
        {onDismiss && (
          <button
            type="button"
            aria-label="收起提醒"
            onClick={onDismiss}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-800"
          >
            ✕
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
          className="inline-flex shrink-0 items-center rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
        >
          {nudge.ctaLabel}
        </button>
      </div>
    </div>
  );
}

const PREVIEW_CHAIRS = [
  { title: "正向亲历席", tag: "走过且觉得值" },
  { title: "踩坑复盘席", tag: "提醒隐性代价" },
  { title: "另一条路席", tag: "相反路径样本" },
  { title: "折中策略席", tag: "先试错再决定" },
];

function SeatChairCard({
  seat,
  idx,
  isSpeaking,
  hasSpoken,
  isTargeted,
  isBestMatch,
  isBusy,
  activeQuote,
  shockTag,
  onSelectSeat,
  onOpenSources,
}: {
  seat: RoundtableSeat;
  idx: number;
  isSpeaking: boolean;
  hasSpoken: boolean;
  isTargeted: boolean;
  isBestMatch: boolean;
  isBusy: boolean;
  activeQuote?: string;
  shockTag?: SeatShockTag;
  onSelectSeat?: (seatId: string) => void;
  onOpenSources?: (sources: SourceReference[], seatLabel?: string) => void;
}) {
  const p = SEAT_PALETTE[idx % SEAT_PALETTE.length];
  const t = MESSAGES;
  const allSources = seat.experiences.map((e) => e.source);
  const firstSrc = allSources[0];

  return (
    <div
      className={`relative rounded-2xl border p-3 backdrop-blur transition-all ${p.bg} ${p.border} ${
        isSpeaking || isTargeted ? p.ring : "shadow-sm hover:shadow-md"
      }`}
    >
      {isSpeaking && (
        <span
          aria-hidden="true"
          className={`seat-speaking-halo pointer-events-none absolute -inset-1 rounded-[18px] border-2 ${p.border}`}
        />
      )}
      {isBestMatch && seat.matchTier === "high" && (
        <div
          title={seat.matchReason || "与你补充的背景条件最相近"}
          className="mb-2 rounded-lg border border-rose-200/80 bg-rose-50/90 px-2 py-1 text-xs leading-tight text-rose-800"
        >
          <div className="font-semibold">🎯 处境高度相似</div>
          {seat.matchReason && (
            <p className="mt-0.5 line-clamp-1 text-[11px] font-normal text-rose-700/90">
              {seat.matchReason}
            </p>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        <SeatAvatar index={idx} size={30} speaking={isSpeaking} />
        <div className="min-w-0 flex-1">
          <div
            title={seat.label}
            className="line-clamp-2 text-xs font-bold leading-snug text-stone-900"
          >
            {seat.label}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${p.pill}`}>
          {seat.stanceTag}
        </span>
        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-600">
          {seat.outcomeTag}
        </span>
        {shockTag && (
          <span
            className={`stage-fade-in rounded border px-1.5 py-0.5 text-[11px] font-semibold ${SHOCK_TAG_TONE[shockTag.tone]}`}
          >
            {shockTag.badge}
          </span>
        )}
        {isSpeaking ? (
          <span className="ml-auto inline-flex items-center">
            <VoiceBars colorClass={p.dot} />
          </span>
        ) : hasSpoken ? (
          <span
            title="已在本场圆桌发言"
            className="ml-auto shrink-0 text-xs font-medium text-emerald-600"
          >
            ✓
          </span>
        ) : (
          <span
            title="待命接力发言"
            className="ml-auto shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-500"
          >
            待命
          </span>
        )}
      </div>

      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-stone-600">
        {seat.personaSummary}
      </p>

      {isSpeaking && activeQuote && (
        <div className="stage-fade-in mt-2 rounded-xl border border-blue-200/80 bg-blue-50/80 px-2.5 py-1.5 text-[11px] leading-snug text-blue-950 shadow-2xs">
          <p className="line-clamp-2">“{activeQuote}”</p>
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-stone-100 pt-2">
        {firstSrc ? (
          <button
            type="button"
            onClick={() => onOpenSources?.(allSources, seat.label)}
            className="truncate text-xs font-medium text-blue-700 hover:underline"
          >
            {allSources.length > 1
              ? firstSrc.voteUpCount > 0
                ? `${allSources.length}篇原帖 · ${firstSrc.voteUpCount}赞 ↗`
                : `${allSources.length}篇原问题回答 ↗`
              : firstSrc.voteUpCount > 0
                ? `原帖 · ${firstSrc.voteUpCount}赞 ↗`
                : "原问题回答 ↗"}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onSelectSeat?.(seat.seatId)}
          className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
            isTargeted
              ? "bg-stone-900 text-white"
              : "bg-stone-100 text-stone-700 hover:bg-stone-200"
          }`}
        >
          {isTargeted ? t.chairActionCalled : t.chairActionCall}
        </button>
      </div>
    </div>
  );
}

export function RoundtableStage({
  mode,
  breakdown = null,
  topicSummary,
  seats = [],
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

  const handleViewTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next: "spatial" | "compare" = viewMode === "spatial" ? "compare" : "spatial";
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

  const hasValidClash =
    Boolean(clashPair) &&
    clashPair !== null &&
    Number.isInteger(clashPair.fromIdx) &&
    Number.isInteger(clashPair.toIdx) &&
    clashPair.fromIdx >= 0 &&
    clashPair.fromIdx <= 3 &&
    clashPair.toIdx >= 0 &&
    clashPair.toIdx <= 3 &&
    clashPair.fromIdx !== clashPair.toIdx;

  const clashFromRay = hasValidClash && clashPair ? RAY_POINTS[clashPair.fromIdx] : null;
  const clashToRay = hasValidClash && clashPair ? RAY_POINTS[clashPair.toIdx] : null;
  const isSameLeftClash =
    hasValidClash && clashPair !== null && clashPair.fromIdx % 2 === 0 && clashPair.toIdx % 2 === 0;
  const isSameRightClash =
    hasValidClash && clashPair !== null && clashPair.fromIdx % 2 === 1 && clashPair.toIdx % 2 === 1;
  const clashCtrlX = isSameLeftClash ? 210 : isSameRightClash ? 390 : 300;
  const clashCtrlY = isSameLeftClash || isSameRightClash ? 150 : 118;
  const showBiasNudge = Boolean(biasNudge) && !isBusy && viewMode === "spatial";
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

  // === PREVIEW MODE (Landing Hero) — Container-query responsive (375px safe!) ===
  if (mode === "preview") {
    return (
      <div className="preview-arena-wrap rounded-[28px] border border-stone-200/90 bg-[#fbf8f2] p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wider text-stone-500">
            {t.previewTitle}
          </span>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
            {t.previewBadge}
          </span>
        </div>

        {/* Wide preview (>= 340px container) */}
        <div className="preview-spatial">
          <div className="grid grid-cols-[minmax(0,1fr)_132px_minmax(0,1fr)] items-center gap-2.5">
            <div className="space-y-2.5">
              {[0, 2].map((i) => (
                <div
                  key={PREVIEW_CHAIRS[i].title}
                  className="flex items-center gap-2 rounded-2xl border border-stone-200/90 bg-white px-2.5 py-2 shadow-2xs"
                >
                  <SeatAvatar index={i} size={26} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-stone-800">
                      {PREVIEW_CHAIRS[i].title}
                    </p>
                    <p className="truncate text-[11px] text-stone-500">
                      {PREVIEW_CHAIRS[i].tag}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="salon-tabletop relative mx-auto flex h-[132px] w-[132px] flex-col items-center justify-center rounded-full border-4 border-[#d6be9c] p-2 text-center">
              <div className="pointer-events-none absolute inset-2 rounded-full border border-dashed border-[#b69262]/45" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={MOOD_GIF[kanshanMood]}
                alt="刘看山主持"
                width={50}
                height={50}
                className="relative z-10 h-12 w-12 rounded-full bg-white/85 object-contain p-0.5 shadow-2xs"
              />
              <span className="relative z-10 mt-1 text-[11px] font-bold text-stone-800">
                刘看山 · 主持
              </span>
            </div>

            <div className="space-y-2.5">
              {[1, 3].map((i) => (
                <div
                  key={PREVIEW_CHAIRS[i].title}
                  className="flex items-center gap-2 rounded-2xl border border-stone-200/90 bg-white px-2.5 py-2 shadow-2xs"
                >
                  <SeatAvatar index={i} size={26} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-stone-800">
                      {PREVIEW_CHAIRS[i].title}
                    </p>
                    <p className="truncate text-[11px] text-stone-500">
                      {PREVIEW_CHAIRS[i].tag}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Compact mobile preview (< 340px container) */}
        <div className="preview-compact space-y-3">
          <div className="salon-tabletop mx-auto flex items-center gap-3 rounded-2xl border-2 border-[#d6be9c] px-4 py-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={MOOD_GIF[kanshanMood]}
              alt="刘看山主持"
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-full bg-white/85 object-contain p-0.5"
            />
            <div>
              <p className="text-xs font-bold text-stone-900">刘看山 · 圆桌主持</p>
              <p className="text-[11px] text-stone-600">抛出纠结，4 位知乎过来人即刻入座</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PREVIEW_CHAIRS.map((chair, i) => (
              <div
                key={chair.title}
                className="flex items-center gap-2 rounded-2xl border border-stone-200/90 bg-white px-2.5 py-2"
              >
                <SeatAvatar index={i} size={24} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-stone-800">{chair.title}</p>
                  <p className="truncate text-[11px] text-stone-500">{chair.tag}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 flex justify-center">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-[11px] font-semibold text-blue-800">
            {t.yourSeatBadge}
          </span>
        </div>
      </div>
    );
  }

  const leftSeats = [seats[0], seats[2]].filter((s): s is RoundtableSeat => Boolean(s));
  const rightSeats = [seats[1], seats[3]].filter((s): s is RoundtableSeat => Boolean(s));
  const bestMatchSeatId = seats.find((s) => s.matchTier === "high")?.seatId ?? null;

  return (
    <div className="roundtable-arena-wrap rounded-[28px] border border-stone-200/90 bg-[#fbf8f2] p-4 shadow-sm sm:p-5">
      {/* Decluttered Top Status Bar: 2 sharp views + single-line expandable evidence pill */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          <span className="text-xs font-semibold text-stone-800">
            {isDebate
              ? `圆桌现场 · ${seats.length} 位知乎答主已入座`
              : t.seatStageTitle(seats.length)}
          </span>
          {spokenSeatIds && seats.length > 0 && (
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-stone-600 shadow-2xs">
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
              className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium tabular-nums text-stone-600 transition hover:border-blue-300 hover:text-blue-700"
            >
              🔍 {evidenceAudit.seatSourceCount} 篇知乎原帖
              {evidenceAudit.totalVotes > 0
                ? ` · ${evidenceAudit.totalVotes.toLocaleString()}赞`
                : ""}{" "}
              {showAuditDetails ? "▲" : "▾"}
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
              aria-selected={viewMode === "spatial"}
              aria-controls={spatialPanelId}
              tabIndex={viewMode === "spatial" ? 0 : -1}
              onKeyDown={handleViewTabKeyDown}
              onClick={() => setViewMode("spatial")}
              className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                viewMode === "spatial"
                  ? "bg-stone-900 text-white"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              🪑 围坐圆桌
            </button>
            <button
              ref={compareTabRef}
              id={compareTabId}
              type="button"
              role="tab"
              aria-selected={viewMode === "compare"}
              aria-controls={comparePanelId}
              tabIndex={viewMode === "compare" ? 0 : -1}
              onKeyDown={handleViewTabKeyDown}
              onClick={() => setViewMode("compare")}
              className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                viewMode === "compare"
                  ? "bg-blue-600 text-white"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              📊 理性对照
            </button>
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
            <div className="rounded-xl border border-amber-300/80 bg-amber-50/85 px-3 py-1.5 text-[11px] leading-relaxed text-amber-950">
              🕰️ {evidenceAudit.temporalWarning}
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
      {viewMode === "compare" && breakdown ? (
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
      {/* === SPATIAL CIRCULAR ROUNDTABLE (@container >= 500px) === */}
      <div className="roundtable-spatial">
        <div className="flex flex-col items-center gap-3.5">
          {/* 12 o'clock: Liu Kanshan Host Chair */}
          <div
            className={`flex items-center gap-3 rounded-2xl border bg-white/95 px-4 py-2 shadow-sm transition ${
              isHostSpeaking
                ? "border-blue-400 ring-2 ring-blue-500/40"
                : "border-stone-200/90"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={MOOD_GIF[kanshanMood]}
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
          {hasValidClash && clashPair && (
          <div className="stage-fade-in flex items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-rose-50/85 px-3 py-1.5 text-xs font-semibold text-rose-800 shadow-2xs">
            <span aria-hidden="true">⚔️</span>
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
                const isActiveRay =
                  Boolean(seat) &&
                  (speakingSeatId === seat.seatId || targetSeatId === seat.seatId);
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
                <div className="stage-fade-in pointer-events-none absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-rose-200/90 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-stone-800 shadow-[0_4px_12px_-4px_rgba(225,29,72,0.28)] backdrop-blur-xs">
                  <span aria-hidden="true">⚔️</span>{" "}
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

      {/* === COMPACT MOBILE RING (@container < 500px) === */}
      <div className="roundtable-compact space-y-3">
        <div
          className={`salon-tabletop flex items-center gap-3 rounded-2xl border-2 p-3 transition-colors motion-reduce:transition-none ${
            trimmedShockTitle ? "border-amber-400/90" : "border-[#d6be9c]"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={MOOD_GIF[kanshanMood]}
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
                <span className="max-w-full truncate rounded-full bg-amber-950/90 px-2 py-0.5 text-[11px] font-medium text-amber-100">
                  💥 {trimmedShockTitle}
                </span>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-stone-700">{topicSummary}</p>
          </div>
        </div>

        {hasValidClash && clashPair && (
          <div className="stage-fade-in flex items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-rose-50/85 px-3 py-1.5 text-xs font-semibold text-rose-800 shadow-2xs">
            <span aria-hidden="true">⚔️</span>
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

        <div className="grid grid-cols-2 gap-2.5">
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
      {viewMode === "spatial" && shockScenarios && shockScenarios.length > 0 && onTriggerShock && (
        <div className="mt-3 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-[#fffdf8] to-amber-50/45 px-3 py-2 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h3 className="text-[11px] font-bold text-stone-800">
              💥 砸入现实变数 · 压力沙盘
            </h3>
            <span className="text-[11px] text-stone-500">
              按知乎原帖抗压边界推演
              <span className="hidden sm:inline">（悬停看冲击）</span>
            </span>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {shockScenarios.map((scenario) => {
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
                  className={`flex min-w-0 flex-col gap-0.5 rounded-xl border px-2.5 py-1.5 text-left transition disabled:cursor-not-allowed disabled:opacity-55 sm:flex-row sm:items-center sm:gap-1.5 ${
                    isActiveShock
                      ? "border-amber-400 bg-amber-50/95 ring-1 ring-amber-400/50 shadow-2xs"
                      : "border-stone-200/90 bg-white/95 hover:border-amber-300 hover:bg-amber-50/40"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 text-[11px]" aria-hidden="true">
                      {scenario.badge.split(" ")[0]}
                    </span>
                    <span
                      className={`truncate text-xs font-semibold ${
                        isActiveShock ? "text-amber-950" : "text-stone-800"
                      }`}
                    >
                      {scenario.title}
                    </span>
                  </span>
                  {scenario.impactHint && (
                    <span className="line-clamp-1 pl-4 text-[11px] leading-snug text-stone-500 sm:hidden">
                      {scenario.impactHint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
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
            <label htmlFor="leaning-meter" className="font-semibold text-stone-800">
              {breakdown?.topicKind === "public_debate"
                ? "听完各方观点，你目前更认同哪一派？"
                : t.leaningLabel}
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
                className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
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
            <input
              id="leaning-meter"
              type="range"
              min={0}
              max={100}
              value={leaning.currentValue}
              onChange={(e) => onChangeLeaning(Number(e.target.value))}
              style={{ "--progress": `${leaning.currentValue}%` } as React.CSSProperties}
              className="leaning-slider h-2 w-full cursor-pointer sm:order-2 sm:flex-1"
            />
          </div>
          {showLeaningNudge && (
            <p className="mt-2 rounded-xl border border-amber-200/80 bg-amber-50/75 px-3 py-1.5 text-[11px] leading-snug text-amber-900">
              {isDebate
                ? "💡 听完前两位交锋，你目前更认同哪一派？拨动滑块记录你的观点认同轨迹"
                : "💡 听完前两位交锋，心里有没有稍微偏向哪一边？拨动滑块记录你的心路轨迹"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
