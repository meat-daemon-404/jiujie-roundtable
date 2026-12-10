"use client";

import { memo, useMemo } from "react";
import { Mic, Paperclip, Square, Swords, Volume2, Zap } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { CITATION_ID, CITATION_SPLIT, SEAT_PALETTE } from "@/lib/roundtable/constants";
import type { RoundtableTurn, SourceReference } from "@/lib/roundtable/types";
import type { VoiceQueueItem } from "@/lib/roundtable/useRoundtableVoice";

export interface TurnCardItemProps {
  turn: RoundtableTurn;
  isStreamingThis: boolean;
  seatIdx: number;
  matchedSeatLabel?: string;
  isResonated: boolean;
  isVoiceSpeaking: boolean;
  isAnimatedHost: boolean;
  voiceSupported: boolean;
  canChallenge: boolean;
  isBusy: boolean;
  isDebate: boolean;
  sourceMap: Map<string, SourceReference>;
  onOpenSource: (source: SourceReference) => void;
  onToggleResonate: (turn: RoundtableTurn) => void;
  onChallengeTurn: (turn: RoundtableTurn) => void;
  onSpeakNow: (item: VoiceQueueItem) => void;
  onStopVoice: () => void;
}

export const MemoizedTurnCard = memo(function TurnCardItem({
  turn,
  isStreamingThis,
  seatIdx,
  matchedSeatLabel,
  isResonated,
  isVoiceSpeaking,
  isAnimatedHost,
  voiceSupported,
  canChallenge,
  isBusy,
  isDebate,
  sourceMap,
  onOpenSource,
  onToggleResonate,
  onChallengeTurn,
  onSpeakNow,
  onStopVoice,
}: TurnCardItemProps) {
  const t = MESSAGES;
  const seatStyle = seatIdx >= 0 ? SEAT_PALETTE[seatIdx % SEAT_PALETTE.length] : null;
  const isUserShockTurn =
    turn.speakerType === "user" &&
    (turn.speakerName.includes("现实变数") || /^(?:💥\s*)?现实变数推演：/u.test(turn.content));
  const isUserClashTurn =
    turn.speakerType === "user" &&
    !isUserShockTurn &&
    (turn.speakerName.includes("点名追问") || /^(?:⚡\s*)?针对「/u.test(turn.content));
  const displayTurnContent =
    turn.speakerType === "user"
      ? turn.content.replace(/^(?:⚡|💥)\s*/u, "")
      : turn.content;

  const renderedParts = useMemo(() => {
    const parts = displayTurnContent.split(CITATION_SPLIT);
    return parts.map((part, idx) => {
      const match = part.match(CITATION_ID);
      if (!match) return <span key={idx}>{part}</span>;
      const srcId = match[1];
      const src = sourceMap.get(srcId);
      if (!src) return null;
      return (
        <button
          key={`${srcId}_${idx}`}
          type="button"
          onClick={() => onOpenSource(src)}
          className="mx-1 inline-flex items-center rounded-[4px] bg-[#0066FF]/[0.07] px-1.5 py-0.5 text-xs font-medium tabular-nums text-[#0066FF] transition-colors hover:bg-[#0066FF]/[0.14]"
        >
          {src.voteUpCount > 0
            ? `来源 · ${src.voteUpCount}赞`
            : src.origin === "direct_question"
              ? "来源 · 原问题答主"
              : "来源 · 知乎原帖"}
        </button>
      );
    });
  }, [displayTurnContent, sourceMap, onOpenSource]);

  const hasActiveTurnAction = isResonated || isVoiceSpeaking;
  const isDowngradedSeat = Boolean(turn.downgradedToSpeculation && matchedSeatLabel);
  const resolvedSpeakerName =
    isDowngradedSeat && turn.speakerName.includes("刘看山")
      ? matchedSeatLabel!
      : turn.speakerName;
  const showHostAvatar = turn.speakerType === "host" && !isDowngradedSeat;
  const primarySource = useMemo(() => {
    if (turn.speakerType !== "seat" || !Array.isArray(turn.citedSourceIds)) return null;
    for (const id of turn.citedSourceIds) {
      const found = sourceMap.get(id);
      if (found && found.excerpt?.trim()) return found;
    }
    return null;
  }, [turn.speakerType, turn.citedSourceIds, sourceMap]);

  return (
    <article
      className={`turn-card-cv group stage-fade-in transition-colors ${
        turn.speakerType === "user"
          ? "ml-6 rounded-lg bg-[#191B1F] p-3.5 text-white"
          : showHostAvatar
            ? "rounded-lg bg-[#F6F7F9] px-3.5 py-2.5 text-[#191B1F]"
            : isResonated
              ? "rounded-lg border border-[#0066FF]/20 bg-[#F8FBFF] p-3 text-[#191B1F]"
              : "border-b border-[#F0F2F7] pb-3.5 text-[#191B1F] last:border-b-0"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="flex min-w-0 items-center gap-2">
          {isUserShockTurn && (
            <Zap className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
          )}
          {isUserClashTurn && (
            <Swords className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
          )}
          {showHostAvatar &&
            (isAnimatedHost ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/assets/kanshan/sway.webp"
                alt="刘看山"
                width={22}
                height={22}
                className="h-[22px] w-[22px] shrink-0 rounded-full bg-white object-contain p-0.5"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#0066FF] text-[11px] font-bold text-white"
              >
                山
              </span>
            ))}
          {seatStyle && (
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${seatStyle.dot}`}
            />
          )}
          <span className="truncate">{resolvedSpeakerName}</span>
        </span>
        {turn.downgradedToSpeculation ? (
          <span className="rounded-[4px] bg-[#F6F7F9] px-1.5 py-0.5 text-[11px] font-normal text-[#8590A6]">
            推演参考
          </span>
        ) : isStreamingThis ? (
          <span className="text-xs font-normal text-[#0066FF]">发言中…</span>
        ) : turn.speakerType === "host" ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#8590A6]">
            <Mic className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>主持串场</span>
          </span>
        ) : turn.speakerType === "seat" && turn.citedSourceIds.length > 0 ? (
          <span className="flex flex-wrap items-center gap-2 text-[11px] font-normal text-[#8590A6]">
            {turn.repairedFromDraft && (
              <span
                title="系统检测到草稿含未核实细节或缺少出处标签，已按原帖自动核校重写"
                className="text-[#0066FF]"
              >
                ✓ 已核校
              </span>
            )}
            <span className="inline-flex items-center gap-1 tabular-nums text-[#646A73]">
              <Paperclip className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>依据 {turn.citedSourceIds.length} 篇原帖</span>
            </span>
          </span>
        ) : null}
      </div>
      <p
        className={`whitespace-pre-wrap text-[14px] leading-[1.68] ${
          turn.speakerType === "user" ? "text-white" : "text-[#373A40]"
        }`}
      >
        {renderedParts}
        {isStreamingThis && (
          <span
            aria-hidden="true"
            className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#0066FF] align-middle motion-reduce:animate-none"
          />
        )}
      </p>

      {turn.downgradedToSpeculation && (
        <p className="mt-2 border-t border-[#F0F2F7] pt-1.5 text-[11px] leading-relaxed text-[#8590A6]">
          注：本段未匹配到直接知乎原帖数据，仅作经验推演参考。
        </p>
      )}

      {primarySource && !isStreamingThis && !turn.downgradedToSpeculation && (
        <button
          type="button"
          onClick={() => onOpenSource(primarySource)}
          className="mt-2 block w-full rounded-r-[4px] border-l-2 border-[#0066FF]/45 bg-[#F8FAFC] px-2.5 py-1.5 text-left transition-colors hover:border-[#0066FF] hover:bg-[#F2F7FF]"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="min-w-0 truncate font-medium text-[#373A40]">
              知乎原话 · @{primarySource.authorName}
              {primarySource.voteUpCount > 0 ? ` · ▲ ${primarySource.voteUpCount.toLocaleString()} 赞` : ""}
            </span>
            <span className="shrink-0 whitespace-nowrap font-medium text-[#0066FF]">核对原帖 ↗</span>
          </div>
          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-[#646A73]">
            “{primarySource.excerpt}”
          </p>
        </button>
      )}

      {turn.speakerType !== "user" && !isStreamingThis && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            {turn.speakerType === "seat" && (
              <button
                type="button"
                aria-pressed={isResonated}
                onClick={() => onToggleResonate(turn)}
                className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  isResonated
                    ? "bg-[#0066FF] text-white"
                    : "bg-[#0066FF]/[0.08] text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                }`}
              >
                <span aria-hidden="true" className={`text-[10px] ${isResonated ? "like-pop" : ""}`}>
                  ▲
                </span>
                <span>{isResonated ? t.resonatedBtn : t.resonateBtn}</span>
              </button>
            )}
          </div>
          <div
            className={`flex flex-wrap items-center gap-1 transition-opacity ${
              hasActiveTurnAction
                ? "opacity-100"
                : "sm:opacity-65 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
            }`}
          >
            {voiceSupported && (
              <button
                type="button"
                aria-pressed={isVoiceSpeaking}
                onClick={() => {
                  if (isVoiceSpeaking) {
                    onStopVoice();
                  } else {
                    onSpeakNow({
                      turnId: turn.turnId,
                      speakerType: turn.speakerType as "host" | "seat",
                      seatIndex: seatIdx >= 0 ? seatIdx : undefined,
                      text: turn.content,
                    });
                  }
                }}
                className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium ${
                  isVoiceSpeaking
                    ? "bg-[#0066FF] text-white"
                    : "text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
                }`}
              >
                {isVoiceSpeaking ? (
                  <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                )}
                <span>{isVoiceSpeaking ? t.stopReading : t.readAloud}</span>
              </button>
            )}
            {canChallenge && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onChallengeTurn(turn)}
                title={
                  isDebate
                    ? "让立场最对立的另一位知乎一线答主直接反驳这句话"
                    : "让立场最对立的另一位知乎过来人直接反驳这句话"
                }
                className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#0066FF] disabled:opacity-40"
              >
                <Swords className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>找人反驳</span>
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
});
