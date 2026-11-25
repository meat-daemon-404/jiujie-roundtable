import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { generateRoundtableTurns, streamRoundtableTurns } from "@/lib/roundtable/pipeline";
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
      targetSeatId?: string;
      roundIndex?: number;
      mode?: "normal" | "clash";
      leaning?: UserLeaningSnapshot;
      stream?: boolean;
    };

    if (!body.breakdown || !Array.isArray(body.seats) || body.seats.length === 0) {
      return NextResponse.json({ error: "圆桌尚未落座，请先召集过来人。" }, { status: 400 });
    }

    const wantsStream =
      body.stream !== false &&
      (body.stream === true || (request.headers.get("accept") || "").includes("text/event-stream"));

    const params = {
      breakdown: body.breakdown,
      seats: body.seats,
      history: body.history ?? [],
      userMessage: body.userMessage?.trim() || undefined,
      targetSeatId: body.targetSeatId || undefined,
      roundIndex: body.roundIndex ?? 0,
      mode: body.mode === "clash" ? ("clash" as const) : ("normal" as const),
      leaning: body.leaning,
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
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : "流式生成异常";
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "error", message })}\n\n`)
          );
        } finally {
          controller.close();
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
