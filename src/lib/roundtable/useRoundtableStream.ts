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
 * Builds the authenticated request body:
 * - Static preset -> sends `presetId` only (0ms fast-path, ~95% smaller payload)
 * - Live server session -> sends `sessionId` together with HMAC-signed `seats` + `seatSignature`
 *   so multi-isolate runtimes (Cloudflare Workers) seamlessly fall through to stateless HMAC
 *   verification on cross-isolate RAM misses on the very first request with zero 403 drops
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
      if (auth.seatSignature && auth.seats.length > 0) {
        return {
          sessionId: auth.sessionId,
          seats: auth.seats,
          seatSignature: auth.seatSignature,
        };
      }
      return { sessionId: auth.sessionId };
    }
  }
  return {
    seats: auth.seats,
    seatSignature: auth.seatSignature,
  };
}

const STREAM_IDLE_TIMEOUT_MS = 45_000;
const STREAM_TOTAL_TIMEOUT_MS = 120_000;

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
  let sawDone = false;
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let totalTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingDeltas = new Map<string, string>();
  let flushRafId: number | null = null;
  let flushTimerId: ReturnType<typeof setTimeout> | null = null;
  let lastFlushTs = 0;
  const FRAME_BUDGET_MS = 32;

  const cancelScheduledFlush = () => {
    if (flushRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(flushRafId);
      flushRafId = null;
    }
    if (flushTimerId !== null) {
      clearTimeout(flushTimerId);
      flushTimerId = null;
    }
  };

  const flushPendingDeltas = (dispatchUpdate = true) => {
    cancelScheduledFlush();
    if (pendingDeltas.size === 0) return;
    if (expectedEpoch !== sessionEpochRef.current || controller.signal.aborted) {
      pendingDeltas.clear();
      return;
    }
    workingTurns = workingTurns.map((item) => {
      const buffered = pendingDeltas.get(item.turnId);
      return buffered ? { ...item, content: item.content + buffered } : item;
    });
    pendingDeltas.clear();
    lastFlushTs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (dispatchUpdate) {
      dispatch({ type: "STREAM_TURNS_UPDATE", turns: workingTurns });
    }
  };

  const scheduleDeltaFlush = () => {
    if (flushRafId !== null || flushTimerId !== null) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const elapsed = now - lastFlushTs;
    const isHidden = typeof document !== "undefined" && document.hidden;
    if (!isHidden && typeof requestAnimationFrame === "function" && elapsed >= FRAME_BUDGET_MS) {
      flushRafId = requestAnimationFrame(() => {
        flushRafId = null;
        flushPendingDeltas(true);
      });
    } else {
      const delay = isHidden ? 64 : Math.max(16, FRAME_BUDGET_MS - elapsed);
      flushTimerId = setTimeout(() => {
        flushTimerId = null;
        if (!isHidden && typeof requestAnimationFrame === "function") {
          flushRafId = requestAnimationFrame(() => {
            flushRafId = null;
            flushPendingDeltas(true);
          });
        } else {
          flushPendingDeltas(true);
        }
      }, delay);
    }
  };

  const clearTimers = () => {
    cancelScheduledFlush();
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (totalTimer !== null) {
      clearTimeout(totalTimer);
      totalTimer = null;
    }
  };

  const resetIdleTimer = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STREAM_IDLE_TIMEOUT_MS);
  };

  totalTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, STREAM_TOTAL_TIMEOUT_MS);
  resetIdleTimer();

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
      flushPendingDeltas(true);
      dispatch({
        type: "STREAM_TURN_PREPARING",
        seatId: event.seatId,
        speakerName: event.speakerName,
      });
    } else if (event.type === "turn_start") {
      flushPendingDeltas(false);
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
      pendingDeltas.set(event.turnId, (pendingDeltas.get(event.turnId) ?? "") + event.delta);
      scheduleDeltaFlush();
    } else if (event.type === "turn_done") {
      flushPendingDeltas(false);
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
      flushPendingDeltas(false);
      voiceStop();
      safetyBlocked = true;
      sawDone = true;
      dispatch({ type: "STREAM_SAFETY_BLOCK", safety: event.safety });
      return true;
    } else if (event.type === "done") {
      flushPendingDeltas(true);
      sawDone = true;
      dispatch({ type: "STREAM_END" });
      return true;
    } else if (event.type === "error") {
      flushPendingDeltas(true);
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
        resetIdleTimer();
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
      flushPendingDeltas(true);
      if (!sawDone && !aborted && !safetyBlocked && expectedEpoch === sessionEpochRef.current) {
        throw new Error(
          workingTurns.length > baseTurns.length
            ? "圆桌发言连接提前中断，已保留已收到的发言，可点击继续或重试。"
            : "圆桌连接意外中断，未收到新发言，请点击重试。"
        );
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch (err) {
    if (timedOut) {
      throw new Error("圆桌发言响应超时，请点击重试。");
    }
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      controller.signal.aborted
    ) {
      aborted = true;
      return { turns: workingTurns, aborted: true, safetyBlocked };
    }
    throw err;
  } finally {
    clearTimers();
    if (streamAbortRef.current === controller) {
      streamAbortRef.current = null;
      if (expectedEpoch === sessionEpochRef.current) {
        dispatch({ type: "STREAM_END" });
      }
    }
  }
  return { turns: workingTurns, aborted, safetyBlocked };
}
