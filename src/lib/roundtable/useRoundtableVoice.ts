"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const CITATION_STRIP = /\[(?:来源|SRC):[A-Za-z0-9_-]+\]/g;

interface VoiceProfile {
  pitch: number;
  rate: number;
}

const HOST_VOICE: VoiceProfile = { pitch: 1.08, rate: 1.06 };
const SEAT_VOICES: VoiceProfile[] = [
  { pitch: 0.94, rate: 1.04 }, // Seat 0: calm, grounded
  { pitch: 1.14, rate: 1.1 }, // Seat 1: sharp, energetic
  { pitch: 0.86, rate: 1.0 }, // Seat 2: reflective, cautious
  { pitch: 1.04, rate: 1.08 }, // Seat 3: analytical
];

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
  // Prefer Microsoft Xiaoxiao / Yunxi / Natural / Google 普通话 voices if present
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

  const pumpQueueRef = useRef<() => void>(() => {});

  useEffect(() => {
    pumpQueueRef.current = () => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (isPlayingRef.current) return;

      const next = queueRef.current.shift();
      if (!next) {
        setSpeakingTurnId(null);
        return;
      }

      const cleanText = next.text.replace(CITATION_STRIP, "").replace(/\s+/g, " ").trim();
      if (!cleanText) {
        pumpQueueRef.current();
        return;
      }

      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = "zh-CN";

      const profile =
        next.speakerType === "host"
          ? HOST_VOICE
          : SEAT_VOICES[(next.seatIndex ?? 0) % SEAT_VOICES.length];
      utterance.pitch = profile.pitch;
      utterance.rate = profile.rate;

      const voice = pickChineseVoice(synth);
      if (voice) utterance.voice = voice;

      isPlayingRef.current = true;
      setSpeakingTurnId(next.turnId);

      utterance.onend = () => {
        isPlayingRef.current = false;
        setSpeakingTurnId(null);
        pumpQueueRef.current();
      };
      utterance.onerror = () => {
        isPlayingRef.current = false;
        setSpeakingTurnId(null);
        pumpQueueRef.current();
      };

      synth.speak(utterance);
    };
  }, []);

  const stop = useCallback(() => {
    queueRef.current = [];
    isPlayingRef.current = false;
    setSpeakingTurnId(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const enqueue = useCallback((item: VoiceQueueItem) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    queueRef.current.push(item);
    pumpQueueRef.current();
  }, []);

  const speakNow = useCallback(
    (item: VoiceQueueItem) => {
      stop();
      queueRef.current.push(item);
      pumpQueueRef.current();
    },
    [stop]
  );

  const toggleVoiceMode = useCallback(() => {
    setVoiceMode((prev) => {
      const next = !prev;
      if (!next) stop();
      return next;
    });
  }, [stop]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    supported: supported && hasChineseVoice,
    voiceMode,
    speakingTurnId,
    toggleVoiceMode,
    enqueue,
    speakNow,
    stop,
  };
}
