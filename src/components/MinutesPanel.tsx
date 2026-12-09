"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ArrowDown,
  ArrowRight,
  BellRing,
  FileCheck2,
  Hand,
  Headphones,
  MessageCircleQuestion,
  Mic,
  Paperclip,
  Send,
  SkipForward,
  SlidersHorizontal,
  Square,
  Swords,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { CITATION_ID, CITATION_SPLIT, SEAT_PALETTE } from "@/lib/roundtable/constants";
import type {
  ReverseQuestionCardData,
  ReverseQuestionOption,
} from "@/lib/roundtable/reverse-question";
import { deriveSpokenSeatIds } from "@/lib/roundtable/roundtable-view-model";
import type {
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  SourceReference,
} from "@/lib/roundtable/types";
import {
  VOICE_TONE_PRESETS,
  type PlaybackSpeed,
  type VoiceOption,
  type VoiceQueueItem,
  type VoiceTonePreset,
} from "@/lib/roundtable/useRoundtableVoice";

interface MinutesVoiceControls {
  supported: boolean;
  distinctVoiceCount?: number;
  availableVoices?: VoiceOption[];
  selectedVoiceName?: string;
  tonePreset?: VoiceTonePreset;
  voiceMode: boolean;
  speakingTurnId: string | null;
  playbackRate: PlaybackSpeed;
  queuedCount: number;
  toggleVoiceMode: () => void;
  cyclePlaybackRate: () => void;
  setPlaybackRate?: (rate: PlaybackSpeed) => void;
  setSelectedVoiceName?: (voiceName: string) => void;
  setTonePreset?: (preset: VoiceTonePreset) => void;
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
  spokenSeatIds?: ReadonlySet<string>;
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
  reverseQuestion?: ReverseQuestionCardData | null;
  onAnswerReverseQuestion?: (option: ReverseQuestionOption, seatId: string) => void;
}

