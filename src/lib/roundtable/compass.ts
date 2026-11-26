import type { DilemmaBreakdown, ExperienceRecord, RoundtableSeat } from "./types";

export interface FactorWeight {
  factor: string;
  /** User priority slider value in 1..5 (default 3) */
  weight: number;
}

export interface CompassSeatScore {
  seatId: string;
  label: string;
  stanceTag: string;
  outcomeTag: string;
  relevanceScore: number;
  matchedFactors: string[];
}

export interface CompassEvaluation {
  optionA: string;
  optionB: string;
  /** 0 = leans strongly toward optionA, 50 = balanced, 100 = leans strongly toward optionB */
  balancePercent: number;
  dominantDirection: "left" | "balanced" | "right";
  seatScores: CompassSeatScore[];
  topSeatIds: string[];
  summaryText: string;
  suggestedPrompt: string;
}

const DEFAULT_WEIGHT = 3;
const MIN_WEIGHT = 1;
const MAX_WEIGHT = 5;

/**
 * Curated semantic synonym clusters for common life/career decision factors.
 * Enables deterministic semantic matching even when user factor names and
 * Zhihu veteran quotes use different phrasing for the same concern.
 */
const SEMANTIC_CLUSTERS: readonly (readonly string[])[] = [
  [
    "薪资",
    "工资",
    "钱",
    "收入",
    "存款",
    "房贷",
    "现金流",
    "预算",
    "学费",
    "回报",
    "降薪",
    "涨薪",
    "高薪",
    "低薪",
    "经济",
    "月入",
    "副业",
    "性价比",
    "成本",
    "财务",
    "买房",
    "首付",
    "待遇",
    "年薪",
  ],
  [
    "稳定",
    "风险",
    "退路",
    "止损",
    "保底",
    "体制",
    "国企",
    "央企",
    "考公",
    "编制",
    "裁员",
    "35岁",
    "抗压",
    "容错",
    "试错",
    "裸辞",
    "窗口",
    "应届",
    "落榜",
    "失利",
    "兜底",
    "安全感",
    "稳妥",
    "失业",
  ],
  [
    "成长",
    "上限",
    "学历",
    "跳槽",
    "晋升",
    "大厂",
    "名校",
    "985",
    "211",
    "双非",
    "考研",
    "读研",
    "读博",
    "港硕",
    "留学",
    "实习",
    "简历",
    "门槛",
    "算法",
    "核心",
    "实战",
    "经验",
    "发展",
    "前途",
    "平台",
    "技术",
    "能力",
    "履历",
    "校招",
    "社招",
    "offer",
    "职业",
  ],
  [
    "生活",
    "加班",
    "时间",
    "健康",
    "家庭",
    "城市",
    "失眠",
    "内耗",
    "心态",
    "情绪",
    "准点",
    "下班",
    "休息",
    "定居",
    "老家",
    "省会",
    "一线",
    "二线",
    "湾区",
    "深圳",
    "北京",
    "上海",
    "异地",
    "伴侣",
    "恋爱",
    "感情",
    "父母",
    "家里",
    "压力",
    "节奏",
    "平衡",
    "工作生活",
  ],
  [
    "自主",
    "自由",
    "独立",
    "创业",
    "全职",
    "兴趣",
    "热爱",
    "掌控",
    "自己选",
    "盲从",
    "妥协",
    "意愿",
    "意义",
  ],
];

const OPTION_STOP_CHARS = new Set([
  "的",
  "了",
  "和",
  "与",
  "或",
  "是",
  "在",
  "去",
  "做",
  "当",
  "先",
  "再",
  "后",
  "选",
  "择",
  "走",
  "冲",
  "直接",
  "准备",
  "继续",
  "还是",
]);

function clampWeight(weight: number): number {
  if (!Number.isFinite(weight)) return DEFAULT_WEIGHT;
  return Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, weight));
}

function normalizeText(text: string): string {
  return text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "").toLowerCase();
}

function extractBigrams(text: string): Set<string> {
  const cleaned = normalizeText(text);
  const grams = new Set<string>();
  if (cleaned.length === 1) {
    grams.add(cleaned);
    return grams;
  }
  for (let i = 0; i < cleaned.length - 1; i++) {
    grams.add(cleaned.slice(i, i + 2));
  }
  return grams;
}

