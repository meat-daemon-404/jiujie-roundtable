"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const CITATION_STRIP = /\[(?:来源|SRC):[A-Za-z0-9_-]+\]/g;

interface VoiceProfile {
  pitch: number;
  rate: number;
}

const HOST_VOICE: VoiceProfile = { pitch: 1.08, rate: 1.04 };
const SEAT_VOICES: VoiceProfile[] = [
  { pitch: 0.94, rate: 1.02 }, // Seat 0: calm, grounded
  { pitch: 1.14, rate: 1.08 }, // Seat 1: sharp, energetic
  { pitch: 0.86, rate: 0.98 }, // Seat 2: reflective, cautious
  { pitch: 1.04, rate: 1.06 }, // Seat 3: analytical
];

export type PlaybackSpeed = 1 | 1.25 | 1.5;

export interface VoiceQueueItem {
  turnId: string;
  speakerType: "host" | "seat";
  seatIndex?: number;
  text: string;
}

function pickChineseVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const voices = synth.getVoices();
  if (!voices.length) return null;
  const zhVoices = voices.filter((v) => /zh|cmn|chinese/i.test(v.lang));
  if (!zhVoices.length) return null;
  return (
    zhVoices.find((v) => /natural|xiaoxiao|yunxi|google|tingting/i.test(v.name)) ?? zhVoices[0]
  );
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
      setHasChineseVoice(Boolean(pickChineseVoice(synth)));
    };
    check();
    synth.addEventListener?.("voiceschanged", check);
    return () => synth.removeEventListener?.("voiceschanged", check);
  }, [supported]);

  const queueRef = useRef<VoiceQueueItem[]>([]);
  const isPlayingRef = useRef(false);
  const playGenRef = useRef(0);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const pumpQueueRef = useRef<() => void>(() => {});

  useEffect(() => {
    pumpQueueRef.current = () => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (isPlayingRef.current) return;

      const next = queueRef.current.shift();
      setQueuedCount(queueRef.current.length);
      if (!next) {
        activeUtteranceRef.current = null;
        setSpeakingTurnId(null);
        return;
      }

      const cleanText = next.text.replace(CITATION_STRIP, "").replace(/\s+/g, " ").trim();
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
      utterance.pitch = profile.pitch;
      utterance.rate = Math.min(2, Number((profile.rate * playbackRateRef.current).toFixed(2)));

      const voice = pickChineseVoice(synth);
      if (voice) utterance.voice = voice;

      activeUtteranceRef.current = utterance;
      isPlayingRef.current = true;
      setSpeakingTurnId(next.turnId);

      const handleFinish = () => {
        if (gen !== playGenRef.current) return;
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
    playGenRef.current += 1;
    activeUtteranceRef.current = null;
    queueRef.current = [];
    isPlayingRef.current = false;
    setQueuedCount(0);
    setSpeakingTurnId(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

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
      pumpQueueRef.current();
    },
    [stop]
  );

  const playAll = useCallback(
    (items: VoiceQueueItem[]) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || items.length === 0) {
        return;
      }
      stop();
      queueRef.current.push(...items);
      setQueuedCount(queueRef.current.length);
      pumpQueueRef.current();
    },
    [stop]
  );

  const skipNext = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    playGenRef.current += 1;
    activeUtteranceRef.current = null;
    isPlayingRef.current = false;
    window.speechSynthesis.cancel();
    pumpQueueRef.current();
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((prev) => (prev === 1 ? 1.25 : prev === 1.25 ? 1.5 : 1));
  }, []);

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
      playGenRef.current += 1;
      activeUtteranceRef.current = null;
      queueRef.current = [];
      isPlayingRef.current = false;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    supported: supported && hasChineseVoice,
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
