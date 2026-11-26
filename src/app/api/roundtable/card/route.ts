import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { generateDecisionCard } from "@/lib/roundtable/pipeline";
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
    };

    if (!body.breakdown || !Array.isArray(body.seats) || body.seats.length === 0) {
      return NextResponse.json({ error: "请先完成一轮圆桌讨论后再生成决策卡。" }, { status: 400 });
    }

    const result = await generateDecisionCard({
      breakdown: body.breakdown,
      seats: body.seats.slice(0, 6),
      history: (body.history ?? []).slice(-30),
      includeZhida: Boolean(body.includeZhida),
      leaning: body.leaning,
      resonatedPoints: Array.isArray(body.resonatedPoints) ? body.resonatedPoints.slice(0, 6) : [],
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/card] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "生成决策卡失败，请稍后重试。" }, { status: 500 });
  }
}
