import type { DilemmaBreakdown, RoundtableSeat } from "./types";

export interface FactorWeight {
  factor: string;
  /** User priority slider value in 1..5 (default 3) */
  weight: number;
}

export interface FactorCoverage {
  factor: string;
  weight: number;
  coveredSeatIds: string[];
  missingSeatIds: string[];
  isBlindSpot: boolean;
}

export interface FocusLensSeatScore {
  seatId: string;
  label: string;
  stanceTag: string;
  outcomeTag: string;
  matchedFactors: string[];
  /** Weighted fraction of user factors covered by this seat, in [0, 1] */
  coverageRatio: number;
  /** Normalized priority relevance score in 0..100 */
  relevanceScore: number;
  /** True when this seat ranks in the priority listening slots under current weights */
  isPriority: boolean;
}

export interface FocusLensEvaluation {
  factorCoverages: FactorCoverage[];
  blindSpotFactors: string[];
  seatScores: FocusLensSeatScore[];
  topSeatIds: string[];
  summaryText: string;
  suggestedPrompt: string;
}

const DEFAULT_WEIGHT = 3;
const MIN_WEIGHT = 1;
const MAX_WEIGHT = 5;
const BLIND_SPOT_MIN_WEIGHT = 4;
const BLIND_SPOT_MAX_COVERED_SEATS = 1;

/**
 * Refined, mutually exclusive semantic clusters across 6 core decision domains:
 * 1. 薪资现金流 (Salary & Cash Flow)
 * 2. 稳定与风险 (Stability & Risk)
 * 3. 职业成长上限 (Career Growth & Ceiling)
 * 4. 生活作息与健康 (Lifestyle, Schedule & Health)
 * 5. 城市与家庭关系 (City & Family/Relationships)
 * 6. 自主与热爱 (Autonomy & Passion)
 *
 * Kept intentionally tight and non-overlapping to prevent all 4 seats from
 * saturating across unrelated dimensions.
 */
const SEMANTIC_CLUSTERS: readonly (readonly string[])[] = [
  // 1. 薪资现金流
  [
    "薪资",
    "工资",
    "年薪",
    "月薪",
    "月入",
    "收入",
    "涨薪",
    "降薪",
    "高薪",
    "低薪",
    "存款",
    "攒钱",
    "赚钱",
    "现金流",
    "房贷",
    "首付",
    "买房",
    "学费",
    "预算",
    "待遇",
    "财务",
    "副业",
    "经济",
    "回报",
  ],
  // 2. 稳定与风险
  [
    "稳定",
    "稳妥",
    "风险",
    "裁员",
    "失业",
    "35岁",
    "体制",
    "国企",
    "央企",
    "编制",
    "考公",
    "保底",
    "退路",
    "兜底",
    "安全感",
    "容错",
    "裸辞",
    "铁饭碗",
  ],
  // 3. 职业成长上限
  [
    "成长",
    "上限",
    "晋升",
    "跳槽",
    "履历",
    "简历",
    "学历",
    "考研",
    "读研",
    "读博",
    "留学",
    "名校",
    "985",
    "211",
    "双非",
    "算法",
    "技术",
    "能力",
    "门槛",
    "天花板",
    "平台",
    "实习",
    "校招",
    "社招",
    "竞争力",
  ],
  // 4. 生活作息与健康
  [
    "加班",
    "作息",
    "熬夜",
    "失眠",
    "健康",
    "身体",
    "体检",
    "准点",
    "下班",
    "休息",
    "内耗",
    "焦虑",
    "情绪",
    "心态",
    "透支",
    "双休",
    "996",
    "精力",
    "生活节奏",
    "生活时间",
    "工作生活",
  ],
  // 5. 城市与家庭关系
  [
    "城市",
    "定居",
    "落户",
    "户口",
    "老家",
    "省会",
    "一线",
    "二线",
    "北上广",
    "北京",
    "上海",
    "深圳",
    "广州",
    "杭州",
    "湾区",
    "异地",
    "伴侣",
    "恋爱",
    "结婚",
    "感情",
    "父母",
    "家人",
    "家庭",
    "家里",
    "育儿",
    "孩子",
    "陪伴",
    "通勤",
  ],
  // 6. 自主与热爱
  [
    "自主",
    "自由",
    "独立",
    "掌控",
    "兴趣",
    "热爱",
    "喜欢",
    "创业",
    "自媒体",
    "意愿",
    "意义",
    "成就感",
    "价值感",
    "自我实现",
    "梦想",
    "盲从",
    "妥协",
  ],
  // 7. 技术演进与 AI 生态（公共科技议题）
  [
    "大模型",
    "人工智能",
    "算力",
    "芯片",
    "开源",
    "编程",
    "代码",
    "自动化",
    "效率",
    "工具",
    "生态",
    "架构",
    "产品",
    "商业化",
    "落地",
    "基础设施",
    "模型",
    "推理",
    "替代",
    "红利",
  ],
  // 8. 市场竞争与公共治理（公共行业与社会议题）
  [
    "市场",
    "竞争",
    "价格战",
    "垄断",
    "政策",
    "监管",
    "合规",
    "伦理",
    "隐私",
    "公平",
    "周期",
    "泡沫",
    "供需",
    "产业链",
    "出海",
    "全球化",
    "消费者",
    "体验",
    "舆情",
    "共识",
  ],
];

