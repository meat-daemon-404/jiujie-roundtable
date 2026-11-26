import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { generateRoundtableTurns, streamRoundtableTurns } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafety } from "@/lib/roundtable/safety";
import {
  hasOnlyValidZhihuUrls,
  verifyRoundtableSeatsSignature,
} from "@/lib/roundtable/seat-token";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";

export async function POST(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "turn", 40, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `发言请求过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  try {
    const body = (await request.json()) as {
      breakdown?: DilemmaBreakdown;
      seats?: RoundtableSeat[];
      history?: RoundtableTurn[];
      userMessage?: string;
      userContext?: string;
      targetSeatId?: string;
      roundIndex?: number;
      mode?: "normal" | "clash";
      leaning?: UserLeaningSnapshot;
      seatSignature?: string;
      openingSeatCount?: number;
      stream?: boolean;
    };

    if (!body.breakdown || !Array.isArray(body.seats) || body.seats.length === 0) {
      return NextResponse.json({ error: "圆桌尚未落座，请先召集过来人。" }, { status: 400 });
    }

    const boundedSeats = body.seats.slice(0, 6);
    if (!hasOnlyValidZhihuUrls(boundedSeats)) {
      return NextResponse.json({ error: "席位引用出处校验未通过（仅允许合法知乎链接）。" }, { status: 400 });
    }
    if (!body.seatSignature || !verifyRoundtableSeatsSignature(boundedSeats, body.seatSignature)) {
      return NextResponse.json({ error: "席位签名缺失或校验失败，请重新召集圆桌。" }, { status: 403 });
    }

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
    const safetyTarget = [cleanUserMessage, cleanUserContext].filter(Boolean).join("\n");
    if (safetyTarget) {
      const safety = checkDilemmaSafety(safetyTarget);
      if (!safety.safe) {
        if (!wantsStream) {
          return NextResponse.json({ safe: false, safety, turns: [], mode: "heuristic" });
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
        return new Response(safeStream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          },
        });
      }
    }

    const params = {
      breakdown: body.breakdown,
      seats: body.seats.slice(0, 6),
      history: (body.history ?? []).slice(-30),
      userMessage: cleanUserMessage,
      userContext: cleanUserContext,
      targetSeatId: body.targetSeatId || undefined,
      roundIndex: Math.max(0, Math.min(20, Number(body.roundIndex) || 0)),
      mode: body.mode === "clash" ? ("clash" as const) : ("normal" as const),
      leaning: body.leaning,
      openingSeatCount:
        body.openingSeatCount === 4 ? 4 : body.openingSeatCount === 2 ? 2 : undefined,
    };

    if (!wantsStream) {
      const result = await generateRoundtableTurns(params);
      return NextResponse.json(result);
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const event of streamRoundtableTurns({
            ...params,
            signal: request.signal,
          })) {
            if (request.signal.aborted) break;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
        } catch (err) {
          if (!request.signal.aborted) {
            const message = err instanceof Error ? err.message : "流式生成异常";
            try {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ type: "error", message })}\n\n`)
              );
            } catch {
              // Ignore if client already disconnected
            }
          }
        } finally {
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    console.error("[/api/roundtable/turn] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "圆桌发言生成失败，请稍后重试。" }, { status: 500 });
  }
}
