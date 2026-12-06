"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Compass,
  MessageSquare,
  ShieldCheck,
  Target,
} from "lucide-react";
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
  neutral: "border-[#dfd2be] bg-[#faf7f2] text-[#3d3833]",
};

function ShockTagIcon({ tone }: { tone: SeatShockTag["tone"] }) {
  if (tone === "shield") {
    return <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />;
  }
  if (tone === "warn") {
    return <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />;
  }
  if (tone === "honest") {
    return <Compass className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />;
  }
  return <MessageSquare className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />;
}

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
  isPreparing = false,
  hasActiveSpeaker = false,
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
  isPreparing?: boolean;
  hasActiveSpeaker?: boolean;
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
  const isDimmed = hasActiveSpeaker && !isSpeaking && !isTargeted;

  return (
    <div
      className={`relative rounded-2xl border p-3 backdrop-blur transition-[border-color,background-color,box-shadow,opacity,transform] duration-200 ${
        isSpeaking
          ? `${p.bg} ${p.border} ${p.ring} scale-[1.015] motion-reduce:scale-100`
          : isTargeted
            ? `${p.bg} ${p.border} ${p.ring}`
            : `salon-card-subtle salon-hover-lift border-[#e4d7c2] bg-[#fffdf9]/95 hover:border-[#c89d66] hover:bg-white hover:shadow-[0_10px_24px_-14px_rgba(84,53,21,0.28)] ${
                isDimmed ? "opacity-[0.82]" : ""
              }`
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
          <div className="inline-flex items-center gap-1 font-semibold">
            <Target className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{isDebate ? "视角高度契合" : "处境高度相似"}</span>
          </div>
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
            className="line-clamp-2 text-xs font-bold leading-snug text-[#1c1917]"
          >
            {seat.label}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]">
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${p.dot}`} />
        <span className="font-medium text-[#3d3833]">{seat.stanceTag}</span>
        <span aria-hidden="true" className="text-[#c89d66]">
          ·
        </span>
        <span className="text-[#6c655d]">{seat.outcomeTag}</span>
        {shockTag && (
          <span
            className={`stage-fade-in inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${SHOCK_TAG_TONE[shockTag.tone]}`}
          >
            <ShockTagIcon tone={shockTag.tone} />
            <span>{shockTag.badge.replace(/^(?:🛡️|⚠️|🧭|💬|👂)\s*/u, "")}</span>
          </span>
        )}
        {isSpeaking ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#1763e8]">
              {isPreparing ? "核校中" : "发言中"}
            </span>
            <VoiceBars colorClass={p.dot} />
          </span>
        ) : hasSpoken ? (
          <span
            title="已在本场圆桌发言"
            aria-label="已在本场圆桌发言"
            className="ml-auto inline-flex shrink-0 items-center text-emerald-700"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
          </span>
        ) : (
          <span
            title="待命接力发言"
            className="ml-auto shrink-0 text-[11px] font-medium text-[#6f6860]"
          >
            待命
          </span>
        )}
      </div>

      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#6c655d]">
        {seat.personaSummary}
      </p>

      {isSpeaking && activeQuote && (
        <div className="stage-fade-in mt-2 rounded-xl border border-blue-200/80 bg-[#eaf2ff]/85 px-2.5 py-1.5 text-[11px] leading-snug text-[#1c1917] shadow-2xs">
          <p className="line-clamp-2">“{activeQuote}”</p>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-[#ebe1d0] pt-2">
        {firstSrc ? (
          <button
            type="button"
            onClick={() => onOpenSources?.(allSources, seat.label)}
            className="inline-flex min-h-8 min-w-0 items-center gap-0.5 truncate text-xs font-medium tabular-nums text-[#1763e8] hover:text-[#1354c7] hover:underline"
          >
            <span className="truncate">
              {allSources.length > 1
                ? firstSrc.voteUpCount > 0
                  ? `${allSources.length}篇原帖 · ${firstSrc.voteUpCount}赞`
                  : firstSrc.origin === "direct_question"
                    ? `${allSources.length}篇原问题回答`
                    : `${allSources.length}篇知乎原帖`
                : firstSrc.voteUpCount > 0
                  ? `原帖 · ${firstSrc.voteUpCount}赞`
                  : firstSrc.origin === "direct_question"
                    ? "原问题回答"
                    : "知乎原帖"}
            </span>
            <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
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
          className={`tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
            isTargeted
              ? "bg-[#1c1917] text-[#fbf7ef] shadow-2xs"
              : "bg-[#f4ece0]/75 text-[#3d3833] hover:bg-[#1c1917] hover:text-[#fbf7ef]"
          }`}
        >
          {isTargeted && (
            <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
          )}
          <span>{isTargeted ? t.chairActionCalled : t.chairActionCall}</span>
        </button>
      </div>
    </div>
  );
}