function extractSignificantChars(text: string): Set<string> {
  const cleaned = normalizeText(text);
  const chars = new Set<string>();
  for (const ch of cleaned) {
    if (!OPTION_STOP_CHARS.has(ch)) {
      chars.add(ch);
    }
  }
  return chars;
}

function expandFactorTerms(factor: string): {
  rawLower: string;
  bigrams: Set<string>;
  clusterTerms: Set<string>;
} {
  const rawLower = factor.trim().toLowerCase();
  const bigrams = extractBigrams(rawLower);
  const clusterTerms = new Set<string>();

  for (const cluster of SEMANTIC_CLUSTERS) {
    const matchesCluster = cluster.some((term) => {
      const lowerTerm = term.toLowerCase();
      if (rawLower.includes(lowerTerm)) return true;
      if (lowerTerm.length >= 2) {
        for (const g of bigrams) {
          if (lowerTerm.includes(g)) return true;
        }
      }
      return false;
    });

    if (matchesCluster) {
      for (const term of cluster) {
        clusterTerms.add(term.toLowerCase());
      }
    }
  }

  return { rawLower, bigrams, clusterTerms };
}

function computeFactorSeatMatch(
  factor: string,
  metaText: string,
  quoteText: string
): number {
  const { rawLower, bigrams, clusterTerms } = expandFactorTerms(factor);
  if (!rawLower) return 0;

  let strength = 0;

  // 1. Exact factor substring match
  if (rawLower.length >= 2) {
    if (metaText.includes(rawLower)) strength += 3.2;
    else if (quoteText.includes(rawLower)) strength += 2.2;
  }

  // 2. Direct 2-gram overlap from the factor name itself
  let directHits = 0;
  for (const gram of bigrams) {
    if (metaText.includes(gram)) {
      strength += 2.0;
      directHits += 1;
    } else if (quoteText.includes(gram)) {
      strength += 1.4;
      directHits += 1;
    }
    if (directHits >= 6) break;
  }

  // 3. Semantic cluster synonym hits
  let clusterHits = 0;
  for (const term of clusterTerms) {
    if (metaText.includes(term)) {
      strength += 1.4;
      clusterHits += 1;
    } else if (quoteText.includes(term)) {
      strength += 1.0;
      clusterHits += 1;
    }
    if (clusterHits >= 8) break;
  }

  if (strength <= 0) return 0;

  // Per-factor diminishing returns normalized into (0, 1) so factors mapped to
  // larger synonym clusters cannot silently overpower other user-weighted factors.
  return 1 - Math.exp(-strength / 5.5);
}

function computeOptionSimilarity(targetOption: string, seat: RoundtableSeat): number {
  const optNorm = normalizeText(targetOption);
  if (!optNorm) return 0;

  const optBigrams = extractBigrams(targetOption);
  const optChars = extractSignificantChars(targetOption);

  let score = 0;

  // Strongest signal: explicit chosenOption on seat experiences
  for (const exp of seat.experiences) {
    const chosenNorm = normalizeText(exp.chosenOption ?? "");
    if (!chosenNorm) continue;
    if (chosenNorm === optNorm) {
      score += 6.0;
    } else if (chosenNorm.includes(optNorm) || optNorm.includes(chosenNorm)) {
      score += 4.5;
    } else {
      const chosenBigrams = extractBigrams(chosenNorm);
      for (const g of optBigrams) {
        if (chosenBigrams.has(g)) score += 2.0;
      }
      const chosenChars = extractSignificantChars(chosenNorm);
      for (const ch of optChars) {
        if (chosenChars.has(ch)) score += 0.5;
      }
    }
  }

  // Secondary signal: stanceTag and label
  const stanceText = normalizeText(`${seat.stanceTag} ${seat.label}`);
  if (stanceText) {
    if (stanceText.includes(optNorm)) {
      score += 3.5;
    }
    for (const g of optBigrams) {
      if (stanceText.includes(g)) score += 1.4;
    }
    for (const ch of optChars) {
      if (stanceText.includes(ch)) score += 0.35;
    }
  }

  return score;
}

