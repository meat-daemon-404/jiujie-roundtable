"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ArrowDown,
  ArrowRight,
  BellRing,
  FileCheck2,
  Hand,
  Mic,
  Paperclip,
  Play,
  Send,
  SkipForward,
  Square,
  Swords,
  ThumbsUp,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { CITATION_ID, CITATION_SPLIT, SEAT_PALETTE } from "@/lib/roundtable/constants";
import { deriveSpokenSeatIds } from "@/lib/roundtable/roundtable-view-model";
import type {
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  SourceReference,
} from "@/lib/roundtable/types";
import type { PlaybackSpeed, VoiceQueueItem } from "@/lib/roundtable/useRoundtableVoice";

interface MinutesVoiceControls {
  supported: boolean;
  distinctVoiceCount?: number;
  voiceMode: boolean;
  speakingTurnId: string | null;
  playbackRate: PlaybackSpeed;
  queuedCount: number;
  toggleVoiceMode: () => void;
  cyclePlaybackRate: () => void;
  stop: () => void;
  skipNext: () => void;
  speakNow: (item: VoiceQueueItem) => void;
  playAll: (items: VoiceQueueItem[]) => void;
}

interface MinutesPanelProps {
  turns: RoundtableTurn[];
  seats: RoundtableSeat[];
  seatIndexMap: Map<string, number>;
  sourceMap: Map<string, SourceReference>;
  resonatedMap: Record<string, ResonatedPoint>;
  resonatedCount: number;
  streamingTurnId: string | null;
  preparingSpeaker?: { seatId: string; speakerName: string } | null;
  isStreaming?: boolean;
  roundIndex: number;
  isBusy: boolean;
  targetSeatId: string;
  onClearTargetSeat: () => void;
  userFollowUp: string;
  onChangeFollowUp: (value: string) => void;
  followUpInputRef: RefObject<HTMLInputElement | null>;
  activePromptChips: string[];
  topicKind?: "personal_choice" | "public_debate";
  includeZhida: boolean;
  onChangeIncludeZhida: (checked: boolean) => void;
  voice: MinutesVoiceControls;
  onInterruptStream: () => void;
  onToggleResonate: (turn: RoundtableTurn) => void;
  onChallengeTurn: (turn: RoundtableTurn) => void;
  onOpenSource: (source: SourceReference) => void;
  onNextTurn: (
    customPrompt?: string,
    mode?: "normal" | "clash",
    overrideTargetSeatId?: string
  ) => void;
  onGenerateCard: () => void;
}

