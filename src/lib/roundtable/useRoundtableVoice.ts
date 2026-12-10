"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/ToastHost";

const CITATION_STRIP = /\[(?:来源|SRC):[A-Za-z0-9_-]+\]/g;
const EMOJI_STRIP = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
const SYSTEM_NOTE_STRIP = /（(?:网络稍有波动|注：)[^）]*）/g;

interface VoiceProfile {
  pitch: number;
  rate: number;
}

const HOST_VOICE: VoiceProfile = { pitch: 1.06, rate: 1.03 };
const SEAT_VOICES: VoiceProfile[] = [
  { pitch: 0.94, rate: 1.02 }, // Seat 0: calm, grounded
  { pitch: 1.12, rate: 1.07 }, // Seat 1: sharp, energetic
  { pitch: 0.88, rate: 0.99 }, // Seat 2: reflective, cautious
  { pitch: 1.03, rate: 1.05 }, // Seat 3: analytical
];

export type PlaybackSpeed = 1 | 1.25 | 1.5;

export type VoiceTonePreset = "natural" | "warm" | "crisp" | "deep";

export interface VoiceToneMeta {
  id: VoiceTonePreset;
  label: string;
  pitchOffset: number;
  rateScale: number;
}

export const VOICE_TONE_PRESETS: readonly VoiceToneMeta[] = [
  { id: "natural", label: "默认分饰", pitchOffset: 0, rateScale: 1 },
  { id: "warm", label: "温和舒缓", pitchOffset: -0.06, rateScale: 0.92 },
  { id: "crisp", label: "清亮明快", pitchOffset: 0.1, rateScale: 1.06 },
  { id: "deep", label: "沉稳低音", pitchOffset: -0.14, rateScale: 0.96 },
] as const;

export interface VoiceOption {
  name: string;
  label: string;
  lang: string;
}

export interface VoiceQueueItem {
  turnId: string;
  speakerType: "host" | "seat";
  seatIndex?: number;
  text: string;
}

const KNOWN_VOICE_LABELS: ReadonlyArray<[RegExp, string]> = [
  [/xiaoxiao/i, "晓晓"],
  [/yunxi/i, "云希"],
  [/yunyang/i, "云扬"],
  [/xiaoyi/i, "晓伊"],
  [/yunjian/i, "云健"],
  [/xiaochen/i, "晓辰"],
  [/xiaohan/i, "晓涵"],
  [/xiaomo/i, "晓墨"],
  [/xiaoxuan/i, "晓萱"],
  [/yunfeng/i, "云枫"],
  [/yunze/i, "云泽"],
  [/ting-?ting/i, "婷婷"],
  [/meijia/i, "美嘉"],
  [/sinji/i, "善怡"],
  [/huihui/i, "慧慧"],
  [/yaoyao/i, "瑶瑶"],
  [/kangkang/i, "康康"],
];