/**
 * Generic connector/umbrella bigrams that appear in almost every career post
 * and should not trigger false cross-domain coverage on their own.
 */
const GENERIC_STOP_BIGRAMS = new Set([
  "工作",
  "职业",
  "生活",
  "时间",
  "问题",
  "因素",
  "影响",
  "选择",
  "方面",
  "情况",
  "发展",
  "考虑",
  "关系",
  "成本",
  "压力",
  "空间",
  "水平",
  "程度",
  "转行",
  "岗位",
  "经历",
  "要求",
  "门槛",
  "认可",
  "可度",
  "真实",
  "开发",
  "应用",
  "行业",
]);

/**
 * Fine-grained concrete constraint gates. When a factor explicitly asks about
 * age, education level, or outsourcing background (e.g. "28岁转行年龄门槛",
 * "AI岗位真实学历要求", "外包经历简历认可度"), the seat's actual Zhihu source
 * text MUST mention concrete cues for that constraint — broad umbrella cluster
 * terms ("技术"/"能力"/"门槛"/"成长") or generic words ("转行"/"AI"/"岗位")
 * alone cannot trigger coverage.
 */
const SPECIFIC_CONSTRAINT_ANCHORS: ReadonlyArray<{
  factorCue: RegExp;
  evidenceCue: RegExp;
}> = [
  {
    factorCue: /(年龄|大龄|年纪|\d{2}\s*岁)/,
    evidenceCue:
      /(年龄|大龄|年纪|青春饭|二十[五六七八九]|三十[一二三四五]?|2[5-9]\s*岁|3[0-9]\s*岁|4[0-9]\s*岁)/,
  },
  {
    factorCue: /(学历|本科|硕士|博士|大专|专科|专升本|双非|985|211|名校|第一学历|研究生)/,
    evidenceCue:
      /(学历|本科|硕士|博士|大专|专科|专升本|双非|985|211|名校|第一学历|研究生|考研|读研|读博|二本|三本|一本|海归|留学)/,
  },
  {
    factorCue: /(外包|驻场|(?<![a-z0-9])od(?![a-z0-9]))/i,
    evidenceCue: /(外包|驻场|人力外包|劳务派遣|(?<![a-z0-9])od(?![a-z0-9]))/i,
  },
];

function clampWeight(weight: number): number {
  if (!Number.isFinite(weight)) return DEFAULT_WEIGHT;
  return Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, weight));
}

