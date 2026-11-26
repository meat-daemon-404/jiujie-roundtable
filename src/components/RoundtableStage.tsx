"use client";

import { useState } from "react";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  RoundtableSeat,
  SourceReference,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";
import type { KanshanMood } from "./KanshanHost";
import { SeatAvatar } from "./SeatAvatar";
import { TabletopArt } from "./TabletopArt";
import { WeightCompassPanel } from "./WeightCompassPanel";

const MOOD_GIF: Record<KanshanMood, string> = {
  wave: "/assets/kanshan/wave.gif",
  laptop: "/assets/kanshan/laptop.gif",
  idle: "/assets/kanshan/idle.gif",
  sway: "/assets/kanshan/sway.gif",
  dribble: "/assets/kanshan/dribble.gif",
};

export const SEAT_PALETTE = [
  {
    name: "cobalt",
    badge: "bg-blue-600 text-white",
    border: "border-blue-300/90",
    bg: "bg-white/95",
    pill: "bg-blue-50 text-blue-800 border-blue-200/80",
    ring: "ring-2 ring-blue-500 shadow-lg shadow-blue-500/15",
    dot: "bg-blue-500",
    angle: -55, // 10 o'clock
  },
  {
    name: "amber",
    badge: "bg-amber-600 text-white",
    border: "border-amber-300/90",
    bg: "bg-white/95",
    pill: "bg-amber-50 text-amber-900 border-amber-200/80",
    ring: "ring-2 ring-amber-500 shadow-lg shadow-amber-500/15",
    dot: "bg-amber-500",
    angle: 55, // 2 o'clock
  },
  {
    name: "emerald",
    badge: "bg-emerald-600 text-white",
    border: "border-emerald-300/90",
    bg: "bg-white/95",
    pill: "bg-emerald-50 text-emerald-900 border-emerald-200/80",
    ring: "ring-2 ring-emerald-500 shadow-lg shadow-emerald-500/15",
    dot: "bg-emerald-500",
    angle: -125, // 8 o'clock
  },
  {
    name: "violet",
    badge: "bg-violet-600 text-white",
    border: "border-violet-300/90",
    bg: "bg-white/95",
    pill: "bg-violet-50 text-violet-900 border-violet-200/80",
    ring: "ring-2 ring-violet-500 shadow-lg shadow-violet-500/15",
    dot: "bg-violet-500",
    angle: 125, // 4 o'clock
  },
];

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

