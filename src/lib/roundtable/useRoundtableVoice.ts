"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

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

export interface VoiceQueueItem {
  turnId: string;
  speakerType: "host" | "seat";
  seatIndex?: number;
  text: string;
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(CITATION_STRIP, "")
    .replace(SYSTEM_NOTE_STRIP, "")
    .replace(EMOJI_STRIP, "")
    .replace(/\s+/g, " ")
    .trim();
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

const noopSubscribe = () => () => {};
const getSpeechSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;
const getServerSpeechSupported = () => false;

export function useRoundtableVoice() {
  const supported = useSyncExternalStore(
    noopSubscribe,
    getSpeechSupported,
    getServerSpeechSupported
  );
  const [hasChineseVoice, setHasChineseVoice] = useState(true);
  const [distinctVoiceCount, setDistinctVoiceCount] = useState(1);
  const [voiceMode, setVoiceMode] = useState(false);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<PlaybackSpeed>(1);
  const [queuedCount, setQueuedCount] = useState(0);

  const playbackRateRef = useRef<PlaybackSpeed>(1);
  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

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
  const pumpQueueRef = useRef<() => void>(() => {});

  const clearCancelResumeTimer = useCallback(() => {
    if (cancelResumeTimerRef.current !== null) {
      clearTimeout(cancelResumeTimerRef.current);
      cancelResumeTimerRef.current = null;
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
      if (!cleanText) {
        pumpQueueRef.current();
        return;
      }

      const synth = window.speechSynthesis;
      const gen = ++playGenRef.current;
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = "zh-CN";

      const profile =
        next.speakerType === "host"
          ? HOST_VOICE
          : SEAT_VOICES[(next.seatIndex ?? 0) % SEAT_VOICES.length];
      const pool = selectChineseVoicePool(synth.getVoices());
      const voice = pickVoiceForSpeaker(pool, next.speakerType, next.seatIndex);
      if (voice) utterance.voice = voice;
      // When distinct neural voices are assigned per speaker, soften artificial pitch shift so voices stay natural
      utterance.pitch = pool.length >= 2 ? Number((1 + (profile.pitch - 1) * 0.45).toFixed(2)) : profile.pitch;
      utterance.rate = Math.min(2, Number((profile.rate * playbackRateRef.current).toFixed(2)));

      currentItemRef.current = next;
      activeUtteranceRef.current = utterance;
      isPlayingRef.current = true;
      setSpeakingTurnId(next.turnId);

      const handleFinish = () => {
        if (gen !== playGenRef.current) return;
        currentItemRef.current = null;
        activeUtteranceRef.current = null;
        isPlayingRef.current = false;
        setSpeakingTurnId(null);
        pumpQueueRef.current();
      };
      utterance.onend = handleFinish;
      utterance.onerror = handleFinish;

      synth.speak(utterance);
    };
  }, []);

  const stop = useCallback(() => {
    clearCancelResumeTimer();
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
  }, [clearCancelResumeTimer]);

  const enqueue = useCallback((item: VoiceQueueItem) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    queueRef.current.push(item);
    setQueuedCount(queueRef.current.length);
    pumpQueueRef.current();
  }, []);

  const speakNow = useCallback(
    (item: VoiceQueueItem) => {
      stop();
      queueRef.current.push(item);
      setQueuedCount(queueRef.current.length);
      schedulePumpAfterCancel(playGenRef.current);
    },
    [stop, schedulePumpAfterCancel]
  );

  const playAll = useCallback(
    (items: VoiceQueueItem[]) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || items.length === 0) {
        return;
      }
      stop();
      queueRef.current.push(...items);
      setQueuedCount(queueRef.current.length);
      schedulePumpAfterCancel(playGenRef.current);
    },
    [stop, schedulePumpAfterCancel]
  );

  const skipNext = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    clearCancelResumeTimer();
    const gen = ++playGenRef.current;
    currentItemRef.current = null;
    activeUtteranceRef.current = null;
    isPlayingRef.current = false;
    window.speechSynthesis.cancel();
    schedulePumpAfterCancel(gen);
  }, [clearCancelResumeTimer, schedulePumpAfterCancel]);

  const cyclePlaybackRate = useCallback(() => {
    const nextRate: PlaybackSpeed =
      playbackRateRef.current === 1 ? 1.25 : playbackRateRef.current === 1.25 ? 1.5 : 1;
    playbackRateRef.current = nextRate;
    setPlaybackRate(nextRate);
    // Apply speed immediately if an utterance is currently speaking, preserving remaining queue
    if (
      isPlayingRef.current &&
      currentItemRef.current &&
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      clearCancelResumeTimer();
      const activeItem = currentItemRef.current;
      queueRef.current.unshift(activeItem);
      const gen = ++playGenRef.current;
      currentItemRef.current = null;
      activeUtteranceRef.current = null;
      isPlayingRef.current = false;
      window.speechSynthesis.cancel();
      schedulePumpAfterCancel(gen);
    }
  }, [clearCancelResumeTimer, schedulePumpAfterCancel]);

  const toggleVoiceMode = useCallback(() => {
    const next = !voiceModeRef.current;
    voiceModeRef.current = next;
    setVoiceMode(next);
    if (!next) {
      stop();
    }
  }, [stop]);

  useEffect(() => {
    return () => {
      clearCancelResumeTimer();
      playGenRef.current += 1;
      currentItemRef.current = null;
      activeUtteranceRef.current = null;
      queueRef.current = [];
      isPlayingRef.current = false;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [clearCancelResumeTimer]);

  return {
    supported: supported && hasChineseVoice,
    distinctVoiceCount,
    voiceMode,
    speakingTurnId,
    playbackRate,
    queuedCount,
    toggleVoiceMode,
    cyclePlaybackRate,
    enqueue,
    speakNow,
    playAll,
    skipNext,
    stop,
  };
}
