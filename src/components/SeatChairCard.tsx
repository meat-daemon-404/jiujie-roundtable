"use client";

import { memo } from "react";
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
  shield: "border-[#95DEBD] bg-[#E6F7F0] text-[#00875A]",
  warn: "border-[#FFD591] bg-[#FFF7E6] text-[#D46B08]",
  honest: "border-[#0066FF]/25 bg-[#0066FF]/[0.08] text-[#0066FF]",
  neutral: "border-[#EBEBEB] bg-[#F6F7F9] text-[#646A73]",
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

export const SeatChairCard = memo(function SeatChairCard({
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
      className={`relative flex h-full w-full flex-col rounded-lg border p-2.5 transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
        isSpeaking
          ? "border-[#0066FF] bg-[#F8FBFF] ring-2 ring-[#0066FF]/[0.12]"
          : isTargeted
            ? "border-[#0066FF]/60 bg-[#F8FBFF]/60 ring-1 ring-[#0066FF]/15"
            : `border-[#EBEBEB] bg-white hover:border-[#0066FF]/35 hover:bg-[#FAFBFD] ${
                isDimmed ? "opacity-[0.8]" : ""
              }`
      }`}
    >
      {isBestMatch && seat.matchTier === "high" && (
        <div
          title={seat.matchReason || (isDebate ? "与你补充的关注视角最契合" : "与你补充的背景条件最相近")}
          className="mb-1.5 rounded-[4px] bg-[#0066FF]/[0.07] px-2 py-1 text-xs leading-tight text-[#191B1F]"
        >
          <div className="inline-flex items-center gap-1 font-medium text-[#0066FF]">
            <Target className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{isDebate ? "视角高度契合" : "处境高度相似"}</span>
          </div>
          {seat.matchReason && (
            <p className="mt-0.5 line-clamp-1 text-[11px] font-normal text-[#646A73]">
              {seat.matchReason}
            </p>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        <SeatAvatar index={idx} size={28} speaking={isSpeaking} name={seat.label} />
        <div className="min-w-0 flex-1">
          <div
            title={seat.label}
            className="line-clamp-2 text-xs font-semibold leading-snug text-[#191B1F]"
          >
            {seat.label}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]">
        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${p.dot}`} />
        <span className="font-medium text-[#373A40]">{seat.stanceTag}</span>
        <span aria-hidden="true" className="text-[#DCDFE6]">
          ·
        </span>
        <span className="text-[#8590A6]">{seat.outcomeTag}</span>
        {shockTag && (
          <span
            className={`stage-fade-in inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium ${SHOCK_TAG_TONE[shockTag.tone]}`}
          >
            <ShockTagIcon tone={shockTag.tone} />
            <span>{shockTag.badge.replace(/^(?:🛡️|⚠️|🧭|💬|👂)\s*/u, "")}</span>
          </span>
        )}
        {isSpeaking ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#0066FF]">
              {isPreparing ? "核校中" : "发言中"}
            </span>
            <VoiceBars colorClass={p.dot} />
          </span>
        ) : hasSpoken ? (
          <span
            title="已在本场圆桌发言"
            aria-label="已在本场圆桌发言"
            className="ml-auto inline-flex shrink-0 items-center text-[#0066FF]"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
          </span>
        ) : (
          <span
            title="待命接力发言"
            className="ml-auto shrink-0 text-[11px] font-normal text-[#8590A6]"
          >
            待命
          </span>
        )}
      </div>

      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#646A73]">
        {seat.personaSummary}
      </p>

      {isSpeaking && activeQuote && (
        <div className="stage-fade-in mt-1.5 rounded-[4px] bg-[#0066FF]/[0.06] px-2.5 py-1.5 text-[11px] leading-snug text-[#373A40]">
          <p className="line-clamp-2">“{activeQuote}”</p>
        </div>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#F0F2F7] pt-2">
        {firstSrc ? (
          <button
            type="button"
            onClick={() => onOpenSources?.(allSources, seat.label)}
            className="inline-flex min-h-8 min-w-0 items-center gap-1 truncate rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF] transition-colors hover:bg-[#0066FF]/[0.14]"
          >
            <span className="truncate">
              {firstSrc.voteUpCount > 0
                ? allSources.length > 1
                  ? `▲ ${firstSrc.voteUpCount} 赞 · ${allSources.length}篇`
                  : `▲ ${firstSrc.voteUpCount} 赞`
                : firstSrc.origin === "direct_question"
                  ? allSources.length > 1
                    ? `${allSources.length}篇原问题回答`
                    : "原问题回答"
                  : allSources.length > 1
                    ? `${allSources.length}篇知乎原帖`
                    : "知乎原帖"}
            </span>
            <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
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
          className={`tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 py-1 text-[11px] font-medium disabled:opacity-40 ${
            isTargeted
              ? "bg-[#0066FF] text-white"
              : "text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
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
});