function extractFilteredBigrams(text: string): Set<string> {
  const lower = text.toLowerCase();
  const grams = new Set<string>();

  // Preserve whole alphanumeric/Latin tokens (e.g. "ai", "tpu", "llm", "ev", "roi", "985")
  for (const m of lower.matchAll(/[a-z0-9]{2,}/g)) {
    grams.add(m[0]);
  }

  // Extract pure Chinese bigrams per contiguous Han segment so Latin+Han boundaries never yield noise like "i编"
  for (const m of lower.matchAll(/[\u4e00-\u9fa5]{2,}/g)) {
    const seg = m[0];
    for (let i = 0; i < seg.length - 1; i++) {
      const gram = seg.slice(i, i + 2);
      if (!GENERIC_STOP_BIGRAMS.has(gram)) {
        grams.add(gram);
      }
    }
  }
  return grams;
}

const ASCII_ALNUM_TERM_RE = /^[a-z0-9]+$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsFactorTerm(haystack: string, term: string): boolean {
  if (!term) return false;
  if (ASCII_ALNUM_TERM_RE.test(term)) {
    return new RegExp(`(?<![a-z0-9])${escapeRegExp(term)}(?![a-z0-9])`).test(haystack);
  }
  return haystack.includes(term);
}

function expandFactorTerms(
  factor: string,
  isPublicDebate = false
): {
  rawLower: string;
  directBigrams: Set<string>;
  clusterTerms: Set<string>;
} {
  const rawLower = factor.trim().toLowerCase();
  const clusterTerms = new Set<string>();

  for (const cluster of SEMANTIC_CLUSTERS) {
    const matchedCluster = cluster.some((term) => containsFactorTerm(rawLower, term.toLowerCase()));
    if (matchedCluster) {
      for (const term of cluster) {
        clusterTerms.add(term.toLowerCase());
      }
    }
  }

  // For open-domain public debates or unclustered custom factors, always include exact
  // factor bigrams & alphanumeric tokens so terms like "AI"/"TPU"/"价格战" match directly.
  const directBigrams =
    isPublicDebate || clusterTerms.size === 0
      ? extractFilteredBigrams(rawLower)
      : new Set<string>();

  return { rawLower, directBigrams, clusterTerms };
}

function computeFactorSeatMatch(
  factor: string,
  metaText: string,
  quoteText: string,
  isPublicDebate = false
): number {
  const { rawLower, directBigrams, clusterTerms } = expandFactorTerms(factor, isPublicDebate);
  if (!rawLower) return 0;

  // Enforce concrete evidence anchors for specific constraints (age / degree / outsourcing)
  // against the seat's actual Zhihu source text so broad umbrella terms cannot hallucinate coverage.
  const requiredAnchors = SPECIFIC_CONSTRAINT_ANCHORS.filter((rule) =>
    rule.factorCue.test(rawLower)
  );
  if (
    requiredAnchors.length > 0 &&
    !requiredAnchors.every((rule) => rule.evidenceCue.test(quoteText))
  ) {
    return 0;
  }

  let strength = 0;

  // 1. Exact factor substring match
  if (rawLower.length >= 2) {
    if (containsFactorTerm(metaText, rawLower)) strength += 3.0;
    else if (containsFactorTerm(quoteText, rawLower)) strength += 2.2;
  }

  // 2. Semantic cluster term hits (high-precision domain vocabulary)
  let clusterHits = 0;
  for (const term of clusterTerms) {
    if (containsFactorTerm(metaText, term)) {
      strength += 1.6;
      clusterHits += 1;
    } else if (containsFactorTerm(quoteText, term)) {
      strength += 1.2;
      clusterHits += 1;
    }
    if (clusterHits >= 6) break;
  }

  // 3. Fallback direct bigram hits for unclustered custom factors
  let directHits = 0;
  for (const gram of directBigrams) {
    if (containsFactorTerm(metaText, gram)) {
      strength += 1.8;
      directHits += 1;
    } else if (containsFactorTerm(quoteText, gram)) {
      strength += 1.3;
      directHits += 1;
    }
    if (directHits >= 5) break;
  }

  if (strength <= 0) return 0;

  // Per-factor diminishing returns normalized into (0, 1)
  return 1 - Math.exp(-strength / 4.5);
}

