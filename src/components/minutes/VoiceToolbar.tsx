"use client";

import {
  Hand,
  Headphones,
  Mic,
  SkipForward,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { RoundtableTurn } from "@/lib/roundtable/types";
import type {
  PlaybackSpeed,
  VoiceOption,
  VoiceQueueItem,
  VoiceToneMeta,
  VoiceTonePreset,
} from "@/lib/roundtable/useRoundtableVoice";

const VOICE_TONE_PRESETS: readonly VoiceToneMeta[] = [
  { id: "natural", label: "默认分饰", pitchOffset: 0, rateScale: 1 },
  { id: "warm", label: "温和舒缓", pitchOffset: -0.06, rateScale: 0.92 },
  { id: "crisp", label: "清亮明快", pitchOffset: 0.1, rateScale: 1.06 },
  { id: "deep", label: "沉稳低音", pitchOffset: -0.14, rateScale: 0.96 },
] as const;

export interface MinutesVoiceControls {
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

interface VoiceToolbarProps {
  resonatedCount: number;
  roundIndex: number;
  isRoundStreaming: boolean;
  playableCount: number;
  showVoiceSettings: boolean;
  onToggleVoiceSettings: () => void;
  onCloseVoiceSettings: () => void;
  onPlayAll: () => void;
  onInterruptStream: () => void;
  voice: MinutesVoiceControls;
  activeVoiceTurn?: RoundtableTurn;
}

export function VoiceToolbar({
  resonatedCount,
  roundIndex,
  isRoundStreaming,
  playableCount,
  showVoiceSettings,
  onToggleVoiceSettings,
  onCloseVoiceSettings,
  onPlayAll,
  onInterruptStream,
  voice,
  activeVoiceTurn,
}: VoiceToolbarProps) {
  const t = MESSAGES;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F2F7] bg-white px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#191B1F]">
            {t.minutesTitle}
          </h2>
          {resonatedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
              <span aria-hidden="true" className="text-[10px]">
                ▲
              </span>
              <span>{resonatedCount}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {voice.supported && playableCount > 0 && !voice.speakingTurnId && (
            <button
              type="button"
              onClick={onPlayAll}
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
              onClick={onToggleVoiceSettings}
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
              onClick={onCloseVoiceSettings}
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
    </>
  );
}