function computeSentimentMultiplier(seat: RoundtableSeat): number {
  if (seat.experiences.length > 0) {
    let sum = 0;
    for (const exp of seat.experiences) {
      sum += sentimentValue(exp.outcomeSentiment);
    }
    return sum / seat.experiences.length;
  }

  if (/(后悔|踩坑|止损|劝退|失利|教训|避坑)/.test(seat.outcomeTag)) {
    return -0.65;
  }
  if (/(值得|不后悔|推荐|庆幸|满意|顺利)/.test(seat.outcomeTag)) {
    return 1.0;
  }
  return 0.35;
}

function sentimentValue(sentiment: ExperienceRecord["outcomeSentiment"]): number {
  switch (sentiment) {
    case "positive":
      return 1.0;
    case "regret":
      return -0.65;
    case "mixed":
    default:
      return 0.35;
  }
}

function computeSeatOptionDirection(
  seat: RoundtableSeat,
  optionA: string,
  optionB: string
): number {
  const simA = computeOptionSimilarity(optionA, seat);
  const simB = computeOptionSimilarity(optionB, seat);

  if (simA <= 0 && simB <= 0) return 0;
  const total = simA + simB;
  if (total <= 0) return 0;

  // -1 = strongly optionA, +1 = strongly optionB
  const baseDirection = (simB - simA) / total;
  if (Math.abs(baseDirection) < 0.08) return 0;

  const sentimentMult = computeSentimentMultiplier(seat);
  return baseDirection * sentimentMult;
}

function formatFactorList(factors: string[]): string {
  if (factors.length === 0) return "";
  if (factors.length === 1) return `「${factors[0]}」`;
  return `「${factors[0]}」和「${factors[1]}」`;
}

/**
 * Deterministic, zero-LLM decision trade-off compass engine.
 * Re-weights roundtable veteran seats based on user factor priorities and
 * computes an honest, sample-grounded directional balance between optionA and optionB.
 */
