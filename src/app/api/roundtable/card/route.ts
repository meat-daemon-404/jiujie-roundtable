import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { generateDecisionCard } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafety } from "@/lib/roundtable/safety";
import {
  hasOnlyValidZhihuUrls,
  verifyRoundtableSeatsSignature,
} from "@/lib/roundtable/seat-token";
import type {
  DilemmaBreakdown,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";

export async function POST(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "card", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `生成决策卡过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  try {
    const body = (await request.json()) as {
      breakdown?: DilemmaBreakdown;
      seats?: RoundtableSeat[];
      history?: RoundtableTurn[];
      includeZhida?: boolean;
      leaning?: UserLeaningSnapshot;
      resonatedPoints?: ResonatedPoint[];
      userContext?: string;
      seatSignature?: string;
    };

    if (!body.breakdown || !Array.isArray(body.seats) || body.seats.length === 0) {
      return NextResponse.json({ error: "请先完成一轮圆桌讨论后再生成决策卡。" }, { status: 400 });
    }

    const boundedSeats = body.seats.slice(0, 6);
    if (!hasOnlyValidZhihuUrls(boundedSeats)) {
      return NextResponse.json({ error: "决策卡来源校验未通过（仅允许合法知乎链接）。" }, { status: 400 });
    }
    if (!body.seatSignature || !verifyRoundtableSeatsSignature(boundedSeats, body.seatSignature)) {
      return NextResponse.json({ error: "席位签名缺失或校验失败，请重新召集圆桌。" }, { status: 403 });
    }

    const cleanUserContext =
      typeof body.userContext === "string"
        ? body.userContext.trim().slice(0, 400) || undefined
        : undefined;

    if (cleanUserContext) {
      const safety = checkDilemmaSafety(cleanUserContext);
      if (!safety.safe) {
        return NextResponse.json(
          { error: safety.guidance || "当前内容触发安全保护提醒，请优先寻求专业支持。", safety },
          { status: 400 }
        );
      }
    }

    const result = await generateDecisionCard({
      breakdown: body.breakdown,
      seats: body.seats.slice(0, 6),
      history: (body.history ?? []).slice(-30),
      includeZhida: Boolean(body.includeZhida),
      leaning: body.leaning,
      resonatedPoints: Array.isArray(body.resonatedPoints) ? body.resonatedPoints.slice(0, 6) : [],
      userContext: cleanUserContext,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/card] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "生成决策卡失败，请稍后重试。" }, { status: 500 });
  }
}
