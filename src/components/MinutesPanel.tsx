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
  X,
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
import { SeatAvatar } from "./SeatAvatar";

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
  const [showFirstGuide, setShowFirstGuide] = useState(true);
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
    if (!el || turns.length === 0) return;
    if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns]);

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
          className="mx-1 inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-800 transition hover:bg-blue-100"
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
    <div className="salon-desk-card flex flex-col overflow-hidden rounded-[28px] border border-[#dfd0b8]/90 bg-white/95 min-[960px]:col-span-5 min-[960px]:max-h-[calc(100vh-140px)]">
      {/* Screen-reader-only announcement once a turn completes (avoids per-token live-region spam) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestDoneTurn ? `${latestDoneTurn.speakerName} 发言完毕。` : ""}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebe1d0] bg-gradient-to-r from-[#fbf7ef] via-[#fffdf9] to-[#f8f1e4] px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-stone-900">{t.minutesTitle}</h2>
            {resonatedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700">
                <ThumbsUp className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>{resonatedCount}</span>
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-stone-500">
            {isDebate
              ? "每句经历带 [来源] 可核验知乎原帖 · 支持语音朗读听会"
              : t.minutesSub}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {voice.supported && playableTurns.length > 0 && !voice.speakingTurnId && (
            <button
              type="button"
              onClick={handlePlayAll}
              title="一键像听播客一样连播本场圆桌全部发言"
              className="tactile-btn inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              <Play className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>连播本场</span>
            </button>
          )}
          {voice.supported && (
            <button
              type="button"
              aria-pressed={voice.voiceMode}
              onClick={voice.toggleVoiceMode}
              title="开启后将用差异化语调自动朗读圆桌发言"
              className={`tactile-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                voice.voiceMode
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "border border-stone-200 bg-white text-stone-600 hover:border-blue-300 hover:text-blue-700"
              }`}
            >
              {voice.voiceMode ? (
                <Volume2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              ) : (
                <VolumeX className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              )}
              <span>
                {(voice.voiceMode ? t.voiceModeOn : t.voiceModeOff).replace(/^(?:🔊|🔇)\s*/u, "")}
              </span>
            </button>
          )}
          {isRoundStreaming && (
            <button
              type="button"
              onClick={onInterruptStream}
              className="tactile-btn inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Hand className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{t.interruptBtn.replace(/^✋\s*/u, "")}</span>
            </button>
          )}
          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium tabular-nums text-stone-500 shadow-2xs">
            {t.roundLabel(Math.max(1, roundIndex))}
          </span>
        </div>
      </div>

      {/* Live Podcast Theater Bar when audio is playing */}
      {voice.supported && activeVoiceTurn && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/80 bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-2 text-xs text-white">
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
              <span className="shrink-0 rounded-full bg-white/15 px-1.5 py-0.5 text-[11px]">
                待播 {voice.queuedCount}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={voice.cyclePlaybackRate}
              className="tactile-btn min-h-7 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/25"
            >
              {voice.playbackRate}×
            </button>
            {voice.queuedCount > 0 && (
              <button
                type="button"
                onClick={voice.skipNext}
                className="tactile-btn inline-flex min-h-7 items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/25"
              >
                <SkipForward className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>下一位</span>
              </button>
            )}
            <button
              type="button"
              onClick={voice.stop}
              className="tactile-btn inline-flex min-h-7 items-center gap-1 rounded-md bg-white/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/30"
            >
              <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.8} aria-hidden="true" />
              <span>停止</span>
            </button>
          </div>
        </div>
      )}

      {showFirstGuide && turns.length <= 3 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-blue-100/80 bg-blue-50/50 px-4 py-1.5 text-[11px] text-blue-900">
          <span>
            点 [来源] 核对原帖 · 点共鸣触发防偏听 · 砸入变数沙盘或直接
            {isDebate ? "生成观点复盘卡" : "生成决策卡"}
          </span>
          <button
            type="button"
            onClick={() => setShowFirstGuide(false)}
            aria-label="关闭引导提示"
            className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-blue-600 hover:bg-blue-100"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

      {turns.length >= 5 && (
        <div
          role="group"
          aria-label="按发言人筛选发言记录"
          className="minutes-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-stone-100 bg-stone-50/80 px-4 py-2 sm:px-5"
        >
          <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-stone-500">
            筛选
          </span>
          <button
            type="button"
            disabled={isRoundStreaming}
            aria-pressed={effectiveFilter === "all"}
            onClick={() => setSpeakerFilter("all")}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums transition disabled:opacity-60 ${
              effectiveFilter === "all"
                ? "bg-stone-900 text-white shadow-2xs"
                : "border border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900"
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
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums transition disabled:opacity-60 ${
                effectiveFilter === "host"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "border border-blue-200/80 bg-white text-blue-800 hover:bg-blue-50"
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
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums transition disabled:opacity-60 ${
                  active
                    ? "bg-stone-900 text-white shadow-2xs"
                    : "border border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    active
                      ? "bg-amber-300"
                      : SEAT_PALETTE[sIdx % SEAT_PALETTE.length].dot
                  }`}
                />
                <span>{shortName}</span>
                <span className={active ? "text-stone-300" : "text-stone-500"}>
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
        className="minutes-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {turns.length === 0 &&
          (isBusy ? (
            <div className="space-y-3 py-2" aria-label="正在请刘看山开场">
              <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-50/65 to-[#f8fbff] p-3.5">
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
              <p className="text-xs text-stone-500">开场发言被中断或暂时未到达，你可以随时重新开聊</p>
              <button
                type="button"
                onClick={() => onNextTurn("", "normal", "")}
                className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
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

          return (
            <article
              key={turn.turnId}
              className={`stage-fade-in rounded-2xl p-3.5 text-sm leading-relaxed transition-colors ${
                turn.speakerType === "user"
                  ? "ml-6 bg-gradient-to-br from-[#231e19] to-[#1c1917] text-amber-50/95 shadow-xs"
                  : turn.downgradedToSpeculation
                    ? "border border-dashed border-amber-300 bg-amber-50/75 text-stone-700"
                    : turn.speakerType === "host"
                      ? "border border-blue-200/85 bg-gradient-to-r from-blue-50/75 to-[#f8fbff] text-stone-800 shadow-[0_2px_10px_-8px_rgba(23,99,232,0.22)]"
                      : `border border-[#e7dccb]/95 bg-[#fcfaf5] text-stone-800 shadow-[0_2px_10px_-8px_rgba(72,46,18,0.26)] ${
                          isResonated ? "ring-1 ring-emerald-300/85" : ""
                        }`
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="flex min-w-0 items-center gap-2">
                  {sIdx >= 0 && <SeatAvatar index={sIdx} size={22} />}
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
                        className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white"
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
                  <span className="rounded bg-amber-200/80 px-2 py-0.5 text-[11px] text-amber-900">
                    无直接出处 · 已降级
                  </span>
                ) : isStreamingThis ? (
                  <span className="text-xs font-normal text-blue-600">发言中…</span>
                ) : turn.speakerType === "host" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-100/80 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                    <Mic className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>主持串场</span>
                  </span>
                ) : turn.speakerType === "seat" && turn.citedSourceIds.length > 0 ? (
                  <span className="flex flex-wrap items-center gap-1">
                    {turn.repairedFromDraft && (
                      <span
                        title="系统检测到草稿含未核实细节或缺少出处标签，已按原帖自动核校重写"
                        className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700"
                      >
                        ✓ 已按原帖核校
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                      <Paperclip className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>依据 {turn.citedSourceIds.length} 篇原帖</span>
                    </span>
                  </span>
                ) : null}
              </div>
              <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">
                {renderTurnContent(turn.content)}
                {isStreamingThis && (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-blue-600 align-middle motion-reduce:animate-none"
                  />
                )}
              </p>

              {turn.speakerType !== "user" && !isStreamingThis && (
                <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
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
                      className={`tactile-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        voice.speakingTurnId === turn.turnId
                          ? "bg-blue-600 text-white"
                          : "border border-stone-200 bg-white text-stone-500 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {voice.speakingTurnId === turn.turnId ? (
                        <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      <span>
                        {(voice.speakingTurnId === turn.turnId ? t.stopReading : t.readAloud).replace(
                          /^(?:🔊|⏹)\s*/u,
                          ""
                        )}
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
                      className="tactile-btn inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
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
                      className={`tactile-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        isResonated
                          ? "bg-emerald-600 text-white"
                          : "border border-stone-200 bg-white text-stone-500 hover:border-emerald-300 hover:text-emerald-700"
                      }`}
                    >
                      <ThumbsUp
                        className={`h-3 w-3 shrink-0 ${isResonated ? "like-pop" : ""}`}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>
                        {(isResonated ? t.resonatedBtn : t.resonateBtn).replace(/^👍\s*/u, "")}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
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

      <div className="border-t border-stone-200/80 bg-[#fbf8f2] p-4">
        {targetSeatId && (
          <div className="mb-2 flex items-center justify-between rounded-xl bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
            <span>
              {t.targetingPrefix}
              <strong>{seats.find((s) => s.seatId === targetSeatId)?.label}</strong>
            </span>
            <button
              type="button"
              onClick={onClearTargetSeat}
              className="text-blue-600 hover:underline"
            >
              {t.cancelTarget}
            </button>
          </div>
        )}

        <div className="minutes-scroll mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {activePromptChips.map((q) => {
            const shortLabel = q.length > 18 ? `${q.slice(0, 17)}…` : q;
            return (
              <button
                key={q}
                type="button"
                title={q}
                disabled={isBusy}
                onClick={() => onNextTurn(q)}
                className="shrink-0 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-left text-xs text-stone-600 transition hover:border-blue-300 hover:text-blue-800 disabled:opacity-40"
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
            className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm focus:border-blue-400"
          />
          <button
            type="button"
            disabled={isBusy || !userFollowUp.trim()}
            onClick={() => onNextTurn()}
            className="tactile-btn inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>{t.speakBtn}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (targetSeatId) onClearTargetSeat();
                onNextTurn("", "normal", "");
              }}
              className={`tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                unspokenCount > 0 && turns.length > 0
                  ? "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100"
                  : "border-stone-200 bg-white font-medium text-stone-700 hover:bg-stone-50"
              }`}
            >
              {unspokenCount > 0 && turns.length > 0 ? (
                <>
                  <Mic className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>请另 {unspokenCount} 位接力</span>
                </>
              ) : (
                <span>{t.nextRoundBtn}</span>
              )}
            </button>
            <button
              type="button"
              disabled={isBusy || seats.length < 2}
              onClick={() => onNextTurn("", "clash")}
              className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/75 px-2.5 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-40"
            >
              <Swords className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>{t.clashBtn.replace(/^⚡\s*/u, "")}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              title={
                isDebate
                  ? "勾选后将在观点复盘卡中附带「知乎直答 · 理性补充视角」"
                  : "勾选后将在决策卡中附带「知乎直答 · 理性补充视角」"
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] text-stone-500 transition hover:bg-stone-100 hover:text-stone-700"
            >
              <input
                type="checkbox"
                checked={includeZhida}
                onChange={(e) => onChangeIncludeZhida(e.target.checked)}
                className="rounded border-stone-300 text-blue-600"
              />
              {t.includeZhida}
            </label>
            <button
              type="button"
              disabled={isBusy}
              onClick={onGenerateCard}
              className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{(isDebate ? "生成观点复盘卡" : t.generateCardBtn).replace(/\s*→$/, "")}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
