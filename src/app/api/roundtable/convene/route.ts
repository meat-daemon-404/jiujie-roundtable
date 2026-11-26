import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { conveneRoundtable } from "@/lib/roundtable/pipeline";
import { checkDilemmaSafety } from "@/lib/roundtable/safety";
import type { DilemmaBreakdown } from "@/lib/roundtable/types";
import { extractZhihuQuestionUrl } from "@/lib/roundtable/url";

export async function POST(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "convene", 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `召集过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: {
    breakdown?: Partial<DilemmaBreakdown>;
    followUpNote?: unknown;
    preferPresetId?: unknown;
  };
  try {
    body = (await request.json()) as {
      breakdown?: Partial<DilemmaBreakdown>;
      followUpNote?: unknown;
      preferPresetId?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "请求体格式无效（需要合法 JSON）。" }, { status: 400 });
  }

  try {
    const rawBd = body.breakdown;
    if (
      !rawBd ||
      typeof rawBd.summary !== "string" ||
      rawBd.summary.trim().length < 2 ||
      !Array.isArray(rawBd.searchQueries)
    ) {
      return NextResponse.json({ error: "缺少有效的纠结拆解结构。" }, { status: 400 });
    }

    const followUpNote =
      typeof body.followUpNote === "string" ? body.followUpNote.trim().slice(0, 400) : "";
    const preferPresetId =
      typeof body.preferPresetId === "string" ? body.preferPresetId.trim().slice(0, 64) : undefined;

    const sanitizedBreakdown: DilemmaBreakdown = {
      rawInput:
        typeof rawBd.rawInput === "string"
          ? rawBd.rawInput.trim().slice(0, 800)
          : rawBd.summary.trim().slice(0, 200),
      summary: rawBd.summary.trim().slice(0, 120),
      options: Array.isArray(rawBd.options)
        ? rawBd.options
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .slice(0, 4)
            .map((x) => x.trim().slice(0, 32))
        : ["方案 A", "方案 B"],
      keyFactors: Array.isArray(rawBd.keyFactors)
        ? rawBd.keyFactors
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .slice(0, 5)
            .map((x) => x.trim().slice(0, 32))
        : ["长期发展空间", "经济与时间成本"],
      userProfile:
        rawBd.userProfile && typeof rawBd.userProfile === "object"
          ? {
              stage:
                typeof rawBd.userProfile.stage === "string"
                  ? rawBd.userProfile.stage.slice(0, 40)
                  : undefined,
              background:
                typeof rawBd.userProfile.background === "string"
                  ? rawBd.userProfile.background.slice(0, 120)
                  : undefined,
              constraints: Array.isArray(rawBd.userProfile.constraints)
                ? rawBd.userProfile.constraints
                    .filter((x): x is string => typeof x === "string")
                    .slice(0, 5)
                    .map((x) => x.slice(0, 40))
                : undefined,
            }
          : {},
      searchQueries: rawBd.searchQueries
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 3)
        .map((x) => x.trim().slice(0, 80)),
      followUpQuestions: Array.isArray(rawBd.followUpQuestions)
        ? rawBd.followUpQuestions
            .filter((x): x is string => typeof x === "string")
            .slice(0, 3)
            .map((x) => x.slice(0, 100))
        : [],
      sourceQuestionUrl:
        typeof rawBd.sourceQuestionUrl === "string"
          ? (extractZhihuQuestionUrl(rawBd.sourceQuestionUrl) ?? undefined)
          : undefined,
      topicKind:
        rawBd.topicKind === "public_debate" || rawBd.topicKind === "personal_choice"
          ? rawBd.topicKind
          : undefined,
      quickContextChips: Array.isArray(rawBd.quickContextChips)
        ? rawBd.quickContextChips
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .slice(0, 4)
            .map((x) => x.trim().slice(0, 24))
        : undefined,
    };

    const safetyCorpus = `${sanitizedBreakdown.rawInput} ${sanitizedBreakdown.summary} ${followUpNote}`;
    const safety = checkDilemmaSafety(safetyCorpus);
    if (!safety.safe) {
      return NextResponse.json(
        { error: safety.guidance || "当前内容触发安全保护提醒，请优先寻求专业支持。", safety },
        { status: 400 }
      );
    }

    const result = await conveneRoundtable(sanitizedBreakdown, followUpNote || undefined, {
      preferPresetId,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/roundtable/convene] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "召集知乎过来人失败，请稍后重试。" }, { status: 500 });
  }
}
