"use client";

import { useState, type RefObject } from "react";
import type { MESSAGES } from "@/lib/i18n/messages";
import type {
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  SourceReference,
} from "@/lib/roundtable/types";
import type { PlaybackSpeed, VoiceQueueItem } from "@/lib/roundtable/useRoundtableVoice";
import { SeatAvatar } from "./SeatAvatar";

const CITATION_SPLIT = /(\[(?:来源|SRC):[A-Za-z0-9_-]+\])/g;
const CITATION_ID = /^\[(?:来源|SRC):([A-Za-z0-9_-]+)\]$/;

interface MinutesVoiceControls {
  supported: boolean;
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
  t: (typeof MESSAGES)["zh"];
  turns: RoundtableTurn[];
  seats: RoundtableSeat[];
  seatIndexMap: Map<string, number>;
  sourceMap: Map<string, SourceReference>;
  resonatedMap: Record<string, ResonatedPoint>;
  resonatedCount: number;
  streamingTurnId: string | null;
  roundIndex: number;
  isBusy: boolean;
  targetSeatId: string;
  onClearTargetSeat: () => void;
  userFollowUp: string;
  onChangeFollowUp: (value: string) => void;
  followUpInputRef: RefObject<HTMLInputElement | null>;
  transcriptEndRef: RefObject<HTMLDivElement | null>;
  promptTab: "normal" | "stress";
  onTogglePromptTab: () => void;
  activePromptChips: string[];
  includeZhida: boolean;
  onChangeIncludeZhida: (checked: boolean) => void;
  voice: MinutesVoiceControls;
  onInterruptStream: () => void;
  onToggleResonate: (turn: RoundtableTurn) => void;
  onChallengeTurn: (turn: RoundtableTurn) => void;
  onOpenSource: (source: SourceReference) => void;
  onNextTurn: (customPrompt?: string, mode?: "normal" | "clash") => void;
  onGenerateCard: () => void;
}

