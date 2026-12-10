"use client";

import type { Dispatch, MutableRefObject } from "react";
import type { RoundtableStreamEvent } from "./pipeline";
import type { OpenStreamEvent } from "./pipeline/open";
import type { RoundtableAction } from "./roundtable-reducer";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  RoundtableSeat,
  RoundtableTurn,
  SourceReference,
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
  toneMode?: "calm" | "warm_night";
}

export interface TurnStreamResult {
  turns: RoundtableTurn[];
  aborted: boolean;
  safetyBlocked: boolean;
}

export interface OpenStreamPayload {
  rawInput: string;
  questionUrl?: string;
  preferredTopicKind?: "personal_choice" | "public_debate";
  followUpNote?: string;
  preferPresetId?: string;
  toneMode?: "calm" | "warm_night";
}

export interface OpenBreakdownReadyPayload {
  breakdown: DilemmaBreakdown;
  mode: "llm" | "heuristic" | "preset";
  edgeCache: string;
}

export interface OpenSeatsReadyPayload {
  seats: RoundtableSeat[];
  sources: SourceReference[];
  seatSignature: string;
  evidenceAudit: EvidenceAudit;
  mode: string;
  degraded: boolean;
  degradedReason?: string;
  fallbackTopicMismatch?: boolean;
}