function formatFactorList(factors: string[]): string {
  if (factors.length === 0) return "";
  if (factors.length === 1) return `「${factors[0]}」`;
  return `「${factors[0]}」和「${factors[1]}」`;
}

function computePriorityWeight(weight: number): number {
  // Steep convex priority curve (w^3.5) so user-elevated 4-5 factors dominate
  // default 3-weight factors even when other seats cover multiple default factors.
  return Math.pow(weight, 3.5);
}

/**
 * Deterministic, zero-LLM "Focus Lens & Blind-Spot Radar" engine.
 * Replaces pseudo-precise percentage pointers with honest dimension coverage
 * audits: surfaces blind spots where high-priority user factors are barely
 * discussed by the current roundtable seats, and ranks seats by weighted coverage.
 */
export function evaluateFocusLens(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  weights: FactorWeight[];
}): FocusLensEvaluation {
  const { breakdown, seats, weights } = params;

  const isPublicDebate = breakdown.topicKind === "public_debate";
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
    (acc, item) => acc + computePriorityWeight(item.weight),
    0
  );

  // Build searchable texts strictly from each seat's own summary/label and
  // grounded Zhihu posts (excluding stanceTag, which merely repeats option names).
  const seatTexts = seats.map((seat, seatIdx) => {
    const metaText = [seat.label, seat.personaSummary]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const quoteText = seat.experiences
      .flatMap((exp) => [exp.quote, exp.keyTakeaway, exp.source?.excerpt])
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return { seat, seatIdx, metaText, quoteText };
  });

  // Precompute factor x seat match matrix so FactorCoverage and FocusLensSeatScore
  // stay 100% consistent.
  const matchMatrix: number[][] = normalizedWeights.map((fw) =>
    seatTexts.map((st) =>
      computeFactorSeatMatch(fw.factor, st.metaText, st.quoteText, isPublicDebate)
    )
  );

  // 1. Audit per-factor coverage and detect blind spots
  const factorCoverages: FactorCoverage[] = normalizedWeights.map((fw, fIdx) => {
    const coveredSeatIds: string[] = [];
    const missingSeatIds: string[] = [];

    for (let sIdx = 0; sIdx < seatTexts.length; sIdx++) {
      const seatId = seatTexts[sIdx].seat.seatId;
      if (matchMatrix[fIdx][sIdx] > 0) {
        coveredSeatIds.push(seatId);
      } else {
        missingSeatIds.push(seatId);
      }
    }

    const isBlindSpot =
      fw.weight >= BLIND_SPOT_MIN_WEIGHT &&
      coveredSeatIds.length <= BLIND_SPOT_MAX_COVERED_SEATS;

    return {
      factor: fw.factor,
      weight: fw.weight,
      coveredSeatIds,
      missingSeatIds,
      isBlindSpot,
    };
  });

  // Prioritize blind spots by user weight desc (original order on ties)
  const prioritizedBlindSpotCoverages = factorCoverages
    .map((fc, idx) => ({ fc, idx }))
    .filter((entry) => entry.fc.isBlindSpot)
    .sort((a, b) => {
      if (b.fc.weight !== a.fc.weight) return b.fc.weight - a.fc.weight;
      return a.idx - b.idx;
    })
    .map((entry) => entry.fc);

  const blindSpotFactors = prioritizedBlindSpotCoverages.map((fc) => fc.factor);

  // 2. Score every seat deterministically by weighted coverage
  const evaluatedSeats = seatTexts.map((st, sIdx) => {
    let rawScore = 0;
    let matchedEffectiveWeightSum = 0;
    const matchedEntries: Array<{ factor: string; contribution: number; fIdx: number }> = [];

    for (let fIdx = 0; fIdx < normalizedWeights.length; fIdx++) {
      const fw = normalizedWeights[fIdx];
      const matchStrength = matchMatrix[fIdx][sIdx];
      if (matchStrength > 0) {
        const priorityWeight = computePriorityWeight(fw.weight);
        // Base presence credit (0.6) ensures genuinely touching a user's core-bottom-line
        // dimension beats seats that merely repeat keywords from lower-priority dimensions,
        // while depth credit (0.4 * matchStrength) still differentiates tie/same-tier seats.
        const contribution = priorityWeight * (0.6 + 0.4 * matchStrength);
        rawScore += contribution;
        matchedEffectiveWeightSum += priorityWeight;
        matchedEntries.push({ factor: fw.factor, contribution, fIdx });
      }
    }

    matchedEntries.sort((a, b) => {
      if (b.contribution !== a.contribution) return b.contribution - a.contribution;
      return a.fIdx - b.fIdx;
    });

    const coverageRatio =
      totalEffectiveWeight > 0
        ? Math.round((matchedEffectiveWeightSum / totalEffectiveWeight) * 1000) / 1000
        : 0;

    return {
      seat: st.seat,
      seatIdx: st.seatIdx,
      rawScore,
      coverageRatio,
      matchedFactors: matchedEntries.map((m) => m.factor),
    };
  });

  const maxRaw = evaluatedSeats.reduce((m, item) => Math.max(m, item.rawScore), 0);

  const scoredWithMeta = evaluatedSeats.map((item) => {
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
        matchedFactors: item.matchedFactors,
        coverageRatio: item.coverageRatio,
        relevanceScore,
        isPriority: false,
      } satisfies FocusLensSeatScore,
    };
  });

  scoredWithMeta.sort((a, b) => {
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    if (b.coverageRatio !== a.coverageRatio) return b.coverageRatio - a.coverageRatio;
    if (b.matchedFactors.length !== a.matchedFactors.length) {
      return b.matchedFactors.length - a.matchedFactors.length;
    }
    return a.seatIdx - b.seatIdx;
  });

  const rankedScores = scoredWithMeta.map((item) => item.scoreRecord);
  const topMatchedSeats = rankedScores.filter((s) => s.relevanceScore > 0).slice(0, 2);
  const topSeatIds = topMatchedSeats.map((s) => s.seatId);
  const topSeatIdSet = new Set(topSeatIds);
  const seatScores: FocusLensSeatScore[] = rankedScores.map((score) => ({
    ...score,
    isPriority: topSeatIdSet.has(score.seatId),
  }));

  // 3. Compose honest summaryText & targeted suggestedPrompt
  const prioritizedFactors = [...normalizedWeights]
    .sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      return a.idx - b.idx;
    })
    .slice(0, 2)
    .map((item) => item.factor);

  const speakerNoun = isPublicDebate ? "知乎答主" : "过来人";
  const evidenceNoun = isPublicDebate ? "知乎原帖论据" : "知乎亲历";
  const takeawayNoun = isPublicDebate ? "核心争议与前提" : "真实代价";

  let summaryText: string;
  let suggestedPrompt: string;

  if (prioritizedBlindSpotCoverages.length > 0) {
    const primary = prioritizedBlindSpotCoverages[0];
    const seatCount = seats.length;
    const coveredCount = primary.coveredSeatIds.length;
    const leadVerb = isPublicDebate ? "重点关注" : "非常看重";
    const extraSuffix =
      prioritizedBlindSpotCoverages.length > 1
        ? `（以及其余 ${prioritizedBlindSpotCoverages.length - 1} 个高权重维度）`
        : "";
    const blindSpotLabel = formatFactorList(blindSpotFactors);

    summaryText = `⚠️ 你${leadVerb}「${primary.factor}」${extraSuffix}，但本场 ${seatCount} 位${speakerNoun}中仅有 ${coveredCount} 位真正提及该维度，建议直接追问或另搜专题原帖。`;
    suggestedPrompt = isPublicDebate
      ? `我重点关注${blindSpotLabel}，但目前各席聊得很少，请结合你们的${evidenceNoun}补充这方面的${takeawayNoun}。`
      : `我非常看重${blindSpotLabel}，但目前大家聊得很少，请结合你们的${evidenceNoun}补充这方面的${takeawayNoun}。`;
  } else if (topMatchedSeats.length >= 2) {
    const topFactorPhrase = formatFactorList(prioritizedFactors);
    const seatHint = `（${topMatchedSeats.map((s) => s.label).join("、")}）`;
    summaryText = isPublicDebate
      ? `按你当前关注重点，建议优先细听「${topMatchedSeats[0].label}」「${topMatchedSeats[1].label}」的论据，同时对比其余席位补齐反面视角。`
      : `按你当前权重，建议优先细听「${topMatchedSeats[0].label}」「${topMatchedSeats[1].label}」的亲历，同时对比其余席位补齐反面视角。`;
    suggestedPrompt = isPublicDebate
      ? prioritizedFactors.length > 0
        ? `我重点关注${topFactorPhrase}，请最相关的两位答主${seatHint}结合${evidenceNoun}，拆解这方面最容易忽略的${takeawayNoun}。`
        : `围绕「${optionA}」与「${optionB}」的讨论，请最相关的两位答主${seatHint}结合${evidenceNoun}，拆解最容易忽略的${takeawayNoun}。`
      : prioritizedFactors.length > 0
        ? `我最看重${topFactorPhrase}，请最相关的两位过来人${seatHint}结合${evidenceNoun}，告诉我这方面最容易忽略的${takeawayNoun}。`
        : `在「${optionA}」和「${optionB}」之间，请最相关的两位过来人${seatHint}结合${evidenceNoun}，告诉我最容易忽略的${takeawayNoun}。`;
  } else if (topMatchedSeats.length === 1) {
    const topFactorPhrase = formatFactorList(prioritizedFactors);
    const seatHint = `（${topMatchedSeats[0].label}）`;
    summaryText = isPublicDebate
      ? `按你当前关注重点，建议优先细听「${topMatchedSeats[0].label}」的论据，同时对比其余席位补齐反面视角。`
      : `按你当前权重，建议优先细听「${topMatchedSeats[0].label}」的亲历，同时对比其余席位补齐反面视角。`;
    suggestedPrompt = isPublicDebate
      ? prioritizedFactors.length > 0
        ? `我重点关注${topFactorPhrase}，请最相关的这位答主${seatHint}结合${evidenceNoun}，拆解这方面最容易忽略的${takeawayNoun}。`
        : `围绕「${optionA}」与「${optionB}」的讨论，请最相关的这位答主${seatHint}结合${evidenceNoun}，拆解最容易忽略的${takeawayNoun}。`
      : prioritizedFactors.length > 0
        ? `我最看重${topFactorPhrase}，请最相关的这位过来人${seatHint}结合${evidenceNoun}，告诉我这方面最容易忽略的${takeawayNoun}。`
        : `在「${optionA}」和「${optionB}」之间，请最相关的这位过来人${seatHint}结合${evidenceNoun}，告诉我最容易忽略的${takeawayNoun}。`;
  } else {
    const topFactorPhrase = formatFactorList(prioritizedFactors);
    summaryText = `按你当前${isPublicDebate ? "关注重点" : "权重"}，本场 ${seats.length} 位${speakerNoun}的原帖均未直接命中对应维度，建议直接追问具体细节或另搜专题原帖。`;
    suggestedPrompt = isPublicDebate
      ? prioritizedFactors.length > 0
        ? `关于${topFactorPhrase}，本场样本目前聊得很少，请各位答主结合${evidenceNoun}补充这方面的${takeawayNoun}。`
        : `围绕「${optionA}」与「${optionB}」的讨论，请各位答主结合${evidenceNoun}补充最容易忽略的${takeawayNoun}。`
      : prioritizedFactors.length > 0
        ? `关于${topFactorPhrase}，本场样本目前聊得很少，请各位过来人结合亲历补充这方面的${takeawayNoun}。`
        : `在「${optionA}」和「${optionB}」之间，请各位过来人结合亲历补充最容易忽略的${takeawayNoun}。`;
  }

  return {
    factorCoverages,
    blindSpotFactors,
    seatScores,
    topSeatIds,
    summaryText,
    suggestedPrompt,
  };
}
