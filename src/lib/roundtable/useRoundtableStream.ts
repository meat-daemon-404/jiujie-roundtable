"use client";

import type { Dispatch, MutableRefObject } from "react";
import type { RoundtableStreamEvent } from "./pipeline";
import type { RoundtableAction } from "./roundtable-reducer";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "./types";

export interface TurnStreamPayload {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  presetId?: string;
  sessionId?: string;
  seatSignature?: string;
  history: RoundtableTurn[];
  userMessage?: string;
  targetSeatId?: string;
  roundIndex: number;
  mode?: "normal" | "clash" | "shock";
  shockTitle?: string;
  leaning?: UserLeaningSnapshot;
}

export interface TurnStreamResult {
  turns: RoundtableTurn[];
  aborted: boolean;
  safetyBlocked: boolean;
}

export interface ConsumeTurnStreamDeps {
  dispatch: Dispatch<RoundtableAction>;
  sessionEpochRef: MutableRefObject<number>;
  streamAbortRef: MutableRefObject<AbortController | null>;
  userContextRef: MutableRefObject<string>;
  voiceModeRef: MutableRefObject<boolean>;
  voiceEnqueue: (item: {
    turnId: string;
    speakerType: "host" | "seat";
    seatIndex?: number;
    text: string;
  }) => void;
  voiceStop: () => void;
  onAssistantTurn?: () => void;
  onSeatTurnDone?: (turn: RoundtableTurn) => void;
}

/**
 * Builds the smallest authenticated request body:
 * - Static preset -> sends `presetId` only (0ms fast-path, ~95% smaller payload)
 * - Live server session -> sends `sessionId` only (~95% smaller payload)
 * - Fallback (or post-restart retry) -> sends full `seats` + HMAC `seatSignature`
 */
export function buildCompactAuthBody(
  auth: {
    presetId?: string;
    sessionId?: string;
    seats: RoundtableSeat[];
    seatSignature?: string;
  },
  forceStatelessHmac = false
): Record<string, unknown> {
  if (!forceStatelessHmac) {
    if (auth.presetId) {
      return { presetId: auth.presetId };
    }
    if (auth.sessionId) {
      return { sessionId: auth.sessionId };
    }
  }
  return {
    seats: auth.seats,
    seatSignature: auth.seatSignature,
  };
}

/**
 * Streams verified SSE turns from `/api/roundtable/turn`, dispatching live
 * deltas to the FSM reducer and auto-falling back to stateless HMAC if an
 * in-memory `sessionId` expires after a server restart.
 */
