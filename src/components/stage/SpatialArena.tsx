"use client";

import { Ear, Eye, Flame, Swords, X } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { isValidClashPair } from "@/lib/roundtable/bias-mirror";
import type { RoundtableSeat, SourceReference } from "@/lib/roundtable/types";
import { KANSHAN_MOOD_GIF, type KanshanMood } from "../KanshanHost";
import { SeatChairCard, VoiceBars, type SeatShockTag } from "../SeatChairCard";
import { TabletopArt } from "../TabletopArt";

export interface BiasNudgeInfo {
  key: string;
  kind: string;
  message: string;
  suggestedSeatId: string;
  suggestedSeatLabel: string;
  ctaLabel: string;
  prompt: string;
}

export interface ClashPairInfo {
  fromIdx: number;
  toIdx: number;
  label?: string;
}

const RAY_POINTS = [
  { idx: 0, x1: 170, y1: 80 },
  { idx: 1, x1: 430, y1: 80 },
  { idx: 2, x1: 170, y1: 220 },
  { idx: 3, x1: 430, y1: 220 },
] as const;

const SEAT_GRID_SLOT_CLASS = [
  "@[580px]:col-start-1 @[580px]:row-start-1",
  "@[580px]:col-start-3 @[580px]:row-start-1",
  "@[580px]:col-start-1 @[580px]:row-start-2",
  "@[580px]:col-start-3 @[580px]:row-start-2",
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

export interface SpatialArenaProps {
  seats: RoundtableSeat[];
  spokenSeatIds?: ReadonlySet<string>;
  kanshanMood: KanshanMood;
  topicSummary?: string;
  topicKind?: "personal_choice" | "public_debate";
  isHostSpeaking: boolean;
  speakingSeatId: string | null;
  preparingSpeaker?: { seatId: string; speakerName: string } | null;
  targetSeatId: string;
  activeQuote?: string;
  spotlightAngle: number | null;
  isBusy: boolean;
  clashPair: ClashPairInfo | null;
  clashGradId: string;
  activeShockTitle?: string | null;
  seatShockTags?: Record<string, SeatShockTag>;
  activeUserName?: string | null;
  showBiasNudge: boolean;
  biasNudge: BiasNudgeInfo | null;
  onAcceptBiasNudge?: (prompt: string, seatId: string) => void;
  onDismissBiasNudge?: () => void;
  onSelectSeat?: (seatId: string) => void;
  onOpenSources?: (sources: SourceReference[], seatLabel?: string) => void;
}

/**
 * Single-tree 4-chair Spatial Arena powered purely by Tailwind v4 `@container` + `@[580px]:` CSS Grid.
 * Zero ResizeObserver, zero layout flicker, strictly 4 mounted SeatChairCard nodes across mobile & desktop.
 */
export function SpatialArena({
  seats,
  spokenSeatIds,
  kanshanMood,
  topicSummary,
  topicKind,
  isHostSpeaking,
  speakingSeatId,
  preparingSpeaker = null,
  targetSeatId,
  activeQuote,
  spotlightAngle,
  isBusy,
  clashPair,
  clashGradId,
  activeShockTitle = null,
  seatShockTags,
  activeUserName = null,
  showBiasNudge,
  biasNudge,
  onAcceptBiasNudge,
  onDismissBiasNudge,
  onSelectSeat,
  onOpenSources,
}: SpatialArenaProps) {
  const t = MESSAGES;
  const speakingSeat = seats.find((s) => s.seatId === speakingSeatId);
  const targetSeat = seats.find((s) => s.seatId === targetSeatId);
  const bestMatchSeatId = seats.find((s) => s.matchTier === "high")?.seatId ?? null;
  const trimmedUserName = activeUserName?.trim() || "";
  const trimmedShockTitle = activeShockTitle?.trim() || "";

  const hasValidClash = isValidClashPair(clashPair);
  const clashFromRay = hasValidClash && clashPair ? RAY_POINTS[clashPair.fromIdx] : null;
  const clashToRay = hasValidClash && clashPair ? RAY_POINTS[clashPair.toIdx] : null;
  const isSameLeftClash =
    hasValidClash && clashPair !== null && clashPair.fromIdx % 2 === 0 && clashPair.toIdx % 2 === 0;
  const isSameRightClash =
    hasValidClash && clashPair !== null && clashPair.fromIdx % 2 === 1 && clashPair.toIdx % 2 === 1;
  const clashCtrlX = isSameLeftClash ? 210 : isSameRightClash ? 390 : 300;
  const clashCtrlY = isSameLeftClash || isSameRightClash ? 150 : 118;

  return (
    <div className="flex flex-col gap-2.5 @[580px]:items-center @[580px]:gap-2">
      {/* Compact mobile host strip (< 580px container) */}
      <div className="flex items-center gap-3 rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] p-2.5 @[580px]:hidden">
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

      {/* Compact mobile clash pill (< 580px container) */}
      {hasValidClash && clashPair && (
        <div className="stage-fade-in flex items-center justify-center gap-1.5 rounded-md border border-[#EBEBEB] bg-[#F8FBFF] px-3 py-1.5 text-xs font-medium text-[#191B1F] @[580px]:hidden">
          <Swords className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">{clashPair.label || "针锋相对"}</span>
        </div>
      )}

      {/* Anti-Confirmation-Bias Micro-Nudge */}
      {showBiasNudge && biasNudge && (
        <BiasNudgeCard
          nudge={biasNudge}
          onAccept={onAcceptBiasNudge}
          onDismiss={onDismissBiasNudge}
        />
      )}

      {/* Mobile horizontal-scroll hint (< sm) */}
      <div className="flex items-center justify-between text-[11px] text-[#8590A6] sm:hidden">
        <span className="font-medium text-[#646A73]">{seats.length} 位入座知乎过来人</span>
        <span>左右滑动切换 →</span>
      </div>

      {/* Single 4-Chair DOM Tree: horizontal swipe (<sm) -> 2-col (sm..<580px) -> 3-col Spatial Ring (@[580px]:) */}
      <div className="no-scrollbar relative flex w-full snap-x snap-mandatory items-stretch gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 @[580px]:grid-cols-[minmax(0,1fr)_208px_minmax(0,1fr)] @[580px]:grid-rows-2 @[580px]:items-center @[580px]:gap-2.5">
        {/* Crisp Zhihu sight-lines & clash arc SVG (visible in >= 580px spatial ring) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 300"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 hidden h-full w-full @[580px]:block"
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
            const isActiveRay = speakingSeatId === seat.seatId || targetSeatId === seat.seatId;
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

        {/* Centerpiece Tabletop Dial (spans both rows in col 2 at @[580px]:) */}
        <div className="relative z-10 hidden items-center justify-center @[580px]:col-start-2 @[580px]:row-span-2 @[580px]:row-start-1 @[580px]:flex">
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

        {/* Single 4-Chair Render Loop */}
        {seats.map((seat, idx) => {
          const seatSpeaking = speakingSeatId === seat.seatId;
          const seatPreparing = Boolean(
            preparingSpeaker && preparingSpeaker.seatId === seat.seatId
          );
          const slotClass = SEAT_GRID_SLOT_CLASS[idx] ?? "";
          return (
            <div
              key={seat.seatId}
              className={`relative z-10 flex w-[78vw] max-w-[276px] shrink-0 snap-start sm:block sm:w-auto sm:max-w-none ${slotClass}`}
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
                topicKind={topicKind}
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

      {/* 6 o'clock active targeting pill (spatial desktop layout) */}
      {targetSeat && (
        <div className="stage-fade-in hidden max-w-full items-center gap-2 rounded-full border border-[#DCE8FF] bg-[#F5F9FF] px-3 py-1 text-xs @[580px]:flex">
          <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#0066FF] text-[10px] font-semibold text-white">
            {trimmedUserName ? trimmedUserName.slice(0, 1) : "你"}
          </span>
          <span className="truncate text-[#373A40]">
            正准备向 <strong className="font-semibold text-[#0066FF]">「{targetSeat.label}」</strong> 追问
          </span>
        </div>
      )}
    </div>
  );
}
