"use client";

import { MESSAGES } from "@/lib/i18n/messages";
import { SEAT_PALETTE } from "@/lib/roundtable/constants";
import type { RoundtableSeat, SourceReference } from "@/lib/roundtable/types";
import { SeatAvatar } from "./SeatAvatar";

export interface SeatShockTag {
  badge: string;
  tone: "shield" | "warn" | "honest" | "neutral";
}

const SHOCK_TAG_TONE: Record<SeatShockTag["tone"], string> = {
  shield: "border-emerald-300/90 bg-emerald-50 text-emerald-800",
  warn: "border-amber-300/90 bg-amber-50 text-amber-900",
  honest: "border-indigo-300/90 bg-indigo-50 text-indigo-800",
  neutral: "border-stone-200 bg-stone-100 text-stone-700",
};

export function VoiceBars({ colorClass }: { colorClass: string }) {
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

export function SeatChairCard({
  seat,
  idx,
  isSpeaking,
  hasSpoken,
  isTargeted,
  isBestMatch,
  isBusy,
  topicKind,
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
  topicKind?: "personal_choice" | "public_debate";
  activeQuote?: string;
  shockTag?: SeatShockTag;
  onSelectSeat?: (seatId: string) => void;
  onOpenSources?: (sources: SourceReference[], seatLabel?: string) => void;
}) {
  const p = SEAT_PALETTE[idx % SEAT_PALETTE.length];
  const t = MESSAGES;
  const isDebate = topicKind === "public_debate";
  const allSources = seat.experiences.map((e) => e.source);
  const firstSrc = allSources[0];

  return (
    <div
      className={`relative rounded-2xl border p-3 backdrop-blur transition-all duration-200 motion-reduce:transition-none ${p.bg} ${p.border} ${
        isSpeaking || isTargeted
          ? p.ring
          : "shadow-[0_4px_14px_-10px_rgba(72,46,18,0.28)] hover:shadow-[0_10px_24px_-14px_rgba(72,46,18,0.34)] motion-safe:hover:-translate-y-0.5"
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
          title={seat.matchReason || (isDebate ? "与你补充的关注视角最契合" : "与你补充的背景条件最相近")}
          className="mb-2 rounded-lg border border-rose-200/80 bg-rose-50/90 px-2 py-1 text-xs leading-tight text-rose-800"
        >
          <div className="font-semibold">{isDebate ? "🎯 视角高度契合" : "🎯 处境高度相似"}</div>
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

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-[#eee4d4] pt-2">
        {firstSrc ? (
          <button
            type="button"
            onClick={() => onOpenSources?.(allSources, seat.label)}
            className="min-w-0 truncate text-xs font-medium text-blue-700 hover:underline"
          >
            {allSources.length > 1
              ? firstSrc.voteUpCount > 0
                ? `${allSources.length}篇原帖 · ${firstSrc.voteUpCount}赞 ↗`
                : firstSrc.origin === "direct_question"
                  ? `${allSources.length}篇原问题回答 ↗`
                  : `${allSources.length}篇知乎原帖 ↗`
              : firstSrc.voteUpCount > 0
                ? `原帖 · ${firstSrc.voteUpCount}赞 ↗`
                : firstSrc.origin === "direct_question"
                  ? "原问题回答 ↗"
                  : "知乎原帖 ↗"}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={isBusy}
          aria-pressed={isTargeted}
          aria-label={isTargeted ? `取消点名「${seat.label}」` : `点名「${seat.label}」发言`}
          onClick={() => onSelectSeat?.(seat.seatId)}
          className={`min-h-8 shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs font-semibold transition disabled:opacity-40 ${
            isTargeted
              ? "bg-stone-900 text-amber-100 shadow-2xs"
              : "bg-[#f4ece0] text-stone-800 hover:bg-stone-900 hover:text-amber-50"
          }`}
        >
          {isTargeted ? t.chairActionCalled : t.chairActionCall}
        </button>
      </div>
    </div>
  );
}
