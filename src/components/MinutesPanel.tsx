"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ArrowDown,
  ArrowRight,
  BellRing,
  FileCheck2,
  MessageCircleQuestion,
  Mic,
  Swords,
  X,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { SEAT_PALETTE } from "@/lib/roundtable/constants";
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
import type { VoiceQueueItem } from "@/lib/roundtable/useRoundtableVoice";
import { MemoizedTurnCard } from "./minutes/MemoizedTurnCard";
import { MinutesComposer, type DraftRestoreSignal } from "./minutes/MinutesComposer";
import { VoiceToolbar, type MinutesVoiceControls } from "./minutes/VoiceToolbar";

export type { MinutesVoiceControls, DraftRestoreSignal };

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
  draftRestore?: DraftRestoreSignal | null;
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
    overrideTargetSeatId?: string,
    options?: { source?: "composer" | "chip" | "action" }
  ) => void;
  onGenerateCard: () => void;
  reverseQuestion?: ReverseQuestionCardData | null;
  onAnswerReverseQuestion?: (option: ReverseQuestionOption, seatId: string) => void;
}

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
  draftRestore = null,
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
  const onNextTurnRef = useRef(onNextTurn);
  const isDebate = topicKind === "public_debate";

  useEffect(() => {
    onNextTurnRef.current = onNextTurn;
  }, [onNextTurn]);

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

  // Ref-stabilized submit callback so memo(MinutesComposer) never re-renders on streaming updates
  const handleSubmitComposerDraft = useCallback((draft: string) => {
    onNextTurnRef.current(draft, "normal", undefined, { source: "composer" });
  }, []);

  const targetSeatLabel = targetSeatId ? seatById.get(targetSeatId)?.label : undefined;
  const composerPlaceholder = targetSeatLabel
    ? `向「${targetSeatLabel}」追问…`
    : isDebate
      ? "向圆桌追问观点或事实依据…"
      : t.speakPlaceholder;

  return (
    <div className="salon-desk-card relative flex flex-col overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] bg-white sm:rounded-lg sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)] min-[1200px]:col-span-5 min-[1200px]:min-h-[540px] min-[1200px]:max-h-[calc(100vh-112px)]">
      {/* Screen-reader-only announcement once a turn completes (avoids per-token live-region spam) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestDoneTurn ? `${latestDoneTurn.speakerName} 发言完毕。` : ""}
      </div>

      <VoiceToolbar
        resonatedCount={resonatedCount}
        roundIndex={roundIndex}
        isRoundStreaming={isRoundStreaming}
        playableCount={playableTurns.length}
        showVoiceSettings={showVoiceSettings}
        onToggleVoiceSettings={() => setShowVoiceSettings((prev) => !prev)}
        onCloseVoiceSettings={() => setShowVoiceSettings(false)}
        onPlayAll={handlePlayAll}
        onInterruptStream={onInterruptStream}
        voice={voice}
        activeVoiceTurn={activeVoiceTurn}
      />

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
              <strong>{targetSeatLabel}</strong>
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
                onClick={() => onNextTurn(q, "normal", undefined, { source: "chip" })}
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

        {/* Unified Zhihu Chat Composer (isolated local draft state + IME guard + draftRestore) */}
        <MinutesComposer
          disabled={isBusy}
          targetSeatLabel={targetSeatLabel}
          placeholder={composerPlaceholder}
          draftRestore={draftRestore}
          followUpInputRef={followUpInputRef}
          onSubmitDraft={handleSubmitComposerDraft}
          onClearTarget={onClearTargetSeat}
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