export function formatChineseVoiceLabel(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return "系统中文语音";
  const isNatural = /natural|neural|online/i.test(trimmed);
  for (const [pattern, zhName] of KNOWN_VOICE_LABELS) {
    if (pattern.test(trimmed)) {
      return isNatural ? `${zhName} · 自然` : zhName;
    }
  }
  const compact = trimmed
    .replace(/^Microsoft\s+/i, "")
    .replace(/\s*Online\s*\(Natural\)\s*/gi, " ")
    .replace(/\s*-\s*Chinese\s*\([^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return compact.length > 14 ? `${compact.slice(0, 14)}…` : compact || trimmed;
}

export function resolveSpeechParams<T extends Pick<SpeechSynthesisVoice, "name" | "lang">>(params: {
  pool: readonly T[];
  speakerType: "host" | "seat";
  seatIndex?: number;
  preferredVoiceName: string;
  tonePreset: VoiceTonePreset;
  playbackRate: PlaybackSpeed;
}): { voice: T | null; pitch: number; rate: number } {
  const { pool, speakerType, seatIndex, preferredVoiceName, tonePreset, playbackRate } = params;
  const profile =
    speakerType === "host"
      ? HOST_VOICE
      : SEAT_VOICES[Math.max(0, seatIndex ?? 0) % SEAT_VOICES.length];

  const pinned =
    preferredVoiceName && preferredVoiceName !== "auto"
      ? pool.find((v) => v.name === preferredVoiceName) ?? null
      : null;
  const voice = pinned ?? pickVoiceForSpeaker(pool, speakerType, seatIndex);

  const toneMeta =
    VOICE_TONE_PRESETS.find((t) => t.id === tonePreset) ?? VOICE_TONE_PRESETS[0];
  // When distinct neural voices are assigned per speaker (and user didn't pin one), soften pitch shift
  const basePitch =
    !pinned && pool.length >= 2 ? 1 + (profile.pitch - 1) * 0.45 : profile.pitch;
  const pitch = Math.min(1.45, Math.max(0.65, Number((basePitch + toneMeta.pitchOffset).toFixed(2))));
  const rate = Math.min(
    2,
    Math.max(0.7, Number((profile.rate * toneMeta.rateScale * playbackRate).toFixed(2)))
  );

  return { voice, pitch, rate };
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(CITATION_STRIP, "")
    .replace(SYSTEM_NOTE_STRIP, "")
    .replace(EMOJI_STRIP, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitSpeechChunks(text: string, maxChunkLen = 80): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const limit = Number.isFinite(maxChunkLen) && maxChunkLen > 0 ? Math.floor(maxChunkLen) : 80;
  const minPreferredBreak = Math.floor(limit * 0.25);
  const chunks: string[] = [];

  for (const rawSentence of trimmed.split(/(?<=[。！？；\n])/)) {
    let remaining = rawSentence.trim();
    if (!remaining) continue;

    while (remaining.length > limit) {
      const window = remaining.slice(0, limit);
      let cut = -1;
      for (let i = window.length - 1; i >= minPreferredBreak; i -= 1) {
        const ch = window[i];
        if (
          ch === "，" ||
          ch === "," ||
          ch === "、" ||
          ch === "：" ||
          ch === ":" ||
          /\s/.test(ch)
        ) {
          cut = i + 1;
          break;
        }
      }
      if (cut <= 0) {
        cut = limit;
      }
      const piece = remaining.slice(0, cut).trim();
      if (piece) chunks.push(piece);
      remaining = remaining.slice(cut).trim();
    }

    if (remaining) {
      chunks.push(remaining);
    }
  }

  return chunks;
}

function scoreChineseVoice(voice: Pick<SpeechSynthesisVoice, "name" | "lang">): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  let score = 0;
  if (/zh[-_]?cn|cmn[-_]?hans/.test(lang)) score += 40;
  else if (/zh|cmn|chinese/.test(lang)) score += 15;
  if (/natural|neural|online/.test(name)) score += 35;
  if (/xiaoxiao|yunxi|yunyang|xiaoyi|yunjian|xiaochen|xiaohan|tingting|google/.test(name)) {
    score += 25;
  }
  if (/hong\s?kong|cantonese|yue|zh[-_]?hk/.test(`${name} ${lang}`)) score -= 20;
  return score;
}

/**
 * Ranks available Chinese SpeechSynthesis voices and selects distinct voice actors
 * per roundtable speaker (Liu Kanshan host + up to 4 seats) whenever the OS/browser
 * exposes multiple Chinese voices (e.g. Microsoft Xiaoxiao/Yunxi/Yunyang/Xiaoyi/Yunjian).
 */
export function selectChineseVoicePool<T extends Pick<SpeechSynthesisVoice, "name" | "lang">>(
  voices: readonly T[]
): T[] {
  const zhVoices = voices.filter((v) => /zh|cmn|chinese/i.test(v.lang));
  if (!zhVoices.length) return [];

  const sorted = [...zhVoices].sort((a, b) => scoreChineseVoice(b) - scoreChineseVoice(a));
  const deduped: T[] = [];
  const seenNames = new Set<string>();
  for (const v of sorted) {
    const key = v.name.trim().toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    deduped.push(v);
  }
  return deduped;
}

export function pickVoiceForSpeaker<T extends Pick<SpeechSynthesisVoice, "name" | "lang">>(
  pool: readonly T[],
  speakerType: "host" | "seat",
  seatIndex?: number
): T | null {
  if (pool.length === 0) return null;
  if (speakerType === "host") return pool[0];
  if (pool.length === 1) return pool[0];
  const idx = (Math.max(0, seatIndex ?? 0) + 1) % pool.length;
  return pool[idx];
}

export function computeChunkWatchdogMs(chunkLength: number, playbackRate = 1): number {
  const safeLen = Math.max(0, Number.isFinite(chunkLength) ? chunkLength : 0);
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
  return Math.max(10_000, Math.round((safeLen * 420) / safeRate));
}

const noopSubscribe = () => () => {};
const getSpeechSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;
const getServerSpeechSupported = () => false;

const VOICE_NAME_STORAGE_KEY = "jiujie_voice_name_v1";
const VOICE_TONE_STORAGE_KEY = "jiujie_voice_tone_v1";

function isDesktopChromium(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return !/iPhone|iPad|iPod|Android|MicroMessenger/i.test(ua) && /Chrome|Edg\//i.test(ua);
}

/**
 * Safe one-shot preview speech helper shared by Stage 1 LandingView:
 * - Selects best Chinese voice from `selectChineseVoicePool`
 * - Starts synchronously when `speechSynthesis` is idle (preserves iOS Safari / WeChat user gesture)
 * - Defers by 55ms only when cancelling an active utterance (avoids Chromium same-tick drop)
 * - Guards against hung utterances with a bounded watchdog timer
 */
export function speakPreviewUtterance(params: {
  text: string;
  rate: number;
  pitch: number;
  onEnd: () => void;
}): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onEnd();
    return () => {};
  }
  const synth = window.speechSynthesis;
  const clean = cleanTextForSpeech(params.text);
  if (!clean) {
    params.onEnd();
    return () => {};
  }

  let cancelled = false;
  let settled = false;
  let deferTimer: ReturnType<typeof setTimeout> | null = null;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

  const clearAllTimers = () => {
    if (deferTimer !== null) {
      clearTimeout(deferTimer);
      deferTimer = null;
    }
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const finish = () => {
    if (settled) return;
    settled = true;
    clearAllTimers();
    if (!cancelled) {
      params.onEnd();
    }
  };

  const startSpeaking = () => {
    if (cancelled || settled) return;
    try {
      const utter = new SpeechSynthesisUtterance(clean);
      const pool = selectChineseVoicePool(synth.getVoices());
      if (pool[0]) utter.voice = pool[0];
      utter.lang = "zh-CN";
      utter.rate = params.rate;
      utter.pitch = params.pitch;
      utter.onend = finish;
      utter.onerror = finish;
      if (synth.paused) {
        synth.resume();
      }
      watchdogTimer = setTimeout(() => {
        if (settled || cancelled) return;
        try {
          synth.cancel();
        } catch {
          // Ignore browser speech errors
        }
        finish();
      }, computeChunkWatchdogMs(clean.length, params.rate));
      synth.speak(utter);
    } catch {
      finish();
    }
  };

  const wasActive = synth.speaking || synth.pending;
  if (wasActive) {
    try {
      synth.cancel();
    } catch {
      // Ignore browser speech errors
    }
    deferTimer = setTimeout(() => {
      deferTimer = null;
      startSpeaking();
    }, 55);
  } else {
    startSpeaking();
  }

  return () => {
    cancelled = true;
    settled = true;
    clearAllTimers();
    try {
      synth.cancel();
    } catch {
      // Ignore browser speech errors
    }
  };
}

function readStoredString(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStoredString(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function useRoundtableVoice() {
  const supported = useSyncExternalStore(
    noopSubscribe,
    getSpeechSupported,
    getServerSpeechSupported
  );
  const [hasChineseVoice, setHasChineseVoice] = useState(true);
  const [distinctVoiceCount, setDistinctVoiceCount] = useState(1);
  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>([]);
  const [voiceMode, setVoiceMode] = useState(false);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<PlaybackSpeed>(1);
  // Start with SSR-identical defaults and hydrate persisted preferences in useEffect to avoid React 19 hydration mismatches
  const [selectedVoiceName, setSelectedVoiceNameState] = useState<string>("auto");
  const [tonePreset, setTonePresetState] = useState<VoiceTonePreset>("natural");
  const [queuedCount, setQueuedCount] = useState(0);

  const playbackRateRef = useRef<PlaybackSpeed>(1);
  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  const selectedVoiceNameRef = useRef<string>("auto");
  useEffect(() => {
    selectedVoiceNameRef.current = selectedVoiceName;
  }, [selectedVoiceName]);

  const tonePresetRef = useRef<VoiceTonePreset>("natural");
  useEffect(() => {
    tonePresetRef.current = tonePreset;
  }, [tonePreset]);

  useEffect(() => {
    const storedName = readStoredString(VOICE_NAME_STORAGE_KEY, "auto");
    const storedToneRaw = readStoredString(VOICE_TONE_STORAGE_KEY, "natural");
    const storedTone: VoiceTonePreset = VOICE_TONE_PRESETS.some((p) => p.id === storedToneRaw)
      ? (storedToneRaw as VoiceTonePreset)
      : "natural";
    if (storedName !== "auto") {
      selectedVoiceNameRef.current = storedName;
      queueMicrotask(() => setSelectedVoiceNameState(storedName));
    }
    if (storedTone !== "natural") {
      tonePresetRef.current = storedTone;
      queueMicrotask(() => setTonePresetState(storedTone));
    }
  }, []);

  const voiceModeRef = useRef(false);
  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const check = () => {
      const voices = synth.getVoices();
      if (voices.length === 0) return;
      const pool = selectChineseVoicePool(voices);
      setHasChineseVoice(pool.length > 0);
      setDistinctVoiceCount(pool.length);
      setAvailableVoices(
        pool.slice(0, 12).map((v) => ({
          name: v.name,
          label: formatChineseVoiceLabel(v.name),
          lang: v.lang,
        }))
      );
    };
    check();
    synth.addEventListener?.("voiceschanged", check);
    return () => synth.removeEventListener?.("voiceschanged", check);
  }, [supported]);

  const queueRef = useRef<VoiceQueueItem[]>([]);
  const currentItemRef = useRef<VoiceQueueItem | null>(null);
  const isPlayingRef = useRef(false);
  const playGenRef = useRef(0);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const cancelResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunkWatchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chromeKeepaliveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechErrorToastedRef = useRef(false);
  const pumpQueueRef = useRef<() => void>(() => {});

  const clearCancelResumeTimer = useCallback(() => {
    if (cancelResumeTimerRef.current !== null) {
      clearTimeout(cancelResumeTimerRef.current);
      cancelResumeTimerRef.current = null;
    }
  }, []);

  const clearChunkWatchdog = useCallback(() => {
    if (chunkWatchdogTimerRef.current !== null) {
      clearTimeout(chunkWatchdogTimerRef.current);
      chunkWatchdogTimerRef.current = null;
    }
  }, []);

  const clearChromeKeepalive = useCallback(() => {
    if (chromeKeepaliveTimerRef.current !== null) {
      clearInterval(chromeKeepaliveTimerRef.current);
      chromeKeepaliveTimerRef.current = null;
    }
  }, []);

  /**
   * Chromium silently drops speechSynthesis.speak() when invoked in the exact same tick
   * as speechSynthesis.cancel(). Deferring pumpQueue by ~50ms with a generation guard
   * eliminates frozen speakingTurnId states while remaining instant to the human ear.
   */
  const schedulePumpAfterCancel = useCallback(
    (expectedGen: number) => {
      clearCancelResumeTimer();
      cancelResumeTimerRef.current = setTimeout(() => {
        cancelResumeTimerRef.current = null;
        if (expectedGen !== playGenRef.current) return;
        pumpQueueRef.current();
      }, 50);
    },
    [clearCancelResumeTimer]
  );

  useEffect(() => {
    pumpQueueRef.current = () => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (isPlayingRef.current) return;

      const next = queueRef.current.shift();
      setQueuedCount(queueRef.current.length);
      if (!next) {
        currentItemRef.current = null;
        activeUtteranceRef.current = null;
        setSpeakingTurnId(null);
        return;
      }

      const cleanText = cleanTextForSpeech(next.text);
      const chunks = splitSpeechChunks(cleanText);
      if (chunks.length === 0) {
        pumpQueueRef.current();
        return;
      }

      const synth = window.speechSynthesis;
      const gen = ++playGenRef.current;

      const pool = selectChineseVoicePool(synth.getVoices());
      const { voice, pitch, rate } = resolveSpeechParams({
        pool,
        speakerType: next.speakerType,
        seatIndex: next.seatIndex,
        preferredVoiceName: selectedVoiceNameRef.current,
        tonePreset: tonePresetRef.current,
        playbackRate: playbackRateRef.current,
      });

      currentItemRef.current = next;
      isPlayingRef.current = true;
      setSpeakingTurnId(next.turnId);

      const speakChunkAt = (chunkIdx: number) => {
        clearChunkWatchdog();
        if (gen !== playGenRef.current) return;
        if (chunkIdx >= chunks.length) {
          clearChromeKeepalive();
          currentItemRef.current = null;
          activeUtteranceRef.current = null;
          isPlayingRef.current = false;
          setSpeakingTurnId(null);
          pumpQueueRef.current();
          return;
        }

        const chunkText = chunks[chunkIdx];
        const utterance = new SpeechSynthesisUtterance(chunkText);
        utterance.lang = "zh-CN";
        if (voice) utterance.voice = voice;
        utterance.pitch = pitch;
        utterance.rate = rate;
        activeUtteranceRef.current = utterance;

        let settled = false;
        const advance = () => {
          if (settled || gen !== playGenRef.current) return;
          settled = true;
          clearChunkWatchdog();
          speakChunkAt(chunkIdx + 1);
        };
        utterance.onend = advance;
        utterance.onerror = (ev) => {
          if (
            (ev.error === "not-allowed" || ev.error === "synthesis-unavailable") &&
            !speechErrorToastedRef.current
          ) {
            speechErrorToastedRef.current = true;
            toast.error("浏览器语音朗读不可用或被拦截，请检查系统语音设置");
          }
          advance();
        };

        if (synth.paused) {
          synth.resume();
        }
        // Desktop Chromium 15s pause workaround: gently pulse resume while speaking
        if (isDesktopChromium() && chromeKeepaliveTimerRef.current === null) {
          chromeKeepaliveTimerRef.current = setInterval(() => {
            if (!isPlayingRef.current) {
              clearChromeKeepalive();
              return;
            }
            if (synth.speaking && !synth.paused) {
              synth.pause();
              synth.resume();
            }
          }, 12_000);
        }
        // Per-chunk watchdog: defer next speak after synth.cancel() by 60ms so Chromium never silently drops it
        chunkWatchdogTimerRef.current = setTimeout(() => {
          if (settled || gen !== playGenRef.current) return;
          settled = true;
          clearChunkWatchdog();
          synth.cancel();
          clearCancelResumeTimer();
          cancelResumeTimerRef.current = setTimeout(() => {
            cancelResumeTimerRef.current = null;
            if (gen !== playGenRef.current) return;
            speakChunkAt(chunkIdx + 1);
          }, 60);
        }, computeChunkWatchdogMs(chunkText.length, rate));
        synth.speak(utterance);
      };

      speakChunkAt(0);
    };
  }, [clearChunkWatchdog, clearCancelResumeTimer, clearChromeKeepalive]);

  const stop = useCallback(() => {
    clearCancelResumeTimer();
    clearChunkWatchdog();
    clearChromeKeepalive();
    playGenRef.current += 1;
    currentItemRef.current = null;
    activeUtteranceRef.current = null;
    queueRef.current = [];
    isPlayingRef.current = false;
    setQueuedCount(0);
    setSpeakingTurnId(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, [clearCancelResumeTimer, clearChunkWatchdog, clearChromeKeepalive]);

  const enqueue = useCallback((item: VoiceQueueItem) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    queueRef.current.push(item);
    setQueuedCount(queueRef.current.length);
    if (cancelResumeTimerRef.current === null) {
      pumpQueueRef.current();
    }
  }, []);

  const speakNow = useCallback(
    (item: VoiceQueueItem) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const synth = window.speechSynthesis;
      const wasActive = synth.speaking || synth.pending || isPlayingRef.current;
      stop();
      queueRef.current.push(item);
      setQueuedCount(queueRef.current.length);
      if (wasActive) {
        schedulePumpAfterCancel(playGenRef.current);
      } else {
        // Start synchronously on idle so iOS Safari / WeChat WebView preserves user-gesture audio unlock
        pumpQueueRef.current();
      }
    },
    [stop, schedulePumpAfterCancel]
  );

  const playAll = useCallback(
    (items: VoiceQueueItem[]) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || items.length === 0) {
        return;
      }
      const synth = window.speechSynthesis;
      const wasActive = synth.speaking || synth.pending || isPlayingRef.current;
      stop();
      queueRef.current.push(...items);
      setQueuedCount(queueRef.current.length);
      if (wasActive) {
        schedulePumpAfterCancel(playGenRef.current);
      } else {
        pumpQueueRef.current();
      }
    },
    [stop, schedulePumpAfterCancel]
  );

  const skipNext = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    clearCancelResumeTimer();
    clearChunkWatchdog();
    const gen = ++playGenRef.current;
    currentItemRef.current = null;
    activeUtteranceRef.current = null;
    isPlayingRef.current = false;
    window.speechSynthesis.cancel();
    schedulePumpAfterCancel(gen);
  }, [clearCancelResumeTimer, clearChunkWatchdog, schedulePumpAfterCancel]);

  const restartCurrentIfPlaying = useCallback(() => {
    if (
      isPlayingRef.current &&
      currentItemRef.current &&
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      clearCancelResumeTimer();
      clearChunkWatchdog();
      const activeItem = currentItemRef.current;
      queueRef.current.unshift(activeItem);
      const gen = ++playGenRef.current;
      currentItemRef.current = null;
      activeUtteranceRef.current = null;
      isPlayingRef.current = false;
      window.speechSynthesis.cancel();
      schedulePumpAfterCancel(gen);
    }
  }, [clearCancelResumeTimer, clearChunkWatchdog, schedulePumpAfterCancel]);

  const cyclePlaybackRate = useCallback(() => {
    const nextRate: PlaybackSpeed =
      playbackRateRef.current === 1 ? 1.25 : playbackRateRef.current === 1.25 ? 1.5 : 1;
    playbackRateRef.current = nextRate;
    setPlaybackRate(nextRate);
    restartCurrentIfPlaying();
  }, [restartCurrentIfPlaying]);

  const setPlaybackRateDirect = useCallback(
    (nextRate: PlaybackSpeed) => {
      playbackRateRef.current = nextRate;
      setPlaybackRate(nextRate);
      restartCurrentIfPlaying();
    },
    [restartCurrentIfPlaying]
  );

  const setSelectedVoiceName = useCallback(
    (voiceName: string) => {
      const normalized = voiceName.trim() || "auto";
      selectedVoiceNameRef.current = normalized;
      setSelectedVoiceNameState(normalized);
      writeStoredString(VOICE_NAME_STORAGE_KEY, normalized);
      restartCurrentIfPlaying();
    },
    [restartCurrentIfPlaying]
  );

  const setTonePreset = useCallback(
    (preset: VoiceTonePreset) => {
      tonePresetRef.current = preset;
      setTonePresetState(preset);
      writeStoredString(VOICE_TONE_STORAGE_KEY, preset);
      restartCurrentIfPlaying();
    },
    [restartCurrentIfPlaying]
  );

  const toggleVoiceMode = useCallback(() => {
    const next = !voiceModeRef.current;
    voiceModeRef.current = next;
    setVoiceMode(next);
    if (!next) {
      stop();
    }
  }, [stop]);

  useEffect(() => {
    const handlePageHide = () => {
      stop();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", handlePageHide);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pagehide", handlePageHide);
      }
      clearCancelResumeTimer();
      clearChunkWatchdog();
      clearChromeKeepalive();
      playGenRef.current += 1;
      currentItemRef.current = null;
      activeUtteranceRef.current = null;
      queueRef.current = [];
      isPlayingRef.current = false;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stop, clearCancelResumeTimer, clearChunkWatchdog, clearChromeKeepalive]);

  return {
    supported: supported && hasChineseVoice,
    distinctVoiceCount,
    availableVoices,
    selectedVoiceName,
    tonePreset,
    voiceMode,
    speakingTurnId,
    playbackRate,
    queuedCount,
    toggleVoiceMode,
    cyclePlaybackRate,
    setPlaybackRate: setPlaybackRateDirect,
    setSelectedVoiceName,
    setTonePreset,
    enqueue,
    speakNow,
    playAll,
    skipNext,
    stop,
  };
}