export interface OpenStreamResult {
  turns: RoundtableTurn[];
  breakdown: DilemmaBreakdown | null;
  seats: RoundtableSeat[];
  aborted: boolean;
  safetyBlocked: boolean;
  fallbackRequired?: boolean;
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

export interface ConsumeOpenStreamDeps extends ConsumeTurnStreamDeps {
  onBreakdownReady?: (event: OpenBreakdownReadyPayload) => boolean | void;
  onSeatsReady?: (event: OpenSeatsReadyPayload) => RoundtableSeat[] | void;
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
const FRAME_BUDGET_MS = 32;

function createStreamBufferController(params: {
  initialTurns: RoundtableTurn[];
  expectedEpoch: number;
  controller: AbortController;
  sessionEpochRef: MutableRefObject<number>;
  dispatch: Dispatch<RoundtableAction>;
}) {
  const { expectedEpoch, controller, sessionEpochRef, dispatch } = params;
  let workingTurns = [...params.initialTurns];
  const pendingDeltas = new Map<string, string>();
  let flushRafId: number | null = null;
  let flushTimerId: ReturnType<typeof setTimeout> | null = null;
  let lastFlushTs = 0;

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

  const flushPendingDeltas = (dispatchUpdate = true, forceOnAbort = false) => {
    cancelScheduledFlush();
    if (pendingDeltas.size === 0) return;
    if (expectedEpoch !== sessionEpochRef.current || (!forceOnAbort && controller.signal.aborted)) {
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
      const delay = isHidden ? FRAME_BUDGET_MS : Math.max(16, FRAME_BUDGET_MS - elapsed);
      flushTimerId = setTimeout(() => {
        flushTimerId = null;
        const currentlyHidden = typeof document !== "undefined" && document.hidden;
        if (!currentlyHidden && typeof requestAnimationFrame === "function") {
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

  // Switch queued RAF over to 32ms setTimeout immediately when tab goes hidden so background streams never freeze
  const onVisibilityChange = () => {
    if (typeof document !== "undefined" && document.hidden && flushRafId !== null) {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(flushRafId);
      }
      flushRafId = null;
      if (flushTimerId === null && pendingDeltas.size > 0) {
        flushTimerId = setTimeout(() => {
          flushTimerId = null;
          flushPendingDeltas(true);
        }, FRAME_BUDGET_MS);
      }
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  return {
    getTurns: () => workingTurns,
    setTurns: (next: RoundtableTurn[]) => {
      workingTurns = next;
    },
    pushDelta: (turnId: string, delta: string) => {
      pendingDeltas.set(turnId, (pendingDeltas.get(turnId) ?? "") + delta);
      scheduleDeltaFlush();
    },
    flushPendingDeltas,
    cleanup: () => {
      cancelScheduledFlush();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    },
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

  let aborted = false;
  let safetyBlocked = false;
  let sawDone = false;
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let totalTimer: ReturnType<typeof setTimeout> | null = null;

  const buf = createStreamBufferController({
    initialTurns: baseTurns,
    expectedEpoch,
    controller,
    sessionEpochRef,
    dispatch,
  });

  const clearTimers = () => {
    buf.cleanup();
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
      buf.flushPendingDeltas(true);
      dispatch({
        type: "STREAM_TURN_PREPARING",
        seatId: event.seatId,
        speakerName: event.speakerName,
      });
    } else if (event.type === "turn_start") {
      buf.flushPendingDeltas(false);
      deps.onAssistantTurn?.();
      const placeholder: RoundtableTurn = {
        turnId: event.turnId,
        speakerType: event.speakerType,
        seatId: event.seatId,
        speakerName: event.speakerName,
        content: "",
        citedSourceIds: [],
      };
      const next = [...buf.getTurns(), placeholder];
      buf.setTurns(next);
      dispatch({ type: "STREAM_TURN_START", turn: placeholder, turns: next });
    } else if (event.type === "turn_delta") {
      buf.pushDelta(event.turnId, event.delta);
    } else if (event.type === "turn_done") {
      buf.flushPendingDeltas(false);
      const next = buf
        .getTurns()
        .map((item) => (item.turnId === event.turn.turnId ? event.turn : item));
      buf.setTurns(next);
      dispatch({
        type: "PATCH",
        patch: {
          turns: next,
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
      buf.flushPendingDeltas(false);
      voiceStop();
      safetyBlocked = true;
      sawDone = true;
      dispatch({ type: "STREAM_SAFETY_BLOCK", safety: event.safety });
      return true;
    } else if (event.type === "done") {
      buf.flushPendingDeltas(true);
      sawDone = true;
      dispatch({ type: "STREAM_END" });
      return true;
    } else if (event.type === "error") {
      buf.flushPendingDeltas(true);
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
        toneMode: payload.toneMode,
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
            return { turns: buf.getTurns(), aborted, safetyBlocked };
          }
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        processEventChunk(buffer);
      }
      buf.flushPendingDeltas(true);
      if (!sawDone && !aborted && !safetyBlocked && expectedEpoch === sessionEpochRef.current) {
        throw new Error(
          buf.getTurns().length > baseTurns.length
            ? "圆桌发言连接提前中断，已保留已收到的发言，可点击继续或重试。"
            : "圆桌连接意外中断，未收到新发言，请点击重试。"
        );
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch (err) {
    // Always flush any buffered tail tokens received before timeout or manual interrupt
    buf.flushPendingDeltas(true, true);
    if (timedOut) {
      throw new Error("圆桌发言响应超时，请点击重试。");
    }
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      controller.signal.aborted
    ) {
      aborted = true;
      return { turns: buf.getTurns(), aborted: true, safetyBlocked };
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
  return { turns: buf.getTurns(), aborted, safetyBlocked };
}

/**
 * Consumes the fused single-stream SSE DAG (`POST /api/roundtable/open`):
 * `breakdown_ready` -> `seats_ready` -> `turn_*` -> `done`.
 * Returns `{ fallbackRequired: true }` on 404/405 or pre-stream network errors so the
 * caller can fall back cleanly to legacy `/analyze -> /convene -> /turn`.
 */
export async function executeRoundtableOpenStream(
  payload: OpenStreamPayload,
  expectedEpoch: number,
  deps: ConsumeOpenStreamDeps
): Promise<OpenStreamResult> {
  const {
    dispatch,
    sessionEpochRef,
    streamAbortRef,
    voiceModeRef,
    voiceEnqueue,
    voiceStop,
    onBreakdownReady,
    onSeatsReady,
  } = deps;

  streamAbortRef.current?.abort();
  const controller = new AbortController();
  streamAbortRef.current = controller;

  let latestBreakdown: DilemmaBreakdown | null = null;
  let latestSeats: RoundtableSeat[] = [];
  let aborted = false;
  let safetyBlocked = false;
  let sawDone = false;
  let sawAnyEvent = false;
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let totalTimer: ReturnType<typeof setTimeout> | null = null;

  const buf = createStreamBufferController({
    initialTurns: [],
    expectedEpoch,
    controller,
    sessionEpochRef,
    dispatch,
  });

  const clearTimers = () => {
    buf.cleanup();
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

  const processOpenEventChunk = (chunk: string): boolean => {
    const line = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith("data:"));
    if (!line) return false;
    let event: OpenStreamEvent;
    try {
      event = JSON.parse(line.slice(5).trim()) as OpenStreamEvent;
    } catch {
      return false;
    }
    if (expectedEpoch !== sessionEpochRef.current || controller.signal.aborted) {
      aborted = true;
      return true;
    }
    sawAnyEvent = true;

    if (event.type === "breakdown_ready") {
      latestBreakdown = event.breakdown;
      const shouldContinue = onBreakdownReady?.({
        breakdown: event.breakdown,
        mode: event.mode,
        edgeCache: event.edgeCache,
      });
      if (shouldContinue === false) {
        aborted = true;
        sawDone = true;
        controller.abort();
        return true;
      }
    } else if (event.type === "seats_ready") {
      const enriched = onSeatsReady?.({
        seats: event.seats,
        sources: event.sources,
        seatSignature: event.seatSignature,
        evidenceAudit: event.evidenceAudit,
        mode: event.mode,
        degraded: event.degraded,
        degradedReason: event.degradedReason,
        fallbackTopicMismatch: event.fallbackTopicMismatch,
      });
      latestSeats = Array.isArray(enriched) ? enriched : event.seats;
      dispatch({ type: "PATCH", patch: { pendingStream: true } });
    } else if (event.type === "turn_preparing") {
      buf.flushPendingDeltas(true);
      dispatch({
        type: "STREAM_TURN_PREPARING",
        seatId: event.seatId,
        speakerName: event.speakerName,
      });
    } else if (event.type === "turn_start") {
      buf.flushPendingDeltas(false);
      deps.onAssistantTurn?.();
      const placeholder: RoundtableTurn = {
        turnId: event.turnId,
        speakerType: event.speakerType,
        seatId: event.seatId,
        speakerName: event.speakerName,
        content: "",
        citedSourceIds: [],
      };
      const next = [...buf.getTurns(), placeholder];
      buf.setTurns(next);
      dispatch({ type: "STREAM_TURN_START", turn: placeholder, turns: next });
    } else if (event.type === "turn_delta") {
      buf.pushDelta(event.turnId, event.delta);
    } else if (event.type === "turn_done") {
      buf.flushPendingDeltas(false);
      const next = buf
        .getTurns()
        .map((item) => (item.turnId === event.turn.turnId ? event.turn : item));
      buf.setTurns(next);
      dispatch({
        type: "PATCH",
        patch: {
          turns: next,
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
          ? latestSeats.findIndex((s) => s.seatId === event.turn.seatId)
          : -1;
        voiceEnqueue({
          turnId: event.turn.turnId,
          speakerType: event.turn.speakerType,
          seatIndex: sIdx >= 0 ? sIdx : undefined,
          text: event.turn.content,
        });
      }
    } else if (event.type === "safety_block") {
      buf.flushPendingDeltas(false);
      voiceStop();
      safetyBlocked = true;
      sawDone = true;
      dispatch({ type: "STREAM_SAFETY_BLOCK", safety: event.safety });
      dispatch({ type: "PATCH", patch: { loadingText: null, isConvening: false } });
      return true;
    } else if (event.type === "done") {
      buf.flushPendingDeltas(true);
      sawDone = true;
      dispatch({ type: "STREAM_END" });
      return true;
    } else if (event.type === "error") {
      buf.flushPendingDeltas(true);
      throw new Error(event.message);
    }
    return false;
  };

  try {
    let resp: Response;
    try {
      resp = await fetch("/api/roundtable/open", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          rawInput: payload.rawInput,
          questionUrl: payload.questionUrl,
          preferredTopicKind: payload.preferredTopicKind,
          followUpNote: payload.followUpNote || undefined,
          preferPresetId: payload.preferPresetId,
          toneMode: payload.toneMode,
        }),
        signal: controller.signal,
      });
    } catch (networkErr) {
      if (
        timedOut ||
        controller.signal.aborted ||
        expectedEpoch !== sessionEpochRef.current
      ) {
        throw networkErr;
      }
      // Pre-stream network error -> transparently fall back to legacy /analyze -> /convene -> /turn
      return {
        turns: [],
        breakdown: null,
        seats: [],
        aborted: false,
        safetyBlocked: false,
        fallbackRequired: true,
      };
    }

    if (resp.status === 404 || resp.status === 405) {
      return {
        turns: [],
        breakdown: null,
        seats: [],
        aborted: false,
        safetyBlocked: false,
        fallbackRequired: true,
      };
    }

    if (!resp.ok || !resp.body) {
      const err = (await resp.json().catch(() => ({ error: "开桌失败" }))) as {
        error?: string;
      };
      throw new Error(err.error || "开桌失败");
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
          if (processOpenEventChunk(chunk)) {
            return {
              turns: buf.getTurns(),
              breakdown: latestBreakdown,
              seats: latestSeats,
              aborted,
              safetyBlocked,
            };
          }
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        processOpenEventChunk(buffer);
      }
      buf.flushPendingDeltas(true);
      if (!sawDone && !aborted && !safetyBlocked && expectedEpoch === sessionEpochRef.current) {
        if (!sawAnyEvent) {
          return {
            turns: [],
            breakdown: null,
            seats: [],
            aborted: false,
            safetyBlocked: false,
            fallbackRequired: true,
          };
        }
        throw new Error(
          buf.getTurns().length > 0
            ? "圆桌开场连接提前中断，已保留已收到的发言，可点击继续或重试。"
            : "圆桌开场连接意外中断，请点击重试。"
        );
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch (err) {
    buf.flushPendingDeltas(true, true);
    if (timedOut) {
      throw new Error("圆桌开场响应超时，请点击重试或选择预置议题秒开。");
    }
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      controller.signal.aborted
    ) {
      aborted = true;
      return {
        turns: buf.getTurns(),
        breakdown: latestBreakdown,
        seats: latestSeats,
        aborted: true,
        safetyBlocked,
      };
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

  return {
    turns: buf.getTurns(),
    breakdown: latestBreakdown,
    seats: latestSeats,
    aborted,
    safetyBlocked,
  };
}
