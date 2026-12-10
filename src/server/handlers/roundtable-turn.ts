import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizeBreakdownInput,
  sanitizeHistoryInput,
  sanitizeLeaningInput,
} from "@/lib/http/request-guard";
import { generateRoundtableTurns, streamRoundtableTurns } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafetyFields } from "@/lib/roundtable/safety";
import { resolveVerifiedRoundtableSeats } from "@/lib/roundtable/seat-token";
import type { RoundtableSeat } from "@/lib/roundtable/types";
import type { RuntimeContext } from "../runtime";

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

export async function handleTurn(request: Request, rt: RuntimeContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
  const rl = checkRequestRateLimit(request, "turn", 40, 10 * 60 * 1000);
  if (!rl.allowed) {
    return Response.json(
      { error: `发言请求过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = await readJsonWithLimit<{
    breakdown?: unknown;
    seats?: RoundtableSeat[];
    presetId?: unknown;
    sessionId?: unknown;
    history?: unknown;
    userMessage?: unknown;
    userContext?: unknown;
    targetSeatId?: unknown;
    roundIndex?: unknown;
    mode?: unknown;
    shockTitle?: unknown;
    leaning?: unknown;
    seatSignature?: unknown;
    openingSeatCount?: unknown;
    toneMode?: unknown;
    stream?: unknown;
  }>(request, 128 * 1024);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;

  try {
    const sanitizedBreakdown = sanitizeBreakdownInput(body.breakdown);
    if (!sanitizedBreakdown) {
      return Response.json({ error: "圆桌尚未落座，请先召集过来人。" }, { status: 400 });
    }

    const sanitizedHistory = sanitizeHistoryInput(body.history);
    if (!sanitizedHistory.ok) {
      return Response.json({ error: sanitizedHistory.error }, { status: 400 });
    }

    const seatAuth = await resolveVerifiedRoundtableSeats({
      presetId: body.presetId,
      sessionId: body.sessionId,
      seats: body.seats,
      seatSignature: body.seatSignature,
      breakdown: sanitizedBreakdown,
      emptySeatsMessage: "圆桌尚未落座，请先召集过来人。",
      invalidUrlMessage: "席位引用出处校验未通过（仅允许合法知乎链接）。",
      rt,
    });
    if (!seatAuth.ok) {
      return Response.json(
        { error: seatAuth.error, ...(seatAuth.code ? { code: seatAuth.code } : {}) },
        { status: seatAuth.status }
      );
    }
    const boundedSeats = seatAuth.seats;
    const effectiveBreakdown = seatAuth.authoritativeBreakdown ?? sanitizedBreakdown;

    const wantsStream =
      body.stream !== false &&
      (body.stream === true || (request.headers.get("accept") || "").includes("text/event-stream"));

    const cleanUserMessage =
      typeof body.userMessage === "string"
        ? body.userMessage.trim().slice(0, 500) || undefined
        : undefined;
    const cleanUserContext =
      typeof body.userContext === "string"
        ? body.userContext.trim().slice(0, 400) || undefined
        : undefined;
    const cleanShockTitle =
      typeof body.shockTitle === "string"
        ? body.shockTitle.trim().slice(0, 48) || undefined
        : undefined;
    const toneMode: "calm" | "warm_night" | undefined =
      body.toneMode === "warm_night" ? "warm_night" : body.toneMode === "calm" ? "calm" : undefined;

    const sanitizedLeaning = sanitizeLeaningInput(body.leaning);

    const safety = checkDilemmaSafetyFields([
      effectiveBreakdown.rawInput,
      effectiveBreakdown.summary,
      sanitizedBreakdown.rawInput,
      cleanUserMessage,
      cleanUserContext,
      cleanShockTitle,
      sanitizedLeaning?.leftOption,
      sanitizedLeaning?.rightOption,
      ...sanitizedHistory.history.map((h) => h.content),
    ]);
    if (!safety.safe) {
      if (!wantsStream) {
        return Response.json({ safe: false, safety, turns: [], mode: "heuristic" });
      }
      const encoder = new TextEncoder();
      const safeStream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "safety_block", safety })}\n\n`)
          );
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "done", mode: "heuristic" })}\n\n`)
          );
          controller.close();
        },
      });
      return new Response(safeStream, { headers: SSE_HEADERS });
    }

    const resolvedMode: "normal" | "clash" | "shock" =
      body.mode === "clash" ? "clash" : body.mode === "shock" ? "shock" : "normal";

    const params = {
      breakdown: effectiveBreakdown,
      seats: boundedSeats,
      history: sanitizedHistory.history,
      userMessage: cleanUserMessage,
      userContext: cleanUserContext,
      targetSeatId:
        typeof body.targetSeatId === "string" && body.targetSeatId.trim().length > 0
          ? body.targetSeatId.trim().slice(0, 64)
          : undefined,
      roundIndex: Math.floor(Math.max(0, Math.min(20, Number(body.roundIndex) || 0))),
      mode: resolvedMode,
      shockTitle: cleanShockTitle,
      leaning: sanitizedLeaning,
      openingSeatCount:
        body.openingSeatCount === 4
          ? (4 as const)
          : body.openingSeatCount === 2
            ? (2 as const)
            : undefined,
      toneMode,
      rt,
    };

    if (!wantsStream) {
      const result = await generateRoundtableTurns({ ...params, signal: request.signal });
      return Response.json(result);
    }

    const encoder = new TextEncoder();
    const streamAbort = new AbortController();
    const handleRequestAbort = () => {
      streamAbort.abort();
    };
    if (request.signal.aborted) {
      streamAbort.abort();
    } else {
      request.signal.addEventListener("abort", handleRequestAbort, { once: true });
    }

    const SSE_KEEPALIVE_INTERVAL_MS = 10_000;
    const keepaliveFrame = encoder.encode(": keepalive\n\n");
    let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
    const clearKeepalive = () => {
      if (keepaliveTimer !== null) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    };

    const stream = new ReadableStream({
      async start(controller) {
        keepaliveTimer = setInterval(() => {
          if (streamAbort.signal.aborted) {
            clearKeepalive();
            return;
          }
          try {
            controller.enqueue(keepaliveFrame);
          } catch {
            clearKeepalive();
          }
        }, SSE_KEEPALIVE_INTERVAL_MS);

        try {
          for await (const event of streamRoundtableTurns({
            ...params,
            signal: streamAbort.signal,
          })) {
            if (streamAbort.signal.aborted) break;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
        } catch (err) {
          if (!streamAbort.signal.aborted) {
            console.error(
              "[/api/roundtable/turn] stream error:",
              err instanceof Error ? err.message : err
            );
            try {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ type: "error", message: "圆桌发言生成受阻，请点击重试或稍后再试。" })}\n\n`
                )
              );
            } catch {
              // Ignore if client already disconnected
            }
          }
        } finally {
          clearKeepalive();
          streamAbort.abort();
          request.signal.removeEventListener("abort", handleRequestAbort);
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      },
      cancel() {
        clearKeepalive();
        streamAbort.abort();
        request.signal.removeEventListener("abort", handleRequestAbort);
      },
    });

    return new Response(stream, { headers: SSE_HEADERS });
  } catch (err) {
    console.error("[/api/roundtable/turn] error:", err instanceof Error ? err.message : err);
    return Response.json({ error: "圆桌发言生成失败，请稍后重试。" }, { status: 500 });
  }
}
