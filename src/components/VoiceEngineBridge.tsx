"use client";

import { useEffect, useRef } from "react";
import {
  useRoundtableVoice,
  type PlaybackSpeed,
  type VoiceQueueItem,
  type VoiceTonePreset,
} from "@/lib/roundtable/useRoundtableVoice";

export type VoiceControllerApi = ReturnType<typeof useRoundtableVoice>;

export type PendingVoiceAction =
  | { kind: "toggleVoiceMode" }
  | { kind: "playAll"; items: VoiceQueueItem[] }
  | { kind: "speakNow"; item: VoiceQueueItem }
  | { kind: "setTonePreset"; preset: VoiceTonePreset }
  | { kind: "setSelectedVoiceName"; voiceName: string }
  | { kind: "setPlaybackRate"; rate: PlaybackSpeed }
  | { kind: "cyclePlaybackRate" };

/**
 * Dynamically mounted only on the user's first audio interaction so the 796-line
 * `useRoundtableVoice` hook is never included in the Stage 1 or initial Stage 2 bundles.
 */
export function VoiceEngineBridge({
  initialAction,
  onVoiceUpdate,
}: {
  initialAction: PendingVoiceAction | null;
  onVoiceUpdate: (api: VoiceControllerApi) => void;
}) {
  const voice = useRoundtableVoice();
  const initialDispatchedRef = useRef(false);

  useEffect(() => {
    onVoiceUpdate(voice);
  }, [voice, onVoiceUpdate]);

  useEffect(() => {
    if (initialDispatchedRef.current || !initialAction) return;
    initialDispatchedRef.current = true;
    switch (initialAction.kind) {
      case "toggleVoiceMode":
        voice.toggleVoiceMode();
        break;
      case "playAll":
        voice.playAll(initialAction.items);
        break;
      case "speakNow":
        voice.speakNow(initialAction.item);
        break;
      case "setTonePreset":
        voice.setTonePreset(initialAction.preset);
        break;
      case "setSelectedVoiceName":
        voice.setSelectedVoiceName(initialAction.voiceName);
        break;
      case "setPlaybackRate":
        voice.setPlaybackRate(initialAction.rate);
        break;
      case "cyclePlaybackRate":
        voice.cyclePlaybackRate();
        break;
    }
  }, [initialAction, voice]);

  return null;
}