export async function executeRoundtableTurnStream(
  payload: TurnStreamPayload,
  baseTurns: RoundtableTurn[],
  expectedEpoch: number,
  deps: ConsumeTurnStreamDeps
): Promise<TurnStreamResult> {
  const {
    dispatch,
    sessionEpochRef,
    streamAbortRef,
    userContextRef,
    voiceModeRef,
    voiceEnqueue,
    voiceStop,
  } = deps;

  streamAbortRef.current?.abort();
  const controller = new AbortController();
  streamAbortRef.current = controller;
  dispatch({ type: "PATCH", patch: { pendingStream: true } });

  let workingTurns = [...baseTurns];
  let aborted = false;
  let safetyBlocked = false;

  const processEventChunk = (chunk: string): boolean => {
    const line = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith("data:"));
    if (!line) return false;
    let event: RoundtableStreamEvent;
    try {
      event = JSON.parse(line.slice(5).trim()) as RoundtableStreamEvent;
    } catch {
      return false;
    }
    if (expectedEpoch !== sessionEpochRef.current || controller.signal.aborted) {
      aborted = true;
      return true;
    }

    if (event.type === "turn_preparing") {
      dispatch({
        type: "STREAM_TURN_PREPARING",
        seatId: event.seatId,
        speakerName: event.speakerName,
      });
    } else if (event.type === "turn_start") {
      deps.onAssistantTurn?.();
      const placeholder: RoundtableTurn = {
        turnId: event.turnId,
        speakerType: event.speakerType,
        seatId: event.seatId,
        speakerName: event.speakerName,
        content: "",
        citedSourceIds: [],
      };
      workingTurns = [...workingTurns, placeholder];
      dispatch({ type: "STREAM_TURN_START", turn: placeholder, turns: workingTurns });
    } else if (event.type === "turn_delta") {
      workingTurns = workingTurns.map((item) =>
        item.turnId === event.turnId ? { ...item, content: item.content + event.delta } : item
      );
      dispatch({ type: "STREAM_TURNS_UPDATE", turns: workingTurns });
    } else if (event.type === "turn_done") {
      workingTurns = workingTurns.map((item) =>
        item.turnId === event.turn.turnId ? event.turn : item
      );
      dispatch({
        type: "PATCH",
        patch: {
          turns: workingTurns,
          streamingTurnId: null,
          preparingSpeaker: null,
          pendingStream: true,
          speakingSpeakerType: null,
          speakingSeatId: null,
        },
      });
      if (event.turn.seatId || event.turn.originSeatId) {
        deps.onSeatTurnDone?.(event.turn);
      }
      if (voiceModeRef.current && event.turn.speakerType !== "user") {
        const sIdx = event.turn.seatId
          ? payload.seats.findIndex((s) => s.seatId === event.turn.seatId)
          : -1;
        voiceEnqueue({
          turnId: event.turn.turnId,
          speakerType: event.turn.speakerType,
          seatIndex: sIdx >= 0 ? sIdx : undefined,
          text: event.turn.content,
        });
      }
    } else if (event.type === "safety_block") {
      voiceStop();
      safetyBlocked = true;
      dispatch({ type: "STREAM_SAFETY_BLOCK", safety: event.safety });
      return true;
    } else if (event.type === "done") {
      dispatch({ type: "STREAM_END" });
      return true;
    } else if (event.type === "error") {
      throw new Error(event.message);
    }
    return false;
  };

  const openStream = (forceStatelessHmac: boolean) =>
    fetch("/api/roundtable/turn", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        breakdown: payload.breakdown,
        ...buildCompactAuthBody(payload, forceStatelessHmac),
        history: payload.history,
        userMessage: payload.userMessage,
        targetSeatId: payload.targetSeatId,
        roundIndex: payload.roundIndex,
        mode: payload.mode,
        shockTitle: payload.shockTitle,
        leaning: payload.leaning,
        userContext: userContextRef.current.trim() || undefined,
        stream: true,
      }),
      signal: controller.signal,
    });

  try {
    let resp = await openStream(false);
    // Seamless post-restart fallback: only retry with stateless HMAC when the server
    // explicitly reports SESSION_EXPIRED (403) — never retry on unrelated 400/validation errors.
    let cachedErrorPayload: { error?: string; code?: string } | null = null;
    if (
      resp.status === 403 &&
      !payload.presetId &&
      payload.sessionId &&
      payload.seatSignature &&
      payload.seats.length > 0
    ) {
      cachedErrorPayload = await resp.json().catch(() => null);
      if (cachedErrorPayload?.code === "SESSION_EXPIRED") {
        cachedErrorPayload = null;
        dispatch({ type: "PATCH", patch: { serverSessionId: undefined } });
        resp = await openStream(true);
      }
    }

    if (!resp.ok || !resp.body) {
      const err =
        cachedErrorPayload ?? (await resp.json().catch(() => ({ error: "发言生成失败" })));
      if (resp.status === 403 && err?.code === "SESSION_EXPIRED") {
        dispatch({ type: "PATCH", patch: { serverSessionId: undefined } });
      }
      throw new Error(err.error || "发言生成失败");
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split(/\r?\n\r?\n/);
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          if (processEventChunk(chunk)) {
            return { turns: workingTurns, aborted, safetyBlocked };
          }
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        processEventChunk(buffer);
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch (err) {
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      controller.signal.aborted
    ) {
      aborted = true;
      return { turns: workingTurns, aborted: true, safetyBlocked };
    }
    throw err;
  } finally {
    if (streamAbortRef.current === controller) {
      streamAbortRef.current = null;
      if (expectedEpoch === sessionEpochRef.current) {
        dispatch({ type: "STREAM_END" });
      }
    }
  }
  return { turns: workingTurns, aborted, safetyBlocked };
}