interface RoundtableStageProps {
  mode: "preview" | "live";
  locale?: Locale;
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
  locale,
  isSpeaking,
  hasSpoken,
  isTargeted,
  isBestMatch,
  isBusy,
  onSelectSeat,
  onOpenSources,
}: {
  seat: RoundtableSeat;
  idx: number;
  locale: Locale;
  isSpeaking: boolean;
  hasSpoken: boolean;
  isTargeted: boolean;
  isBestMatch: boolean;
  isBusy: boolean;
  onSelectSeat?: (seatId: string) => void;
  onOpenSources?: (sources: SourceReference[], seatLabel?: string) => void;
}) {
  const p = SEAT_PALETTE[idx % SEAT_PALETTE.length];
  const t = MESSAGES[locale];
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
          className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-0.5 text-xs font-semibold transition ${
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
  locale = "zh",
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
}: RoundtableStageProps) {
  const [viewMode, setViewMode] = useState<"spatial" | "compare">("spatial");
  const [showAuditDetails, setShowAuditDetails] = useState(false);
  const t = MESSAGES[locale];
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
            {t.seatStageTitle(seats.length)}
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
              type="button"
              role="tab"
              aria-selected={viewMode === "spatial"}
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
              type="button"
              role="tab"
              aria-selected={viewMode === "compare"}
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
        <div className="stage-fade-in mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200/80 bg-white/90 px-3.5 py-2.5 text-xs tabular-nums text-stone-600">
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
      )}

      {/* Honest Sample-Skew Warning (never pretends false balance) */}
      {evidenceAudit?.sampleSkewWarning && (
        <div className="mb-3 rounded-2xl border border-amber-300/80 bg-amber-50/85 px-3.5 py-2 text-xs leading-relaxed text-amber-950">
          {evidenceAudit.sampleSkewWarning}
        </div>
      )}

      {/* === UNIFIED RATIONAL COMPARISON VIEW (Focus Lens + Ranked 4-Seat Matrix) === */}
      {viewMode === "compare" && breakdown ? (
        <WeightCompassPanel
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
      ) : (
        <>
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
                <span className="text-xs font-bold text-stone-900">
                  {locale === "en" ? "Liu Kanshan" : "刘看山"}
                </span>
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

          {/* 3-Column Spatial Ring with active speaking / targeting sight-lines */}
          <div className="relative grid w-full grid-cols-[minmax(0,1fr)_208px_minmax(0,1fr)] items-center gap-2.5">
            <svg
              aria-hidden="true"
              viewBox="0 0 600 300"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              {[
                { idx: 0, x1: 170, y1: 80 },
                { idx: 1, x1: 430, y1: 80 },
                { idx: 2, x1: 170, y1: 220 },
                { idx: 3, x1: 430, y1: 220 },
              ].map((ray) => {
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
            </svg>

            <div className="relative z-10 flex flex-col gap-3">
              {leftSeats.map((seat) => {
                const realIdx = seats.findIndex((s) => s.seatId === seat.seatId);
                return (
                  <SeatChairCard
                    key={seat.seatId}
                    seat={seat}
                    idx={realIdx}
                    locale={locale}
                    isSpeaking={speakingSeatId === seat.seatId}
                    hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
                    isTargeted={targetSeatId === seat.seatId}
                    isBestMatch={bestMatchSeatId === seat.seatId}
                    isBusy={isBusy}
                    onSelectSeat={onSelectSeat}
                    onOpenSources={onOpenSources}
                  />
                );
              })}
            </div>

            {/* Center: Flagship 3D Warm Oak & Brass Editorial Tabletop */}
            <div className="relative z-10 flex items-center justify-center">
              <TabletopArt
                topicSummary={topicSummary}
                activeQuote={activeQuote}
                speakingSeatLabel={speakingSeat?.label}
                isHostSpeaking={isHostSpeaking}
                spotlightAngle={spotlightAngle}
                topicBadge={t.topicBadge}
                spokenCount={spokenSeatIds ? spokenSeatIds.size : 0}
                totalSeats={seats.length}
              />
            </div>

            <div className="relative z-10 flex flex-col gap-3">
              {rightSeats.map((seat) => {
                const realIdx = seats.findIndex((s) => s.seatId === seat.seatId);
                return (
                  <SeatChairCard
                    key={seat.seatId}
                    seat={seat}
                    idx={realIdx}
                    locale={locale}
                    isSpeaking={speakingSeatId === seat.seatId}
                    hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
                    isTargeted={targetSeatId === seat.seatId}
                    isBestMatch={bestMatchSeatId === seat.seatId}
                    isBusy={isBusy}
                    onSelectSeat={onSelectSeat}
                    onOpenSources={onOpenSources}
                  />
                );
              })}
            </div>
          </div>

          {/* 6 o'clock: User's Own Chair */}
          <div className="flex items-center gap-2 rounded-full border border-stone-300/80 bg-white px-4 py-1.5 text-xs shadow-xs">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stone-900 text-[11px] font-bold text-white">
              你
            </span>
            <span className="whitespace-nowrap font-semibold text-stone-800">
              {t.userSeatTitle}
            </span>
            <span className="text-stone-400">·</span>
            <span className="text-stone-600">
              {targetSeat ? (
                <>
                  {locale === "en" ? "Addressing " : "正准备向 "}
                  <strong className="text-blue-700">「{targetSeat.label}」</strong>
                  {locale === "en" ? "" : " 追问"}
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
        <div className="salon-tabletop flex items-center gap-3 rounded-2xl border-2 border-[#d6be9c] p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={MOOD_GIF[kanshanMood]}
            alt="刘看山主持"
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-xl bg-white/85 object-contain"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-stone-900">刘看山 · 圆桌主持</span>
              {isHostSpeaking && <VoiceBars colorClass="bg-blue-600" />}
            </div>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-stone-700">{topicSummary}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {seats.map((seat, idx) => (
            <SeatChairCard
              key={seat.seatId}
              seat={seat}
              idx={idx}
              locale={locale}
              isSpeaking={speakingSeatId === seat.seatId}
              hasSpoken={Boolean(spokenSeatIds?.has(seat.seatId))}
              isTargeted={targetSeatId === seat.seatId}
              isBestMatch={bestMatchSeatId === seat.seatId}
              isBusy={isBusy}
              onSelectSeat={onSelectSeat}
              onOpenSources={onOpenSources}
            />
          ))}
        </div>
      </div>
        </>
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
              💡 听完前两位交锋，心里有没有稍微偏向哪一边？拨动滑块记录你的心路轨迹
            </p>
          )}
        </div>
      )}
    </div>
  );
}
