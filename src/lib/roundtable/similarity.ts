import type { DilemmaBreakdown, RoundtableSeat } from "./types";

const BACKGROUND_SIGNALS: Array<{ pattern: RegExp; label: string; weight: number }> = [
  { pattern: /(双非|普通本科|二本|民办)/, label: "学历背景相近", weight: 14 },
  { pattern: /(985|211|名校|C9|重点大学)/i, label: "同为重点院校背景", weight: 12 },
  { pattern: /(大三|大四|应届|毕业|秋招|春招)/, label: "同处毕业择业期", weight: 12 },
  { pattern: /(研一|研二|硕士|读研|直博|读博|导师)/, label: "同为硕博深造阶段", weight: 14 },
  { pattern: /(考研|二战|上岸|考公|编制|体制)/, label: "同面临上岸权衡", weight: 14 },
  { pattern: /(大厂|互联网|字节|腾讯|阿里|中厂|转正|实习)/, label: "大厂/职场路径高度重叠", weight: 13 },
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
 * Computes deterministic "谁最像我" (background/situation similarity) scores and reasons
 * for every seat. Preserves LLM-assigned scores/reasons when already valid, while ensuring
 * every roundtable (including 0ms instant preset packs) highlights the closest veteran seat.
 */
export function enrichSeatSimilarity(
  seats: RoundtableSeat[],
  breakdown: DilemmaBreakdown,
  followUpNote?: string
): RoundtableSeat[] {
  if (seats.length === 0) return seats;

  const userCorpus = [
    breakdown.rawInput,
    breakdown.summary,
    breakdown.userProfile?.stage ?? "",
    breakdown.userProfile?.background ?? "",
    ...(breakdown.userProfile?.constraints ?? []),
    ...breakdown.keyFactors,
    followUpNote ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const userBigrams = extractBigrams(userCorpus);

  const scored = seats.map((seat) => {
    const seatCorpus = [
      seat.label,
      seat.stanceTag,
      seat.outcomeTag,
      seat.personaSummary,
      ...seat.experiences.map((e) => `${e.backgroundTag} ${e.keyTakeaway} ${e.source.title} ${e.quote}`),
    ].join(" ");

    const matchedLabels: string[] = [];
    let signalScore = 0;
    for (const sig of BACKGROUND_SIGNALS) {
      if (sig.pattern.test(userCorpus) && sig.pattern.test(seatCorpus)) {
        signalScore += sig.weight;
        matchedLabels.push(sig.label);
      }
    }

    const seatBigrams = extractBigrams(seatCorpus);
    let overlap = 0;
    for (const g of userBigrams) {
      if (seatBigrams.has(g)) overlap += 1;
    }
    const bigramBoost = Math.min(26, Math.round((overlap / Math.max(12, userBigrams.size)) * 55));

    const existingScore =
      typeof seat.matchScore === "number" && seat.matchScore >= 40 && seat.matchScore <= 99
        ? seat.matchScore
        : null;

    const heuristicScore = Math.min(96, Math.max(58, 56 + signalScore + bigramBoost));
    const finalScore = existingScore ?? heuristicScore;

    const reason =
      seat.matchReason?.trim() ||
      (matchedLabels.length > 0
        ? matchedLabels.slice(0, 2).join(" · ")
        : seat.experiences[0]?.outcomeSentiment === "mixed"
          ? "同处权衡期，视角最贴近现实约束"
          : `聚焦「${seat.stanceTag}」真实后果，参考度高`);

    return {
      ...seat,
      matchScore: finalScore,
      matchReason: reason.slice(0, 26),
    };
  });

  // Ensure the top seat stands out clearly (no flat tie at the very top)
  let bestIdx = 0;
  for (let i = 1; i < scored.length; i++) {
    if ((scored[i].matchScore ?? 0) > (scored[bestIdx].matchScore ?? 0)) {
      bestIdx = i;
    }
  }
  const bestScore = scored[bestIdx].matchScore ?? 80;
  const secondBest = scored.reduce(
    (max, s, idx) => (idx === bestIdx ? max : Math.max(max, s.matchScore ?? 0)),
    0
  );
  if (bestScore <= secondBest) {
    scored[bestIdx] = {
      ...scored[bestIdx],
      matchScore: Math.min(97, secondBest + 4),
    };
  }

  return scored;
}