export function MinutesPanel({
  t,
  turns,
  seats,
  seatIndexMap,
  sourceMap,
  resonatedMap,
  resonatedCount,
  streamingTurnId,
  roundIndex,
  isBusy,
  targetSeatId,
  onClearTargetSeat,
  userFollowUp,
  onChangeFollowUp,
  followUpInputRef,
  transcriptEndRef,
  promptTab,
  onTogglePromptTab,
  activePromptChips,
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
  const [showFirstGuide, setShowFirstGuide] = useState(true);
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [speakerFilter, setSpeakerFilter] = useState<string>("all");

  const playableTurns = turns.filter((item) => item.speakerType !== "user" && item.content.trim().length > 0);
  const spokenSeatIdSet = new Set(
    turns
      .filter((item) => item.speakerType === "seat" && item.seatId && item.turnId !== streamingTurnId)
      .map((item) => item.seatId as string)
  );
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
  const effectiveFilter =
    streamingTurnId || turns.length < 5 || !isValidFilter ? "all" : speakerFilter;
  const visibleTurns =
    effectiveFilter === "all"
      ? turns
      : effectiveFilter === "host"
        ? turns.filter((item) => item.speakerType === "host")
        : turns.filter(
            (item) =>
              item.speakerType === "seat" && `seat:${item.seatId}` === effectiveFilter
          );
  const seatFilterDotColors = [
    "bg-blue-500",
    "bg-amber-500",
    "bg-emerald-500",
    "bg-violet-500",
  ];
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
          {src.voteUpCount > 0 ? `来源 · ${src.voteUpCount}赞` : "来源 · 原问题答主"}
        </button>
      );
    });
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-[28px] border border-stone-200/90 bg-white shadow-sm min-[960px]:col-span-5 min-[960px]:max-h-[calc(100vh-140px)]">
      {/* Screen-reader-only announcement once a turn completes (avoids per-token live-region spam) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestDoneTurn ? `${latestDoneTurn.speakerName} 发言完毕。` : ""}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-[#fbf8f2] px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-stone-900">{t.minutesTitle}</h2>
            {resonatedCount > 0 && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700">
                👍 {resonatedCount}
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-stone-500">{t.minutesSub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {voice.supported && playableTurns.length > 0 && !voice.speakingTurnId && (
            <button
              type="button"
              onClick={handlePlayAll}
              title="一键像听播客一样连播本场圆桌全部发言"
              className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              ▶ 连播本场
            </button>
          )}
          {voice.supported && (
            <button
              type="button"
              aria-pressed={voice.voiceMode}
              onClick={voice.toggleVoiceMode}
              title="开启后将用差异化语调自动朗读圆桌发言"
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                voice.voiceMode
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "border border-stone-200 bg-white text-stone-600 hover:border-blue-300 hover:text-blue-700"
              }`}
            >
              {voice.voiceMode ? t.voiceModeOn : t.voiceModeOff}
            </button>
          )}
          {streamingTurnId && (
            <button
              type="button"
              onClick={onInterruptStream}
              className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              {t.interruptBtn}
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
            <span className="truncate font-semibold">
              🎙️ 正在播报：{activeVoiceTurn.speakerName}
            </span>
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
              className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/25"
            >
              {voice.playbackRate}×
            </button>
            {voice.queuedCount > 0 && (
              <button
                type="button"
                onClick={voice.skipNext}
                className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/25"
              >
                ⏭ 下一位
              </button>
            )}
            <button
              type="button"
              onClick={voice.stop}
              className="rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/30"
            >
              ⏹ 停止
            </button>
          </div>
        </div>
      )}

      {showFirstGuide && turns.length <= 6 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/60 px-4 py-2 text-xs text-blue-900">
          <span>💡 三步用透圆桌：① 点 [来源] 核对原帖 → ② 点「⚡ 找人反驳」或切理性对照查盲区 → ③ 生成决策卡</span>
          <button
            type="button"
            onClick={() => setShowFirstGuide(false)}
            aria-label="关闭引导提示"
            className="shrink-0 rounded px-1.5 py-0.5 text-blue-600 hover:bg-blue-100"
          >
            ✕
          </button>
        </div>
      )}

      {turns.length >= 5 && (
        <div
          role="group"
          aria-label="按发言人筛选发言记录"
          className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-stone-100 bg-stone-50/80 px-4 py-2 sm:px-5"
        >
          <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-stone-400">
            筛选
          </span>
          <button
            type="button"
            disabled={Boolean(streamingTurnId)}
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
              disabled={Boolean(streamingTurnId)}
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
                disabled={Boolean(streamingTurnId)}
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
                      : seatFilterDotColors[sIdx % seatFilterDotColors.length]
                  }`}
                />
                <span>{shortName}</span>
                <span className={active ? "text-stone-300" : "text-stone-400"}>
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div
        role="log"
        aria-busy={Boolean(streamingTurnId)}
        aria-label="圆桌会议实时发言记录"
        className="minutes-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {turns.length === 0 && (
          <p className="py-8 text-center text-xs text-stone-400">正在请刘看山开场…</p>
        )}

        {visibleTurns.map((turn) => {
          const isStreamingThis = streamingTurnId === turn.turnId;
          const sIdx = turn.seatId ? (seatIndexMap.get(turn.seatId) ?? -1) : -1;
          const isResonated = Boolean(resonatedMap[turn.turnId]);

          return (
            <article
              key={turn.turnId}
              className={`stage-fade-in rounded-2xl p-3.5 text-sm leading-relaxed transition ${
                turn.speakerType === "user"
                  ? "ml-6 bg-stone-900 text-stone-50"
                  : turn.downgradedToSpeculation
                    ? "border border-dashed border-amber-300 bg-amber-50/70 text-stone-700"
                    : turn.speakerType === "host"
                      ? "border border-blue-100 bg-blue-50/60 text-stone-800"
                      : "border border-stone-200/70 bg-[#faf7f2] text-stone-800"
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="flex items-center gap-2">
                  {sIdx >= 0 && <SeatAvatar index={sIdx} size={22} />}
                  {turn.speakerType === "host" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src="/assets/kanshan/sway.gif"
                      alt="刘看山"
                      width={22}
                      height={22}
                      className="h-[22px] w-[22px] shrink-0 rounded-full bg-white object-contain p-0.5 shadow-2xs"
                    />
                  )}
                  <span>{turn.speakerName}</span>
                </span>
                {turn.downgradedToSpeculation ? (
                  <span className="rounded bg-amber-200/80 px-2 py-0.5 text-[11px] text-amber-900">
                    无直接出处 · 已降级
                  </span>
                ) : isStreamingThis ? (
                  <span className="text-xs font-normal text-blue-600">发言中…</span>
                ) : turn.speakerType === "host" ? (
                  <span className="rounded-full bg-blue-100/80 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                    🎙️ 主持串场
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
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                      📎 依据 {turn.citedSourceIds.length} 篇原帖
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
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        voice.speakingTurnId === turn.turnId
                          ? "bg-blue-600 text-white"
                          : "border border-stone-200 bg-white text-stone-500 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {voice.speakingTurnId === turn.turnId ? t.stopReading : t.readAloud}
                    </button>
                  )}
                  {turn.speakerType === "seat" && seats.length >= 2 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onChallengeTurn(turn)}
                      title="让立场最对立的另一位知乎过来人直接反驳这句话"
                      className="rounded-full border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-40"
                    >
                      ⚡ 找人反驳
                    </button>
                  )}
                  {turn.speakerType === "seat" && (
                    <button
                      type="button"
                      aria-pressed={isResonated}
                      onClick={() => onToggleResonate(turn)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        isResonated
                          ? "bg-emerald-600 text-white"
                          : "border border-stone-200 bg-white text-stone-500 hover:border-emerald-300 hover:text-emerald-700"
                      }`}
                    >
                      {isResonated ? t.resonatedBtn : t.resonateBtn}
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
        <div ref={transcriptEndRef} />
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

        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {activePromptChips.map((q) => {
            const shortLabel = q.length > 18 ? `${q.slice(0, 17)}…` : q;
            return (
              <button
                key={q}
                type="button"
                title={q}
                disabled={isBusy}
                onClick={() => onNextTurn(q)}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-left text-xs transition disabled:opacity-40 ${
                  promptTab === "stress"
                    ? "border-rose-200 bg-rose-50/60 text-rose-900 hover:border-rose-400 hover:bg-rose-50"
                    : "border-stone-200 bg-white text-stone-600 hover:border-blue-300 hover:text-blue-800"
                }`}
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
                : t.speakPlaceholder
            }
            className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm focus:border-blue-400"
          />
          <button
            type="button"
            disabled={isBusy || !userFollowUp.trim()}
            onClick={() => onNextTurn()}
            className="min-h-9 shrink-0 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
          >
            {t.speakBtn}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onNextTurn("", "normal")}
              className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
                unspokenCount > 0 && turns.length > 0
                  ? "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100"
                  : "border-stone-200 bg-white font-medium text-stone-700 hover:bg-stone-50"
              }`}
            >
              {unspokenCount > 0 && turns.length > 0
                ? `🎙️ 请另 ${unspokenCount} 位接力发言`
                : t.nextRoundBtn}
            </button>
            <button
              type="button"
              aria-expanded={showAdvancedTools}
              onClick={() => setShowAdvancedTools((prev) => !prev)}
              className={`min-h-9 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                showAdvancedTools
                  ? "border-blue-300 bg-blue-50 text-blue-800"
                  : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
              }`}
            >
              {showAdvancedTools ? "收起更多玩法 ▲" : "✨ 更多玩法 ▾"}
            </button>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onGenerateCard}
            className="min-h-9 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
          >
            {t.generateCardBtn}
          </button>
        </div>

        {showAdvancedTools && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200/80 bg-white/80 px-3 py-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onNextTurn("", "clash")}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-40"
            >
              {t.clashBtn}
            </button>
            <button
              type="button"
              onClick={onTogglePromptTab}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                promptTab === "stress"
                  ? "border-rose-500 bg-rose-600 text-white"
                  : "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
              }`}
            >
              {promptTab === "stress" ? "🧪 压力测试已开 ✓" : "🧪 切换压力测试"}
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-600">
              <input
                type="checkbox"
                checked={includeZhida}
                onChange={(e) => onChangeIncludeZhida(e.target.checked)}
                className="rounded border-stone-300 text-blue-600"
              />
              {t.includeZhida}
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