export function MinutesPanel({
  turns,
  seats,
  seatIndexMap,
  sourceMap,
  resonatedMap,
  resonatedCount,
  streamingTurnId,
  preparingSpeaker = null,
  isStreaming,
  roundIndex,
  isBusy,
  targetSeatId,
  onClearTargetSeat,
  userFollowUp,
  onChangeFollowUp,
  followUpInputRef,
  activePromptChips,
  topicKind = "personal_choice",
  includeZhida,
  onChangeIncludeZhida,
  voice,
  onInterruptStream,
  onToggleResonate,
  onChallengeTurn,
  onOpenSource,
  onNextTurn,
  onGenerateCard,
}: MinutesPanelProps) {
  const t = MESSAGES;
  const [speakerFilter, setSpeakerFilter] = useState<string>("all");
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const isDebate = topicKind === "public_debate";

  const handleLogScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    stickToBottomRef.current = nearBottom;
    setShowJumpLatest(!nearBottom && turns.length > 2);
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || (turns.length === 0 && !preparingSpeaker)) return;
    if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns, preparingSpeaker]);

  const lastHostTurnId = [...turns].reverse().find((item) => item.speakerType === "host")?.turnId;

  const playableTurns = turns.filter((item) => item.speakerType !== "user" && item.content.trim().length > 0);
  const spokenSeatIdSet = deriveSpokenSeatIds(turns, streamingTurnId);
  const unspokenCount = seats.filter((s) => !spokenSeatIdSet.has(s.seatId)).length;
  const hostTurnCount = turns.filter((item) => item.speakerType === "host").length;
  const seatTurnCounts = new Map<string, number>();
  for (const item of turns) {
    if (item.speakerType === "seat" && item.seatId) {
      seatTurnCounts.set(item.seatId, (seatTurnCounts.get(item.seatId) ?? 0) + 1);
    }
  }
  const filterableSeats = seats.filter((s) => (seatTurnCounts.get(s.seatId) ?? 0) > 0);
  const isValidFilter =
    speakerFilter === "all" ||
    (speakerFilter === "host" && hostTurnCount > 0) ||
    filterableSeats.some((s) => `seat:${s.seatId}` === speakerFilter);
  const isRoundStreaming = isStreaming ?? Boolean(streamingTurnId);
  const effectiveFilter =
    isRoundStreaming || turns.length < 5 || !isValidFilter ? "all" : speakerFilter;
  const visibleTurns =
    effectiveFilter === "all"
      ? turns
      : effectiveFilter === "host"
        ? turns.filter((item) => item.speakerType === "host")
        : turns.filter(
            (item) =>
              item.speakerType === "seat" && `seat:${item.seatId}` === effectiveFilter
          );
  const latestDoneTurn = !streamingTurnId ? turns.at(-1) : undefined;
  const activeVoiceTurn = voice.speakingTurnId
    ? turns.find((item) => item.turnId === voice.speakingTurnId)
    : undefined;

  const handlePlayAll = () => {
    const queue: VoiceQueueItem[] = playableTurns.map((item) => {
      const sIdx = item.seatId ? (seatIndexMap.get(item.seatId) ?? -1) : -1;
      return {
        turnId: item.turnId,
        speakerType: item.speakerType as "host" | "seat",
        seatIndex: sIdx >= 0 ? sIdx : undefined,
        text: item.content,
      };
    });
    voice.playAll(queue);
  };

  const renderTurnContent = (content: string) => {
    const parts = content.split(CITATION_SPLIT);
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
          className="mx-1 inline-flex items-center rounded-md border border-[#1763e8]/25 bg-[#eaf2ff] px-1.5 py-0.5 text-xs font-medium tabular-nums text-[#1354c7] transition-colors hover:border-[#1763e8]/45 hover:bg-blue-100"
        >
          {src.voteUpCount > 0
            ? `来源 · ${src.voteUpCount}赞`
            : src.origin === "direct_question"
              ? "来源 · 原问题答主"
              : "来源 · 知乎原帖"}
        </button>
      );
    });
  };

  return (
    <div className="salon-desk-card relative flex flex-col overflow-hidden rounded-2xl border border-[#dfd2be] bg-[#fffdf9] min-[1140px]:col-span-5 min-[1140px]:min-h-[540px] min-[1140px]:max-h-[calc(100vh-148px)]">
      {/* Screen-reader-only announcement once a turn completes (avoids per-token live-region spam) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestDoneTurn ? `${latestDoneTurn.speakerName} 发言完毕。` : ""}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebe1d0] bg-[#faf7f2]/95 px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#1c1917]">{t.minutesTitle}</h2>
          {resonatedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700">
              <ThumbsUp className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>{resonatedCount}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {voice.supported && playableTurns.length > 0 && !voice.speakingTurnId && (
            <button
              type="button"
              onClick={handlePlayAll}
              title="一键像听播客一样连播本场圆桌全部发言"
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-full border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1 text-[11px] font-medium text-[#292524] hover:border-[#c89d66] hover:bg-white hover:text-[#1763e8]"
            >
              <Play className="h-3 w-3 shrink-0 text-[#1763e8]" strokeWidth={2} aria-hidden="true" />
              <span>连播本场</span>
            </button>
          )}
          {voice.supported && (
            <button
              type="button"
              aria-pressed={voice.voiceMode}
              onClick={voice.toggleVoiceMode}
              title="开启后将用差异化语调自动朗读圆桌发言"
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                voice.voiceMode
                  ? "bg-[#1763e8] text-white shadow-2xs"
                  : "border border-[#dfd2be] bg-[#fffdf9] text-[#3d3833] hover:border-[#c89d66] hover:bg-white hover:text-[#1763e8]"
              }`}
            >
              {voice.voiceMode ? (
                <Volume2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              ) : (
                <VolumeX className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{voice.voiceMode ? t.voiceModeOn : t.voiceModeOff}</span>
            </button>
          )}
          {isRoundStreaming && (
            <button
              type="button"
              onClick={onInterruptStream}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Hand className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{t.interruptBtn}</span>
            </button>
          )}
          <span className="font-mono text-[11px] font-medium tabular-nums text-[#6f6860]">
            {t.roundLabel(Math.max(1, roundIndex))}
          </span>
        </div>
      </div>

      {/* Live Podcast Theater Bar when audio is playing */}
      {voice.supported && activeVoiceTurn && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/80 bg-gradient-to-r from-[#1763e8] to-[#1354c7] px-4 py-2 text-xs text-white">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
              <span className="voice-bar voice-bar-active h-full w-[2.5px] rounded-full bg-amber-300" />
              <span
                className="voice-bar voice-bar-active h-full w-[2.5px] rounded-full bg-amber-300"
                style={{ animationDelay: "160ms" }}
              />
              <span
                className="voice-bar voice-bar-active h-full w-[2.5px] rounded-full bg-amber-300"
                style={{ animationDelay: "320ms" }}
              />
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold">
              <Mic className="h-3.5 w-3.5 shrink-0 text-amber-200" strokeWidth={2} aria-hidden="true" />
              <span className="truncate">正在播报：{activeVoiceTurn.speakerName}</span>
            </span>
            {(voice.distinctVoiceCount ?? 0) >= 2 && (
              <span className="hidden shrink-0 rounded-full bg-white/15 px-1.5 py-0.5 text-[11px] sm:inline">
                多声线
              </span>
            )}
            {voice.queuedCount > 0 && (
              <span className="shrink-0 rounded-full bg-white/15 px-1.5 py-0.5 text-[11px] tabular-nums">
                待播 {voice.queuedCount}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={voice.cyclePlaybackRate}
              className="tactile-btn min-h-8 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold tabular-nums hover:bg-white/25"
            >
              {voice.playbackRate}×
            </button>
            {voice.queuedCount > 0 && (
              <button
                type="button"
                onClick={voice.skipNext}
                className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/25"
              >
                <SkipForward className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>下一位</span>
              </button>
            )}
            <button
              type="button"
              onClick={voice.stop}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md bg-white/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/30"
            >
              <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.8} aria-hidden="true" />
              <span>停止</span>
            </button>
          </div>
        </div>
      )}

      {turns.length >= 5 && (
        <div
          role="group"
          aria-label="按发言人筛选发言记录"
          className="minutes-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[#ebe1d0] bg-[#faf7f2] px-4 py-2 sm:px-5"
        >
          <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#6c655d]">
            筛选
          </span>
          <button
            type="button"
            disabled={isRoundStreaming}
            aria-pressed={effectiveFilter === "all"}
            onClick={() => setSpeakerFilter("all")}
            className={`tactile-btn min-h-8 shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums disabled:opacity-60 ${
              effectiveFilter === "all"
                ? "bg-[#1c1917] text-[#fbf7ef] shadow-2xs"
                : "border border-[#dfd2be] bg-[#fffdf9] text-[#3d3833] hover:border-[#c89d66] hover:text-[#1c1917]"
            }`}
          >
            全部 ({turns.length})
          </button>
          {hostTurnCount > 0 && (
            <button
              type="button"
              disabled={isRoundStreaming}
              aria-pressed={effectiveFilter === "host"}
              onClick={() => setSpeakerFilter("host")}
              className={`tactile-btn min-h-8 shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums disabled:opacity-60 ${
                effectiveFilter === "host"
                  ? "bg-[#1763e8] text-white shadow-2xs"
                  : "border border-[#1763e8]/25 bg-[#fffdf9] text-[#1354c7] hover:bg-[#eaf2ff]"
              }`}
            >
              刘看山 ({hostTurnCount})
            </button>
          )}
          {filterableSeats.map((seat) => {
            const key = `seat:${seat.seatId}`;
            const count = seatTurnCounts.get(seat.seatId) ?? 0;
            const sIdx = seatIndexMap.get(seat.seatId) ?? 0;
            const active = effectiveFilter === key;
            const shortName =
              seat.label.length > 7 ? `${seat.label.slice(0, 6)}…` : seat.label;
            return (
              <button
                key={seat.seatId}
                type="button"
                title={seat.label}
                disabled={isRoundStreaming}
                aria-pressed={active}
                onClick={() => setSpeakerFilter(key)}
                className={`tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums disabled:opacity-60 ${
                  active
                    ? "bg-[#1c1917] text-[#fbf7ef] shadow-2xs"
                    : "border border-[#dfd2be] bg-[#fffdf9] text-[#3d3833] hover:border-[#c89d66] hover:bg-white"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    active
                      ? "bg-[#c89d66]"
                      : SEAT_PALETTE[sIdx % SEAT_PALETTE.length].dot
                  }`}
                />
                <span>{shortName}</span>
                <span className={active ? "text-[#d6c7b0]" : "text-[#6f6860]"}>
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={handleLogScroll}
        role="log"
        aria-busy={isRoundStreaming}
        aria-label="圆桌会议实时发言记录"
        className="minutes-scroll transcript-scroll-mask flex-1 space-y-3.5 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {turns.length === 0 &&
          (isBusy ? (
            <div className="space-y-3 py-2" aria-label="正在请刘看山开场">
              <div className="rounded-2xl border border-[#ebe1d0] bg-[#faf7f2] p-3.5">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="skeleton-shimmer h-[22px] w-[22px] shrink-0 rounded-full" />
                  <span className="skeleton-shimmer h-3.5 w-20 rounded-md" />
                  <span className="ml-auto text-[11px] font-medium text-blue-600">
                    正在请刘看山开场…
                  </span>
                </div>
                <div className="space-y-2">
                  <div className="skeleton-shimmer h-3 w-11/12 rounded-md" />
                  <div className="skeleton-shimmer h-3 w-4/5 rounded-md" />
                  <div className="skeleton-shimmer h-3 w-3/5 rounded-md" />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5 py-8 text-center">
              <p className="text-xs text-[#6c655d]">开场发言被中断或暂时未到达，你可以随时重新开聊</p>
              <button
                type="button"
                onClick={() => onNextTurn("", "normal", "")}
                className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#1c1917] px-4 py-2 text-xs font-semibold text-[#fbf7ef] hover:bg-[#1763e8] hover:text-white"
              >
                <BellRing className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>重新请刘看山开场</span>
              </button>
            </div>
          ))}

        {visibleTurns.map((turn) => {
          const isStreamingThis = streamingTurnId === turn.turnId;
          const sIdx = turn.seatId ? (seatIndexMap.get(turn.seatId) ?? -1) : -1;
          const isResonated = Boolean(resonatedMap[turn.turnId]);
          const isAnimatedHost =
            turn.speakerType === "host" &&
            (isStreamingThis || voice.speakingTurnId === turn.turnId || turn.turnId === lastHostTurnId);
          const seatStyle = sIdx >= 0 ? SEAT_PALETTE[sIdx % SEAT_PALETTE.length] : null;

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

          const hasActiveTurnAction = isResonated || voice.speakingTurnId === turn.turnId;

          return (
            <article
              key={turn.turnId}
              className={`group stage-fade-in transition-colors ${
                turn.speakerType === "user"
                  ? "ml-6 rounded-2xl border border-[#c89d66]/30 bg-[#1c1917] p-3.5 text-[#fbf7ef] shadow-xs"
                  : turn.downgradedToSpeculation
                    ? "rounded-2xl border border-dashed border-amber-300/80 bg-amber-50/55 p-3.5 text-[#3d3833]"
                    : turn.speakerType === "host"
                      ? "rounded-xl border border-[#ebe1d0]/80 bg-[#faf7f2]/90 px-3.5 py-2.5 text-[#1c1917]"
                      : isResonated
                        ? "rounded-2xl border border-emerald-200/85 bg-emerald-50/40 p-3.5 text-[#1c1917]"
                        : "border-b border-[#ebe1d0]/85 pb-3.5 text-[#1c1917] last:border-b-0"
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="flex min-w-0 items-center gap-2">
                  {isUserShockTurn && (
                    <Zap className="h-3.5 w-3.5 shrink-0 text-amber-300" strokeWidth={2} aria-hidden="true" />
                  )}
                  {isUserClashTurn && (
                    <Swords className="h-3.5 w-3.5 shrink-0 text-amber-300" strokeWidth={2} aria-hidden="true" />
                  )}
                  {turn.speakerType === "host" &&
                    (isAnimatedHost ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src="/assets/kanshan/sway.gif"
                        alt="刘看山"
                        width={22}
                        height={22}
                        className="h-[22px] w-[22px] shrink-0 rounded-full bg-white object-contain p-0.5 shadow-2xs"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#1763e8] text-[11px] font-bold text-white"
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
                  <span className="truncate">{turn.speakerName}</span>
                </span>
                {turn.downgradedToSpeculation ? (
                  <span className="text-[11px] font-medium text-amber-800">
                    无直接出处 · 已降级
                  </span>
                ) : isStreamingThis ? (
                  <span className="text-xs font-normal text-[#1763e8]">发言中…</span>
                ) : turn.speakerType === "host" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1763e8]">
                    <Mic className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>主持串场</span>
                  </span>
                ) : turn.speakerType === "seat" && turn.citedSourceIds.length > 0 ? (
                  <span className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#6c655d]">
                    {turn.repairedFromDraft && (
                      <span
                        title="系统检测到草稿含未核实细节或缺少出处标签，已按原帖自动核校重写"
                        className="text-[#1763e8]"
                      >
                        ✓ 已核校
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 tabular-nums text-emerald-700">
                      <Paperclip className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>依据 {turn.citedSourceIds.length} 篇原帖</span>
                    </span>
                  </span>
                ) : null}
              </div>
              <p
                className={`whitespace-pre-wrap text-[14px] leading-[1.68] ${
                  turn.speakerType === "user" ? "text-[#fbf7ef]" : "text-[#292524]"
                }`}
              >
                {renderTurnContent(displayTurnContent)}
                {isStreamingThis && (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#1763e8] align-middle motion-reduce:animate-none"
                  />
                )}
              </p>

              {turn.speakerType !== "user" && !isStreamingThis && (
                <div
                  className={`mt-2 flex flex-wrap items-center justify-end gap-1.5 transition-opacity ${
                    hasActiveTurnAction
                      ? "opacity-100"
                      : "sm:opacity-55 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                  }`}
                >
                  {voice.supported && (
                    <button
                      type="button"
                      aria-pressed={voice.speakingTurnId === turn.turnId}
                      onClick={() => {
                        if (voice.speakingTurnId === turn.turnId) {
                          voice.stop();
                        } else {
                          voice.speakNow({
                            turnId: turn.turnId,
                            speakerType: turn.speakerType as "host" | "seat",
                            seatIndex: sIdx >= 0 ? sIdx : undefined,
                            text: turn.content,
                          });
                        }
                      }}
                      className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                        voice.speakingTurnId === turn.turnId
                          ? "bg-[#1763e8] text-white"
                          : "text-[#6f6860] hover:bg-[#f4ece0]/80 hover:text-[#1c1917]"
                      }`}
                    >
                      {voice.speakingTurnId === turn.turnId ? (
                        <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      <span>
                        {voice.speakingTurnId === turn.turnId ? t.stopReading : t.readAloud}
                      </span>
                    </button>
                  )}
                  {turn.speakerType === "seat" && seats.length >= 2 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onChallengeTurn(turn)}
                      title={
                        isDebate
                          ? "让立场最对立的另一位知乎一线答主直接反驳这句话"
                          : "让立场最对立的另一位知乎过来人直接反驳这句话"
                      }
                      className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[#8b5e2b] hover:bg-[#f4ece0]/80 hover:text-[#1c1917] disabled:opacity-40"
                    >
                      <Swords className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>找人反驳</span>
                    </button>
                  )}
                  {turn.speakerType === "seat" && (
                    <button
                      type="button"
                      aria-pressed={isResonated}
                      onClick={() => onToggleResonate(turn)}
                      className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                        isResonated
                          ? "bg-emerald-600 text-white"
                          : "text-[#6f6860] hover:bg-emerald-50 hover:text-emerald-700"
                      }`}
                    >
                      <ThumbsUp
                        className={`h-3 w-3 shrink-0 ${isResonated ? "like-pop" : ""}`}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>{isResonated ? t.resonatedBtn : t.resonateBtn}</span>
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {preparingSpeaker && !streamingTurnId && (
          <div
            role="status"
            aria-live="polite"
            className="stage-fade-in flex items-center gap-2 rounded-xl border border-[#ebe1d0] bg-[#faf7f2]/85 px-3 py-2 text-xs text-[#575049]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#1763e8] motion-reduce:animate-none"
            />
            <span className="truncate">
              「<strong className="font-semibold text-[#1c1917]">{preparingSpeaker.speakerName}</strong>
              」正在核校知乎原帖准备回应…
            </span>
          </div>
        )}
      </div>
      {showJumpLatest && (
        <button
          type="button"
          onClick={() => {
            const el = scrollContainerRef.current;
            if (!el) return;
            stickToBottomRef.current = true;
            setShowJumpLatest(false);
            el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
          }}
          className="stage-fade-in tactile-btn absolute right-4 bottom-3 z-10 inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-xs font-semibold text-blue-700 shadow-md backdrop-blur-xs hover:bg-blue-50"
        >
          <ArrowDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>回到最新发言</span>
        </button>
      )}
      </div>

      <div className="border-t border-[#ebe1d0] bg-[#faf7f2] p-3 sm:px-4 sm:py-3">
        {targetSeatId && (
          <div className="mb-2 flex items-center justify-between rounded-xl border border-[#1763e8]/20 bg-[#eaf2ff] px-3 py-1.5 text-xs text-[#1354c7]">
            <span>
              {t.targetingPrefix}
              <strong>{seats.find((s) => s.seatId === targetSeatId)?.label}</strong>
            </span>
            <button
              type="button"
              onClick={onClearTargetSeat}
              className="font-medium text-[#1763e8] hover:underline"
            >
              {t.cancelTarget}
            </button>
          </div>
        )}

        <div className="minutes-scroll mb-1.5 flex gap-1.5 overflow-x-auto pb-1">
          {activePromptChips.map((q) => {
            const shortLabel = q.length > 18 ? `${q.slice(0, 17)}…` : q;
            return (
              <button
                key={q}
                type="button"
                title={q}
                disabled={isBusy}
                onClick={() => onNextTurn(q)}
                className="tactile-btn min-h-8 shrink-0 rounded-full border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1 text-left text-xs text-[#3d3833] hover:border-[#c89d66] hover:bg-white hover:text-[#1763e8] disabled:opacity-40"
              >
                {shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2">
          <input
            ref={followUpInputRef}
            type="text"
            aria-label="向圆桌插话或点名追问"
            value={userFollowUp}
            onChange={(e) => onChangeFollowUp(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && userFollowUp.trim() && !isBusy) {
                e.preventDefault();
                onNextTurn();
              }
            }}
            placeholder={
              targetSeatId
                ? `向「${seats.find((s) => s.seatId === targetSeatId)?.label}」追问…`
                : isDebate
                  ? "向圆桌追问观点或事实依据…"
                  : t.speakPlaceholder
            }
            className="min-w-0 flex-1 rounded-xl border border-[#dfd2be] bg-white px-3.5 py-2 text-sm text-[#1c1917] placeholder:text-[#756d64] focus:border-[#1763e8]"
          />
          <button
            type="button"
            disabled={isBusy || !userFollowUp.trim()}
            onClick={() => onNextTurn()}
            className="tactile-btn inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#1c1917] px-3.5 py-2 text-xs font-semibold text-[#fbf7ef] hover:bg-[#1763e8] hover:text-white disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>{t.speakBtn}</span>
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#ebe1d0] pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (targetSeatId) onClearTargetSeat();
                onNextTurn("", "normal", "");
              }}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1 text-[11px] font-medium text-[#292524] hover:border-[#c89d66] hover:bg-white disabled:opacity-40 sm:text-xs"
            >
              {unspokenCount > 0 && turns.length > 0 ? (
                <>
                  <Mic className="h-3.5 w-3.5 shrink-0 text-[#8b5e2b]" strokeWidth={1.9} aria-hidden="true" />
                  <span className="tabular-nums">请另 {unspokenCount} 位接力</span>
                </>
              ) : (
                <span>{t.nextRoundBtn}</span>
              )}
            </button>
            <button
              type="button"
              disabled={isBusy || seats.length < 2}
              onClick={() => onNextTurn("", "clash")}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1 text-[11px] font-medium text-[#292524] hover:border-rose-300 hover:bg-white disabled:opacity-40 sm:text-xs"
            >
              <Swords className="h-3.5 w-3.5 shrink-0 text-rose-600" strokeWidth={1.85} aria-hidden="true" />
              <span>{t.clashBtn}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              title={
                isDebate
                  ? "勾选后将在观点复盘卡中附带「知乎直答 · 理性补充视角」"
                  : "勾选后将在决策卡中附带「知乎直答 · 理性补充视角」"
              }
              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-1 py-1 text-[11px] text-[#6c655d] transition-colors hover:bg-[#f4ece0]/80 hover:text-[#1c1917]"
            >
              <input
                type="checkbox"
                checked={includeZhida}
                onChange={(e) => onChangeIncludeZhida(e.target.checked)}
                className="rounded border-[#dfd2be] text-[#1763e8]"
              />
              {t.includeZhida}
            </label>
            <button
              type="button"
              disabled={isBusy}
              onClick={onGenerateCard}
              className="tactile-btn inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1763e8] px-3 py-1.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_-8px_rgba(23,99,232,0.58)] hover:bg-[#1354c7] disabled:opacity-50"
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{isDebate ? "生成观点复盘卡" : t.generateCardBtn}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
