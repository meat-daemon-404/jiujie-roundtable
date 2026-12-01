import type { DilemmaBreakdown, RoundtableSeat } from "./types";

const BACKGROUND_SIGNALS: Array<{ pattern: RegExp; label: string; weight: number }> = [
  { pattern: /(双非|普通本科|二本|民办)/, label: "学历背景相近", weight: 14 },
  { pattern: /(985|211|名校|C9|重点大学)/i, label: "重点院校背景相近", weight: 12 },
  { pattern: /(大三|大四|应届|毕业|秋招|春招)/, label: "同处毕业择业期", weight: 12 },
  { pattern: /(研一|研二|硕士|读研|直博|读博|导师)/, label: "同为硕博深造阶段", weight: 14 },
  { pattern: /(考研|二战|上岸|考公|编制|体制)/, label: "同面临上岸权衡", weight: 14 },
  { pattern: /(大厂|互联网|字节|腾讯|阿里|中厂|转正|实习)/, label: "职场路径高度重叠", weight: 13 },
  { pattern: /(国企|央企|稳定|降薪)/, label: "体制与薪资权衡相近", weight: 13 },
  { pattern: /(深圳|湾区|北京|上海|广州|一线|回老家|二线|省会|县城|买房)/, label: "城市去留处境相近", weight: 14 },
  { pattern: /(港硕|留学|一年制|30万|普通家庭|学费)/, label: "留学预算与回报顾虑一致", weight: 14 },
  { pattern: /(副业|独立开发|全职|辞职|裸辞|存款|内耗|失眠)/, label: "现金流与抗风险处境相近", weight: 14 },
  { pattern: /(异地|恋爱|远嫁|伴侣|结婚|感情)/, label: "亲密关系与城市取舍一致", weight: 14 },
];

function extractBigrams(text: string): Set<string> {
  const cleaned = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "").toLowerCase();
  const grams = new Set<string>();
  for (let i = 0; i < cleaned.length - 1; i++) {
    grams.add(cleaned.slice(i, i + 2));
  }
  return grams;
}

/**
 * Computes honest qualitative background similarity ("处境高度相似" / "处境部分相近")
 * with concrete matched signals. Intentionally omits pseudo-precise percentages and
 * returns seats unchanged when the user has not provided personal context (e.g. instant presets).
 */
export function enrichSeatSimilarity(
  seats: RoundtableSeat[],
  breakdown: DilemmaBreakdown,
  options?: { followUpNote?: string; hasUserBackground?: boolean }
): RoundtableSeat[] {
  if (seats.length === 0) return seats;

  const followUpNote = options?.followUpNote?.trim() ?? "";
  const hasUserBackground = options?.hasUserBackground ?? true;

  if (!hasUserBackground && followUpNote.length < 2) {
    return seats.map((s) => ({
      ...s,
      matchTier: undefined,
      matchReason: undefined,
    }));
  }

  const userCorpus = [
    hasUserBackground ? breakdown.rawInput : "",
    hasUserBackground && typeof breakdown.userProfile?.stage === "string"
      ? breakdown.userProfile.stage
      : "",
    hasUserBackground && typeof breakdown.userProfile?.background === "string"
      ? breakdown.userProfile.background
      : "",
    ...(hasUserBackground && Array.isArray(breakdown.userProfile?.constraints)
      ? breakdown.userProfile.constraints.filter((c): c is string => typeof c === "string")
      : []),
    followUpNote,
  ]
    .filter(Boolean)
    .join(" ");

  if (userCorpus.trim().length < 4) {
    return seats.map((s) => ({ ...s, matchTier: undefined, matchReason: undefined }));
  }

  const userBigrams = extractBigrams(userCorpus);

  const scored = seats.map((seat) => {
    const seatCorpus = [
      seat.label,
      seat.stanceTag,
      seat.outcomeTag,
      seat.personaSummary,
      ...seat.experiences.map(
        (e) => `${e.backgroundTag} ${e.keyTakeaway} ${e.source.title} ${e.quote}`
      ),
    ].join(" ");

    const matchedLabels: string[] = [];
    let score = 0;
    for (const sig of BACKGROUND_SIGNALS) {
      if (sig.pattern.test(userCorpus) && sig.pattern.test(seatCorpus)) {
        score += sig.weight;
        matchedLabels.push(sig.label);
      }
    }

    const seatBigrams = extractBigrams(seatCorpus);
    let overlap = 0;
    for (const g of userBigrams) {
      if (seatBigrams.has(g)) overlap += 1;
    }
    score += Math.min(20, Math.round((overlap / Math.max(12, userBigrams.size)) * 45));

    const reason =
      seat.matchReason?.trim() ||
      (matchedLabels.length > 0 ? matchedLabels.slice(0, 2).join(" · ") : undefined);

    return { seat, score, matchedCount: matchedLabels.length, reason };
  });

  // Pick at most 1 "high" match seat if it actually has meaningful overlap
  let bestIdx = 0;
  for (let i = 1; i < scored.length; i++) {
    if (scored[i].score > scored[bestIdx].score) bestIdx = i;
  }

  return scored.map((item, idx) => {
    const hasRealMatch = item.matchedCount > 0 || Boolean(item.seat.matchReason) || item.score >= 16;
    if (!hasRealMatch) {
      return { ...item.seat, matchTier: undefined, matchReason: undefined };
    }
    if (idx === bestIdx) {
      return {
        ...item.seat,
        matchTier: "high",
        matchReason: (item.reason || "与你补充的背景条件最贴近").slice(0, 24),
      };
    }
    if (item.matchedCount >= 2 || item.score >= 22) {
      return {
        ...item.seat,
        matchTier: "medium",
        matchReason: (item.reason || "部分条件相近").slice(0, 24),
      };
    }
    return { ...item.seat, matchTier: undefined, matchReason: undefined };
  });
}
