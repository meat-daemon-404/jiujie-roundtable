import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizeBreakdownInput,
  sanitizeHistoryInput,
  sanitizeLeaningInput,
} from "@/lib/http/request-guard";
import { generateDecisionCard } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafetyFields } from "@/lib/roundtable/safety";
import { resolveVerifiedRoundtableSeats } from "@/lib/roundtable/session-store";
import type { ResonatedPoint, RoundtableSeat } from "@/lib/roundtable/types";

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
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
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
    presetId?: unknown;
    sessionId?: unknown;
    history?: unknown;
    includeZhida?: unknown;
    leaning?: unknown;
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
    if (!sanitizedBreakdown) {
      return NextResponse.json({ error: "请先完成一轮圆桌讨论后再生成决策卡。" }, { status: 400 });
    }

    const sanitizedHistory = sanitizeHistoryInput(body.history);
    if (!sanitizedHistory.ok) {
      return NextResponse.json({ error: sanitizedHistory.error }, { status: 400 });
    }

    const seatAuth = resolveVerifiedRoundtableSeats({
      presetId: body.presetId,
      sessionId: body.sessionId,
      seats: body.seats,
      seatSignature: body.seatSignature,
      emptySeatsMessage: "请先完成一轮圆桌讨论后再生成决策卡。",
      invalidUrlMessage: "决策卡来源校验未通过（仅允许合法知乎链接）。",
    });
    if (!seatAuth.ok) {
      return NextResponse.json(
        { error: seatAuth.error, ...(seatAuth.code ? { code: seatAuth.code } : {}) },
        { status: seatAuth.status }
      );
    }
    const boundedSeats = seatAuth.seats;
    const effectiveBreakdown = seatAuth.authoritativeBreakdown ?? sanitizedBreakdown;

    const cleanUserContext =
      typeof body.userContext === "string"
        ? body.userContext.trim().slice(0, 400) || undefined
        : undefined;
    const sanitizedLeaning = sanitizeLeaningInput(body.leaning);
    const cleanResonatedPoints = sanitizeResonatedPoints(body.resonatedPoints);

    const safety = checkDilemmaSafetyFields([
      effectiveBreakdown.rawInput,
      effectiveBreakdown.summary,
      sanitizedBreakdown.rawInput,
      cleanUserContext,
      sanitizedLeaning?.leftOption,
      sanitizedLeaning?.rightOption,
      ...cleanResonatedPoints.map((p) => p.excerpt),
      ...sanitizedHistory.history.map((h) => h.content),
    ]);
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

    const result = await generateDecisionCard({
      breakdown: effectiveBreakdown,
      seats: boundedSeats,
      history: sanitizedHistory.history,
      includeZhida: Boolean(body.includeZhida),
      leaning: sanitizedLeaning,
      resonatedPoints: cleanResonatedPoints,
      userContext: cleanUserContext,
      signal: request.signal,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/card] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "生成决策卡失败，请稍后重试。" }, { status: 500 });
  }
}
