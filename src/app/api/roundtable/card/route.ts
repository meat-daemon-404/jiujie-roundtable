import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import {
  readJsonWithLimit,
  sanitizeBreakdownInput,
  sanitizeHistoryInput,
} from "@/lib/http/request-guard";
import { generateDecisionCard } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafety } from "@/lib/roundtable/safety";
import {
  hasOnlyValidZhihuUrls,
  verifyRoundtableSeatsSignature,
} from "@/lib/roundtable/seat-token";
import type {
  ResonatedPoint,
  RoundtableSeat,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";

function sanitizeResonatedPoints(raw: unknown): ResonatedPoint[] {
  if (!Array.isArray(raw)) return [];
  const points: ResonatedPoint[] = [];
  for (let idx = 0; idx < Math.min(raw.length, 10); idx += 1) {
    const item = raw[idx];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const excerpt = typeof record.excerpt === "string" ? record.excerpt.trim().slice(0, 200) : "";
    if (!excerpt) continue;
    points.push({
      turnId:
        typeof record.turnId === "string" && record.turnId.trim().length > 0
          ? record.turnId.trim().slice(0, 80)
          : `resonated-${idx + 1}`,
      speakerName:
        typeof record.speakerName === "string" ? record.speakerName.trim().slice(0, 80) : "",
      excerpt,
    });
  }
  return points;
}

export async function POST(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "card", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `生成决策卡过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = await readJsonWithLimit<{
    breakdown?: unknown;
    seats?: RoundtableSeat[];
    history?: unknown;
    includeZhida?: unknown;
    leaning?: UserLeaningSnapshot;
    resonatedPoints?: unknown;
    userContext?: unknown;
    seatSignature?: unknown;
  }>(request, 96 * 1024);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;

  try {
    const sanitizedBreakdown = sanitizeBreakdownInput(body.breakdown);
    if (!sanitizedBreakdown || !Array.isArray(body.seats) || body.seats.length === 0) {
      return NextResponse.json({ error: "请先完成一轮圆桌讨论后再生成决策卡。" }, { status: 400 });
    }

    const sanitizedHistory = sanitizeHistoryInput(body.history);
    if (!sanitizedHistory.ok) {
      return NextResponse.json({ error: sanitizedHistory.error }, { status: 400 });
    }

    const boundedSeats = body.seats.slice(0, 6);
    if (!hasOnlyValidZhihuUrls(boundedSeats)) {
      return NextResponse.json(
        { error: "决策卡来源校验未通过（仅允许合法知乎链接）。" },
        { status: 400 }
      );
    }
    if (
      typeof body.seatSignature !== "string" ||
      !body.seatSignature ||
      !verifyRoundtableSeatsSignature(boundedSeats, body.seatSignature)
    ) {
      return NextResponse.json({ error: "席位签名缺失或校验失败，请重新召集圆桌。" }, { status: 403 });
    }

    const cleanUserContext =
      typeof body.userContext === "string"
        ? body.userContext.trim().slice(0, 400) || undefined
        : undefined;

    const safetyTarget = [
      sanitizedBreakdown.rawInput,
      sanitizedBreakdown.summary,
      cleanUserContext,
    ]
      .filter(Boolean)
      .join("\n");
    if (safetyTarget) {
      const safety = checkDilemmaSafety(safetyTarget);
      if (!safety.safe) {
        return NextResponse.json(
          {
            error: safety.guidance || "当前内容触发安全保护提醒，请优先寻求专业支持。",
            safe: false,
            safety,
          },
          { status: 400 }
        );
      }
    }

    const result = await generateDecisionCard({
      breakdown: sanitizedBreakdown,
      seats: boundedSeats,
      history: sanitizedHistory.history,
      includeZhida: Boolean(body.includeZhida),
      leaning: body.leaning,
      resonatedPoints: sanitizeResonatedPoints(body.resonatedPoints),
      userContext: cleanUserContext,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/card] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "生成决策卡失败，请稍后重试。" }, { status: 500 });
  }
}
