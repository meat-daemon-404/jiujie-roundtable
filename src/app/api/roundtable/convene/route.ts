import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { conveneRoundtable } from "@/lib/roundtable/pipeline";
import type { DilemmaBreakdown } from "@/lib/roundtable/types";

export async function POST(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "convene", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `召集过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  try {
    const body = (await request.json()) as {
      breakdown?: DilemmaBreakdown;
      followUpNote?: string;
      preferPresetId?: string;
    };

    if (!body.breakdown?.summary || !Array.isArray(body.breakdown.searchQueries)) {
      return NextResponse.json({ error: "缺少有效的纠结拆解结构。" }, { status: 400 });
    }

    const result = await conveneRoundtable(body.breakdown, body.followUpNote, {
      preferPresetId: body.preferPresetId,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/convene] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "召集知乎过来人失败，请稍后重试。" }, { status: 500 });
  }
}