interface TurnCardItemProps {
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

const MemoizedTurnCard = memo(function TurnCardItem({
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

  return (
    <article
      className={`group stage-fade-in transition-colors ${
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
                src="/assets/kanshan/sway.gif"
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

const MinutesComposer = memo(function MinutesComposer({
  externalValue,
  onSyncExternal,
  followUpInputRef,
  targetSeatLabel,
  isDebate,
  isBusy,
  onSubmitDraft,
}: {
  externalValue: string;
  onSyncExternal: (val: string) => void;
  followUpInputRef: RefObject<HTMLInputElement | null>;
  targetSeatLabel?: string;
  isDebate: boolean;
  isBusy: boolean;
  onSubmitDraft: (draft: string) => void;
}) {
  const t = MESSAGES;
  const [draft, setDraft] = useState(externalValue);
  const prevExternalRef = useRef(externalValue);

  // Sync only when controller restores a failed/blocked draft or resets externally
  useEffect(() => {
    if (externalValue !== prevExternalRef.current) {
      prevExternalRef.current = externalValue;
      setDraft(externalValue);
    }
  }, [externalValue]);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || isBusy) return;
    if (prevExternalRef.current !== "") {
      prevExternalRef.current = "";
      onSyncExternal("");
    }
    setDraft("");
    onSubmitDraft(trimmed);
  };

  return (
    <div className="flex items-center gap-1.5 rounded-md border border-[#E6E8EE] bg-white p-1 pl-3 transition-[border-color,box-shadow] focus-within:border-[#0066FF] focus-within:ring-2 focus-within:ring-[#0066FF]/10">
      <input
        ref={followUpInputRef}
        type="text"
        aria-label="向圆桌插话或点名追问"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && draft.trim() && !isBusy) {
            e.preventDefault();
            handleSubmit();
          }
        }}
        placeholder={
          targetSeatLabel
            ? `向「${targetSeatLabel}」追问…`
            : isDebate
              ? "向圆桌追问观点或事实依据…"
              : t.speakPlaceholder
        }
        className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[#191B1F] placeholder:text-[#8590A6] focus:outline-none"
      />
      <button
        type="button"
        disabled={isBusy || !draft.trim()}
        onClick={handleSubmit}
        className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[4px] bg-[#191B1F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0066FF] disabled:opacity-35"
      >
        <Send className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
        <span>{t.speakBtn}</span>
      </button>
    </div>
  );
});

export function MinutesPanel({
  turns,
  seats,
  seatIndexMap,
  sourceMap,
  spokenSeatIds,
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
  reverseQuestion = null,
  onAnswerReverseQuestion,
}: MinutesPanelProps) {
  const t = MESSAGES;
  const [speakerFilter, setSpeakerFilter] = useState<string>("all");
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [dismissedReverseQ, setDismissedReverseQ] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const isDebate = topicKind === "public_debate";

  const handleLogScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    stickToBottomRef.current = nearBottom;
    const shouldShow = !nearBottom && turns.length > 2;
    setShowJumpLatest((prev) => (prev === shouldShow ? prev : shouldShow));
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || (turns.length === 0 && !preparingSpeaker) || !stickToBottomRef.current) return;
    if (typeof requestAnimationFrame === "function") {
      const id = requestAnimationFrame(() => {
        if (stickToBottomRef.current && scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
      });
      return () => cancelAnimationFrame(id);
    }
    el.scrollTop = el.scrollHeight;
  }, [turns, preparingSpeaker]);

  const seatById = useMemo(() => new Map(seats.map((s) => [s.seatId, s])), [seats]);

  const { lastHostTurnId, playableTurns, hostTurnCount, seatTurnCounts } = useMemo(() => {
    let lastHost: string | undefined;
    let hostCount = 0;
    const playable: RoundtableTurn[] = [];
    const counts = new Map<string, number>();
    for (const item of turns) {
      if (item.speakerType === "host") {
        hostCount += 1;
        lastHost = item.turnId;
      } else if (item.speakerType === "seat" && item.seatId) {
        counts.set(item.seatId, (counts.get(item.seatId) ?? 0) + 1);
      }
      if (item.speakerType !== "user" && item.content.trim().length > 0) {
        playable.push(item);
      }
    }
    return {
      lastHostTurnId: lastHost,
      playableTurns: playable,
      hostTurnCount: hostCount,
      seatTurnCounts: counts,
    };
  }, [turns]);

  const spokenSeatIdSet = useMemo(
    () => spokenSeatIds ?? deriveSpokenSeatIds(turns, streamingTurnId),
    [spokenSeatIds, turns, streamingTurnId]
  );
  const unspokenCount = useMemo(
    () => seats.filter((s) => !spokenSeatIdSet.has(s.seatId)).length,
    [seats, spokenSeatIdSet]
  );
  const filterableSeats = useMemo(
    () => seats.filter((s) => (seatTurnCounts.get(s.seatId) ?? 0) > 0),
    [seats, seatTurnCounts]
  );
  const isValidFilter =
    speakerFilter === "all" ||
    (speakerFilter === "host" && hostTurnCount > 0) ||
    filterableSeats.some((s) => `seat:${s.seatId}` === speakerFilter);
  const isRoundStreaming = isStreaming ?? Boolean(streamingTurnId);
  const effectiveFilter =
    isRoundStreaming || turns.length < 5 || !isValidFilter ? "all" : speakerFilter;
  const visibleTurns = useMemo(
    () =>
      effectiveFilter === "all"
        ? turns
        : effectiveFilter === "host"
          ? turns.filter((item) => item.speakerType === "host")
          : turns.filter(
              (item) =>
                item.speakerType === "seat" && `seat:${item.seatId}` === effectiveFilter
            ),
    [effectiveFilter, turns]
  );
  const latestDoneTurn = !streamingTurnId ? turns.at(-1) : undefined;
  const activeVoiceTurn = useMemo(
    () =>
      voice.speakingTurnId
        ? turns.find((item) => item.turnId === voice.speakingTurnId)
        : undefined,
    [voice.speakingTurnId, turns]
  );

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

  const handleSubmitComposerDraft = useCallback(
    (draft: string) => {
      onNextTurn(draft);
    },
    [onNextTurn]
  );

  return (
    <div className="salon-desk-card relative flex flex-col overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] bg-white sm:rounded-lg sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)] min-[1140px]:col-span-5 min-[1140px]:min-h-[540px] min-[1140px]:max-h-[calc(100vh-112px)]">
      {/* Screen-reader-only announcement once a turn completes (avoids per-token live-region spam) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestDoneTurn ? `${latestDoneTurn.speakerName} 发言完毕。` : ""}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F2F7] bg-white px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#191B1F]">{t.minutesTitle}</h2>
          {resonatedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
              <span aria-hidden="true" className="text-[10px]">▲</span>
              <span>{resonatedCount}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {voice.supported && playableTurns.length > 0 && !voice.speakingTurnId && (
            <button
              type="button"
              onClick={handlePlayAll}
              title="戴上耳机，像听播客一样用差异化声线连播 4 位知乎过来人对话"
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-full bg-[#0066FF]/[0.09] px-2.5 py-1 text-[11px] font-semibold text-[#0066FF] hover:bg-[#0066FF] hover:text-white"
            >
              <Headphones className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>播客连播</span>
            </button>
          )}
          {voice.supported && (
            <button
              type="button"
              aria-expanded={showVoiceSettings}
              onClick={() => setShowVoiceSettings((prev) => !prev)}
              title="调节朗读音色、声线风格与语速"
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium ${
                showVoiceSettings ||
                (voice.tonePreset && voice.tonePreset !== "natural") ||
                (voice.selectedVoiceName && voice.selectedVoiceName !== "auto")
                  ? "bg-[#0066FF]/[0.10] font-semibold text-[#0066FF]"
                  : "text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
              }`}
            >
              <SlidersHorizontal className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>音色</span>
            </button>
          )}
          {voice.supported && (
            <button
              type="button"
              aria-pressed={voice.voiceMode}
              onClick={voice.toggleVoiceMode}
              title="开启后将用差异化语调自动朗读圆桌发言"
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium ${
                voice.voiceMode
                  ? "bg-[#0066FF] text-white"
                  : "text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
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
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] border border-[#EBEBEB] bg-[#F6F7F9] px-2.5 py-1 text-[11px] font-medium text-[#373A40] hover:border-[#DCDFE6] hover:text-[#191B1F]"
            >
              <Hand className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{t.interruptBtn}</span>
            </button>
          )}
          <span className="pl-1 font-mono text-[11px] font-medium tabular-nums text-[#8590A6]">
            {t.roundLabel(Math.max(1, roundIndex))}
          </span>
        </div>
      </div>

      {/* Collapsible minimalist voice timbre & speed bar */}
      {voice.supported && showVoiceSettings && (
        <div className="shrink-0 space-y-2 border-b border-[#EBEBEB] bg-[#F8FAFC] px-4 py-2.5 text-[11px] sm:px-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              <span className="mr-1 shrink-0 font-medium text-[#646A73]">风格</span>
              {VOICE_TONE_PRESETS.map((preset) => {
                const active = (voice.tonePreset ?? "natural") === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => voice.setTonePreset?.(preset.id)}
                    className={`tactile-btn min-h-8 rounded-[4px] px-2.5 py-0.5 font-medium transition-colors sm:min-h-7 sm:px-2 ${
                      active
                        ? "bg-[#0066FF] text-white"
                        : "bg-white text-[#646A73] ring-1 ring-[#EBEBEB] hover:text-[#0066FF]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowVoiceSettings(false)}
              aria-label="收起音色设置"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-[#8590A6] hover:bg-white hover:text-[#191B1F] sm:h-7 sm:w-7"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex w-full min-w-0 items-center gap-1.5 text-[#646A73] sm:flex-1">
              <span className="shrink-0 font-medium">音色</span>
              <select
                aria-label="选择朗读系统音色"
                value={voice.selectedVoiceName ?? "auto"}
                onChange={(e) => voice.setSelectedVoiceName?.(e.target.value)}
                className="min-h-8 w-full min-w-0 flex-1 truncate rounded-[4px] border border-[#DCDFE6] bg-white px-2 py-1 text-[12px] text-[#191B1F] focus:border-[#0066FF] focus:outline-none sm:min-h-7 sm:py-0.5 sm:text-[11px]"
              >
                <option value="auto">
                  {(voice.availableVoices?.length ?? 0) >= 2
                    ? `智能分饰（自动分配 ${voice.availableVoices?.length} 种中文音色）`
                    : "默认中文音色"}
                </option>
                {(voice.availableVoices ?? []).map((opt) => (
                  <option key={opt.name} value={opt.name}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-wrap items-center gap-1 sm:shrink-0 sm:flex-nowrap">
              <span className="font-medium text-[#646A73]">语速</span>
              {([1, 1.25, 1.5] as const).map((spd) => {
                const active = voice.playbackRate === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      voice.setPlaybackRate
                        ? voice.setPlaybackRate(spd)
                        : voice.cyclePlaybackRate()
                    }
                    className={`tactile-btn min-h-8 rounded-[4px] px-2.5 py-0.5 font-medium tabular-nums sm:min-h-7 sm:px-2 ${
                      active
                        ? "bg-[#0066FF] text-white"
                        : "bg-white text-[#646A73] ring-1 ring-[#EBEBEB] hover:text-[#0066FF]"
                    }`}
                  >
                    {spd}×
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  voice.speakNow({
                    turnId: "__voice_preview__",
                    speakerType: "host",
                    text: "你好，我是纠结圆桌的刘看山，换完这个音色听起来舒服吗？",
                  })
                }
                className="tactile-btn ml-auto inline-flex min-h-8 items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.09] px-2.5 py-0.5 font-semibold text-[#0066FF] hover:bg-[#0066FF] hover:text-white sm:ml-1 sm:min-h-7 sm:px-2"
              >
                <Volume2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>试听</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Podcast Theater Bar when audio is playing */}
      {voice.supported && activeVoiceTurn && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#005CE6] bg-[#0066FF] px-4 py-2 text-xs text-white">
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
        <div className="relative shrink-0 border-b border-[#F0F2F7] bg-[#F6F7F9]">
          <div
            role="group"
            aria-label="按发言人筛选发言记录"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 py-1.5 pr-10 sm:px-5 sm:pr-10"
          >
            <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#8590A6]">
              筛选
            </span>
            <button
              type="button"
              disabled={isRoundStreaming}
              aria-pressed={effectiveFilter === "all"}
              onClick={() => setSpeakerFilter("all")}
              className={`tactile-btn min-h-8 shrink-0 whitespace-nowrap rounded-[4px] px-2.5 py-0.5 text-[11px] font-medium tabular-nums disabled:opacity-60 ${
                effectiveFilter === "all"
                  ? "bg-[#0066FF]/[0.10] font-semibold text-[#0066FF]"
                  : "text-[#646A73] hover:bg-white hover:text-[#191B1F]"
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
                className={`tactile-btn min-h-8 shrink-0 whitespace-nowrap rounded-[4px] px-2.5 py-0.5 text-[11px] font-medium tabular-nums disabled:opacity-60 ${
                  effectiveFilter === "host"
                    ? "bg-[#0066FF]/[0.10] font-semibold text-[#0066FF]"
                    : "text-[#646A73] hover:bg-white hover:text-[#191B1F]"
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
                  className={`tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] px-2.5 py-0.5 text-[11px] font-medium tabular-nums disabled:opacity-60 ${
                    active
                      ? "bg-[#0066FF]/[0.10] font-semibold text-[#0066FF]"
                      : "text-[#646A73] hover:bg-white hover:text-[#191B1F]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      active
                        ? "bg-[#0066FF]"
                        : SEAT_PALETTE[sIdx % SEAT_PALETTE.length].dot
                    }`}
                  />
                  <span>{shortName}</span>
                  <span className={active ? "text-[#0066FF]/80" : "text-[#8590A6]"}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#F6F7F9] via-[#F6F7F9]/85 to-transparent"
          />
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-white to-transparent"
      />
      <div
        ref={scrollContainerRef}
        onScroll={handleLogScroll}
        role="log"
        aria-busy={isRoundStreaming}
        aria-label="圆桌会议实时发言记录"
        className="minutes-scroll transcript-scroll-mask flex-1 space-y-3.5 overflow-y-auto px-4 pt-4 pb-4 sm:px-5"
      >
        {turns.length === 0 &&
          (isBusy ? (
            <div className="space-y-3 py-2" aria-label="正在请刘看山开场">
              <div className="rounded-lg border border-[#F0F2F7] bg-[#F6F7F9] p-3.5">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="skeleton-shimmer h-[22px] w-[22px] shrink-0 rounded-full" />
                  <span className="skeleton-shimmer h-3.5 w-20 rounded-md" />
                  <span className="ml-auto text-[11px] font-medium text-[#0066FF]">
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
              <p className="text-xs text-[#646A73]">开场发言被中断或暂时未到达，你可以随时重新开聊</p>
              <button
                type="button"
                onClick={() => onNextTurn("", "normal", "")}
                className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[#0066FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#005CE6]"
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
          const isVoiceSpeaking = voice.speakingTurnId === turn.turnId;
          const isAnimatedHost =
            turn.speakerType === "host" &&
            (isStreamingThis || isVoiceSpeaking || turn.turnId === lastHostTurnId);
          const matchedSeatLabel = turn.seatId ? seatById.get(turn.seatId)?.label : undefined;

          return (
            <MemoizedTurnCard
              key={turn.turnId}
              turn={turn}
              isStreamingThis={isStreamingThis}
              seatIdx={sIdx}
              matchedSeatLabel={matchedSeatLabel}
              isResonated={isResonated}
              isVoiceSpeaking={isVoiceSpeaking}
              isAnimatedHost={isAnimatedHost}
              voiceSupported={voice.supported}
              canChallenge={turn.speakerType === "seat" && seats.length >= 2}
              isBusy={isBusy}
              isDebate={isDebate}
              sourceMap={sourceMap}
              onOpenSource={onOpenSource}
              onToggleResonate={onToggleResonate}
              onChallengeTurn={onChallengeTurn}
              onSpeakNow={voice.speakNow}
              onStopVoice={voice.stop}
            />
          );
        })}

        {preparingSpeaker && !streamingTurnId && (
          <div
            role="status"
            aria-live="polite"
            className="stage-fade-in flex items-center gap-2 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-2 text-xs text-[#646A73]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#0066FF] motion-reduce:animate-none"
            />
            <span className="truncate">
              「<strong className="font-semibold text-[#191B1F]">{preparingSpeaker.speakerName}</strong>
              」正在核校知乎原帖准备回应…
            </span>
          </div>
        )}

        {/* Reverse Cross-Examination Card: Veteran turns the table and asks the user 1 pointed question */}
        {reverseQuestion &&
          onAnswerReverseQuestion &&
          !dismissedReverseQ &&
          !isRoundStreaming &&
          !isBusy && (
            <div
              role="region"
              aria-label="过来人当面反问"
              className="stage-fade-in rounded-lg border border-[#CFE0FF] bg-[#F5F9FF] p-3.5 shadow-[0_2px_10px_-4px_rgba(0,102,255,0.16)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0066FF] text-white">
                    <MessageCircleQuestion className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className="truncate text-xs font-bold text-[#0066FF]">
                    「{reverseQuestion.seatLabel}」当面反问你
                  </span>
                  <span className="hidden rounded-[3px] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#646A73] sm:inline">
                    点一句真话 · 全桌立刻接招
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="暂时跳过反问"
                  onClick={() => setDismissedReverseQ(true)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#8590A6] hover:bg-white hover:text-[#191B1F]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 text-[13.5px] font-medium leading-[1.62] text-[#191B1F]">
                “{reverseQuestion.question}”
              </p>
              <div className="mt-2.5 flex flex-col gap-1.5">
                {reverseQuestion.options.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setDismissedReverseQ(true);
                      onAnswerReverseQuestion(opt, reverseQuestion.seatId);
                    }}
                    className="tactile-btn group flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-[#DCE8FF] bg-white px-3 py-1.5 text-left text-xs font-medium text-[#191B1F] transition-colors hover:border-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-45"
                  >
                    <span>{opt.label}</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-[#0066FF] transition-colors group-hover:text-white"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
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
          className="stage-fade-in tactile-btn absolute right-4 bottom-3 z-10 inline-flex min-h-8 items-center gap-1 rounded-full border border-[#EBEBEB] bg-white px-3 py-1 text-xs font-medium text-[#0066FF] shadow-sm hover:bg-[#F8FBFF]"
        >
          <ArrowDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>回到最新发言</span>
        </button>
      )}
      </div>

      <div className="border-t border-[#F0F2F7] bg-[#F6F7F9] p-3 sm:px-4 sm:py-3">
        {targetSeatId && (
          <div className="mb-2 flex items-center justify-between rounded-[4px] bg-[#0066FF]/[0.08] px-3 py-1.5 text-xs text-[#0066FF]">
            <span>
              {t.targetingPrefix}
              <strong>{seats.find((s) => s.seatId === targetSeatId)?.label}</strong>
            </span>
            <button
              type="button"
              onClick={onClearTargetSeat}
              className="font-medium text-[#0066FF] hover:underline"
            >
              {t.cancelTarget}
            </button>
          </div>
        )}

        <div className="relative mb-2">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pr-8">
            {activePromptChips.map((q) => (
              <button
                key={q}
                type="button"
                title={q}
                disabled={isBusy}
                onClick={() => onNextTurn(q)}
                className="tactile-btn min-h-8 max-w-[250px] shrink-0 truncate whitespace-nowrap rounded-[4px] border border-[#EBEBEB] bg-white px-2.5 py-1 text-left text-xs text-[#646A73] hover:border-[#0066FF]/40 hover:text-[#0066FF] disabled:opacity-40 sm:max-w-none"
              >
                {q}
              </button>
            ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#F6F7F9] via-[#F6F7F9]/85 to-transparent"
          />
        </div>

        {/* Unified Zhihu Chat Composer (isolated local draft state -> 0 root re-renders on keystroke) */}
        <MinutesComposer
          externalValue={userFollowUp}
          onSyncExternal={onChangeFollowUp}
          followUpInputRef={followUpInputRef}
          targetSeatLabel={targetSeatId ? seatById.get(targetSeatId)?.label : undefined}
          isDebate={isDebate}
          isBusy={isBusy}
          onSubmitDraft={handleSubmitComposerDraft}
        />

        {/* Single Calm Utility Row (clean 2-row stack on mobile, 1 row on sm+) */}
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-1.5">
          <div className="no-scrollbar flex flex-nowrap items-center justify-between gap-1 overflow-x-auto sm:justify-start sm:overflow-visible">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (targetSeatId) onClearTargetSeat();
                onNextTurn("", "normal", "");
              }}
              className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-white hover:text-[#0066FF] disabled:opacity-40"
            >
              {unspokenCount > 0 && turns.length > 0 ? (
                <>
                  <Mic className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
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
              className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-white hover:text-[#0066FF] disabled:opacity-40"
            >
              <Swords className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span className="sm:hidden">1v1 交锋</span>
              <span className="hidden sm:inline">{t.clashBtn}</span>
            </button>
            <label
              title={
                isDebate
                  ? "勾选后将在观点复盘卡中附带「知乎直答 · 理性补充视角」"
                  : "勾选后将在决策卡中附带「知乎直答 · 理性补充视角」"
              }
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[4px] px-2 py-1 text-[11px] text-[#8590A6] transition-colors hover:bg-white hover:text-[#191B1F]"
            >
              <input
                type="checkbox"
                checked={includeZhida}
                onChange={(e) => onChangeIncludeZhida(e.target.checked)}
                className="rounded border-[#DCDFE6] text-[#0066FF]"
              />
              <span>{t.includeZhida}</span>
            </label>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onGenerateCard}
            className="tactile-btn inline-flex min-h-9 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#0066FF] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#005CE6] disabled:opacity-50 sm:ml-auto sm:w-auto"
          >
            <FileCheck2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>{isDebate ? "生成观点复盘卡" : t.generateCardBtn}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
