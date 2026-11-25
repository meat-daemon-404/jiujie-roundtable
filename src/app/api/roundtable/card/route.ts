import { connection, NextResponse } from "next/server";
import { generateDecisionCard } from "@/lib/roundtable/pipeline";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";

export async function POST(request: Request) {
  await connection();
  try {
    const body = (await request.json()) as {
      breakdown?: DilemmaBreakdown;
      seats?: RoundtableSeat[];
      history?: RoundtableTurn[];
      includeZhida?: boolean;
      leaning?: UserLeaningSnapshot;
    };

    if (!body.breakdown || !Array.isArray(body.seats) || body.seats.length === 0) {
      return NextResponse.json({ error: "请先完成一轮圆桌讨论后再生成决策卡。" }, { status: 400 });
    }

    const result = await generateDecisionCard({
      breakdown: body.breakdown,
      seats: body.seats,
      history: body.history ?? [],
      includeZhida: Boolean(body.includeZhida),
      leaning: body.leaning,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/card] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "生成决策卡失败，请稍后重试。" }, { status: 500 });
  }
}