export function evaluateDecisionCompass(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  weights: FactorWeight[];
}): CompassEvaluation {
  const { breakdown, seats, weights } = params;

  const optionA = breakdown.options[0]?.trim() || "方案 A";
  const optionB = breakdown.options[1]?.trim() || "方案 B";

  const rawWeights: FactorWeight[] =
    weights.length > 0
      ? weights
      : (breakdown.keyFactors ?? []).map((factor) => ({
          factor,
          weight: DEFAULT_WEIGHT,
        }));

  const normalizedWeights = rawWeights
    .map((item, idx) => ({
      factor: item.factor.trim(),
      weight: clampWeight(item.weight),
      idx,
    }))
    .filter((item) => item.factor.length > 0);

  const totalEffectiveWeight = normalizedWeights.reduce(
    (acc, item) => acc + Math.pow(item.weight, 1.5),
    0
  );

  // Score every seat deterministically against all weighted factors
  const evaluated = seats.map((seat, seatIdx) => {
    const metaText = [
      seat.label,
      seat.stanceTag,
      seat.outcomeTag,
      seat.personaSummary,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const quoteText = seat.experiences
      .map((exp) => exp.quote)
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    let rawScore = 0;
    const matchedEntries: Array<{ factor: string; contribution: number }> = [];

    for (const fw of normalizedWeights) {
      const matchStrength = computeFactorSeatMatch(fw.factor, metaText, quoteText);
      if (matchStrength > 0) {
        const contribution = matchStrength * Math.pow(fw.weight, 1.5);
        rawScore += contribution;
        matchedEntries.push({ factor: fw.factor, contribution });
      }
    }

    matchedEntries.sort((a, b) => b.contribution - a.contribution);

    return {
      seat,
      seatIdx,
      rawScore,
      matchedFactors: matchedEntries.map((m) => m.factor),
    };
  });

  const maxRaw = evaluated.reduce((m, item) => Math.max(m, item.rawScore), 0);

  // Normalize scores into 0..100 without NaN
  const scoredWithMeta = evaluated.map((item) => {
    let relevanceScore = 0;
    if (maxRaw > 0 && item.rawScore > 0) {
      const relative = item.rawScore / maxRaw;
      const absolute =
        totalEffectiveWeight > 0
          ? Math.min(1, item.rawScore / totalEffectiveWeight)
          : 0;
      relevanceScore = Math.round(
        Math.max(0, Math.min(100, (relative * 0.65 + absolute * 0.35) * 100))
      );
    }

    return {
      ...item,
      scoreRecord: {
        seatId: item.seat.seatId,
        label: item.seat.label,
        stanceTag: item.seat.stanceTag,
        outcomeTag: item.seat.outcomeTag,
        relevanceScore,
        matchedFactors: item.matchedFactors,
      } satisfies CompassSeatScore,
    };
  });

  // Sort seats by relevance (rawScore desc, matchedFactors count desc, original order asc)
  scoredWithMeta.sort((a, b) => {
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    if (b.matchedFactors.length !== a.matchedFactors.length) {
      return b.matchedFactors.length - a.matchedFactors.length;
    }
    return a.seatIdx - b.seatIdx;
  });

  const seatScores = scoredWithMeta.map((item) => item.scoreRecord);
  const topSeatIds = seatScores.slice(0, 2).map((s) => s.seatId);

  // Compute balancePercent (0 = optionA, 50 = balanced, 100 = optionB)
  let balancePercent = 50;
  if (maxRaw > 0 && seats.length > 0) {
    let weightedDirectionSum = 0;
    let totalInfluence = 0;

    for (const item of scoredWithMeta) {
      if (item.rawScore <= 0) continue;
      const dir = computeSeatOptionDirection(item.seat, optionA, optionB);
      weightedDirectionSum += item.rawScore * dir;
      totalInfluence += item.rawScore;
    }

    if (totalInfluence > 0) {
      const net = Math.max(-1, Math.min(1, weightedDirectionSum / totalInfluence));
      balancePercent = Math.max(0, Math.min(100, Math.round(50 + net * 42)));
    }
  }

  let dominantDirection: CompassEvaluation["dominantDirection"] = "balanced";
  if (balancePercent <= 44) {
    dominantDirection = "left";
  } else if (balancePercent >= 56) {
    dominantDirection = "right";
  }

  // Pick top-priority factors by user weight (preserve original order on ties)
  const prioritizedFactors = [...normalizedWeights]
    .sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      return a.idx - b.idx;
    })
    .slice(0, 2)
    .map((item) => item.factor);

  const topFactorPhrase = formatFactorList(prioritizedFactors);

  let summaryText: string;
  if (maxRaw <= 0 || seats.length === 0) {
    summaryText = `基于当前权重与本场知乎样本，各席位与所选权衡因素的直接命中较少，暂呈均衡参考状态（${balancePercent}/100）；罗盘仅作样本倾向参考，不替你拍板，建议直接追问过来人具体细节。`;
  } else if (dominantDirection === "left") {
    summaryText = `基于你当前更看重的${topFactorPhrase || "权衡维度"}与本场知乎样本，参考倾向略偏「${optionA}」（已纳入正向与踩坑反向样本）；本罗盘仅为基于当前权重的参考，不替你拍板。`;
  } else if (dominantDirection === "right") {
    summaryText = `基于你当前更看重的${topFactorPhrase || "权衡维度"}与本场知乎样本，参考倾向略偏「${optionB}」（已纳入正向与踩坑反向样本）；本罗盘仅为基于当前权重的参考，不替你拍板。`;
  } else {
    summaryText = `基于你当前更看重的${topFactorPhrase || "权衡维度"}与本场知乎样本，「${optionA}」与「${optionB}」目前呈胶着均衡状态；本罗盘仅为样本权重参考，不替你拍板，建议结合底线继续追问。`;
  }

  const topSeatLabels = seatScores
    .slice(0, 2)
    .map((s) => s.label)
    .filter(Boolean);
  const seatHint = topSeatLabels.length > 0 ? `（${topSeatLabels.join("、")}）` : "";

  const suggestedPrompt =
    prioritizedFactors.length > 0
      ? `我最看重${topFactorPhrase}，请最相关的${topSeatLabels.length === 1 ? "这位" : "两位"}过来人${seatHint}结合亲历，告诉我这方面最容易忽略的真相和隐性代价。`
      : `在「${optionA}」和「${optionB}」之间，请最相关的两位过来人${seatHint}结合亲历，告诉我最容易忽略的真相和隐性代价。`;

  return {
    optionA,
    optionB,
    balancePercent,
    dominantDirection,
    seatScores,
    topSeatIds,
    summaryText,
    suggestedPrompt,
  };
}
