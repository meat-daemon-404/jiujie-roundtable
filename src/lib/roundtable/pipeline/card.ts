import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient } from "@/lib/zhihu/client";
import type { RuntimeContext } from "@/server/runtime";
import { findUnsupportedQuantitativeClaims } from "../citation";
import { isAllowedZhihuUrl } from "../seat-token";
import { extractZhihuQuestionId } from "../url";
import type {
  DecisionCard,
  DilemmaBreakdown,
  FutureLetter,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  ShockTestSummary,
  SourceReference,
  UserLeaningSnapshot,
} from "../types";
import {
  extractCompleteSentenceExcerpt,
  sanitizeContextForEvidenceWhitelist,
} from "./shared";

const RELATED_QUESTIONS_TIMEOUT_MS = 3_500;
const ZHIDA_PERSPECTIVE_TIMEOUT_MS = 4_500;

async function runWithAbortTimeout<T>(
  timeoutMs: number,
  parentSignal: AbortSignal | undefined,
  task: (signal: AbortSignal) => Promise<T>,
  fallbackValue: T
): Promise<T> {
  if (parentSignal?.aborted) return fallbackValue;
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort(parentSignal?.reason);
  parentSignal?.addEventListener("abort", onParentAbort, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      ctrl.abort(new DOMException("Operation timed out", "TimeoutError"));
      resolve(fallbackValue);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      task(ctrl.signal).catch(() => fallbackValue),
      timeoutPromise,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

function dedupeStrings(items: unknown, limit: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= limit) break;
  }
  return out;
}

function dedupeOptionFits(
  items: unknown
): Array<{ option: string; bestFor: string }> {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: Array<{ option: string; bestFor: string }> = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as { option?: unknown; bestFor?: unknown };
    const option = typeof rec.option === "string" ? rec.option.trim() : "";
    const bestFor = typeof rec.bestFor === "string" ? rec.bestFor.trim() : "";
    if (!option || !bestFor || seen.has(option)) continue;
    seen.add(option);
    out.push({ option, bestFor });
    if (out.length >= 4) break;
  }
  return out;
}

function extractOptionBigrams(text: string): string[] {
  const lower = text.trim().toLowerCase();
  const grams = new Set<string>();
  for (const m of lower.matchAll(/[a-z0-9]{2,}/g)) {
    grams.add(m[0]);
  }
  for (const m of lower.matchAll(/[\u4e00-\u9fa5]{2,}/g)) {
    const seg = m[0];
    for (let i = 0; i < seg.length - 1; i += 1) {
      grams.add(seg.slice(i, i + 2));
    }
  }
  return Array.from(grams);
}

function scoreFieldAgainstOption(
  field: string | undefined,
  optLower: string,
  optBigrams: string[],
  exactPts: number,
  includePts: number,
  bigramPts: number
): number {
  const f = (field ?? "").trim().toLowerCase();
  if (!f || !optLower) return 0;
  if (f === optLower) return exactPts;
  if (f.length >= 2 && optLower.length >= 2 && (f.includes(optLower) || optLower.includes(f))) {
    return includePts;
  }
  let score = 0;
  for (const g of optBigrams) {
    if (f.includes(g)) score += bigramPts;
  }
  return score;
}

export function findBestSeatForOption(
  seats: RoundtableSeat[],
  opt: string,
  usedSeatIds?: Set<string>,
  fallbackIdx = 0
): RoundtableSeat | undefined {
  if (seats.length === 0) return undefined;
  const optLower = opt.trim().toLowerCase();
  const optBigrams = extractOptionBigrams(optLower);

  const scored = seats.map((seat, idx) => {
    let bestChosen = 0;
    for (const exp of seat.experiences) {
      const s = scoreFieldAgainstOption(exp.chosenOption, optLower, optBigrams, 100, 60, 15);
      if (s > bestChosen) bestChosen = s;
    }
    const stanceScore = scoreFieldAgainstOption(seat.stanceTag, optLower, optBigrams, 80, 50, 15);
    const labelScore = scoreFieldAgainstOption(seat.label, optLower, optBigrams, 60, 35, 10);
    const total = bestChosen + stanceScore + labelScore;
    return { seat, idx, total };
  });

  const unused = scored.filter((item) => !usedSeatIds?.has(item.seat.seatId));
  let bestUnusedMatch: (typeof scored)[number] | undefined;
  for (const item of unused) {
    if (item.total > 0 && (!bestUnusedMatch || item.total > bestUnusedMatch.total)) {
      bestUnusedMatch = item;
    }
  }
  if (bestUnusedMatch) return bestUnusedMatch.seat;

  if (unused.length > 0) {
    const preferredUnused = unused.find((item) => item.idx === fallbackIdx);
    return (preferredUnused ?? unused[0]).seat;
  }

  let bestAnyMatch: (typeof scored)[number] | undefined;
  for (const item of scored) {
    if (item.total > 0 && (!bestAnyMatch || item.total > bestAnyMatch.total)) {
      bestAnyMatch = item;
    }
  }
  if (bestAnyMatch) return bestAnyMatch.seat;

  return seats[fallbackIdx] ?? seats[0];
}

function isRelatedQuestionRelevant(title: string, breakdown: DilemmaBreakdown): boolean {
  const clean = title.toLowerCase();
  const anchorText = [breakdown.summary, ...breakdown.options, ...breakdown.keyFactors]
    .join(" ")
    .toLowerCase();
  // Extract 2-char CJK bigrams and >=3-char ASCII words from dilemma anchors
  const cjk = anchorText.replace(/[^\u4e00-\u9fa5]/g, "");
  for (let i = 0; i < cjk.length - 1; i++) {
    const bg = cjk.slice(i, i + 2);
    if (bg === "如何" || bg === "还是" || bg === "应该" || bg === "怎么" || bg === "选择" || bg === "值得") {
      continue;
    }
    if (clean.includes(bg)) return true;
  }
  const ascii = anchorText.match(/[a-z0-9]{3,}/g) ?? [];
  return ascii.some((tok) => clean.includes(tok));
}

function mergeRelatedQuestionsWithSeatedSources(
  apiItems: Array<{ title: string; url: string }>,
  sources: SourceReference[],
  sourceQuestionUrl?: string,
  breakdown?: DilemmaBreakdown
): Array<{ title: string; url: string }> {
  const result: Array<{ title: string; url: string }> = [];
  const seenKeys = new Set<string>();
  const primaryQid = sourceQuestionUrl ? extractZhihuQuestionId(sourceQuestionUrl) : null;

  const pushUnique = (title: string, url: string, checkRelevance: boolean) => {
    const cleanTitle = title.replace(/\s*[-—–|｜]\s*知乎\s*$/, "").trim();
    if (!cleanTitle || !isAllowedZhihuUrl(url)) return;
    if (checkRelevance && breakdown && !isRelatedQuestionRelevant(cleanTitle, breakdown)) return;
    const qid = extractZhihuQuestionId(url);
    const key = qid ? `q:${qid}` : `u:${url.trim()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    result.push({ title: cleanTitle, url: url.trim() });
  };

  for (const item of apiItems) {
    pushUnique(item.title, item.url, true);
    if (result.length >= 3) return result;
  }

  const sortedSources = [...sources].sort((a, b) => (b.voteUpCount || 0) - (a.voteUpCount || 0));
  for (const src of sortedSources) {
    const qid = extractZhihuQuestionId(src.url);
    if (!qid || qid === primaryQid) continue;
    pushUnique(src.title, `https://www.zhihu.com/question/${qid}`, false);
    if (result.length >= 3) break;
  }

  return result;
}

export async function generateDecisionCard(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  history: RoundtableTurn[];
  includeZhida?: boolean;
  leaning?: UserLeaningSnapshot;
  resonatedPoints?: ResonatedPoint[];
  testedShocks?: ShockTestSummary[];
  userContext?: string;
  rt?: RuntimeContext;
  signal?: AbortSignal;
}): Promise<{ card: DecisionCard; mode: "llm" | "heuristic" }> {
  const {
    breakdown,
    seats,
    history,
    includeZhida,
    leaning,
    resonatedPoints = [],
    testedShocks = [],
    userContext,
    rt,
    signal,
  } = params;
  const cleanUserContext = userContext?.trim() || undefined;
  const cleanTestedShocks = testedShocks
    .filter((s) => s && typeof s.title === "string" && s.title.trim().length > 0)
    .slice(0, 3)
    .map((s) => ({
      title: s.title.trim().slice(0, 60),
      reactions: (Array.isArray(s.reactions) ? s.reactions : [])
        .filter((r) => r && typeof r.seatLabel === "string" && typeof r.badge === "string")
        .slice(0, 4)
        .map((r) => ({
          seatLabel: r.seatLabel.trim().slice(0, 32),
          badge: r.badge.trim().slice(0, 40),
          tone: r.tone,
        })),
    }));
  const sources = Array.from(
    new Map(seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))).values()
  );
  const validSeatIds = new Set(seats.map((s) => s.seatId));
  const participatingSeatCount = new Set(
    history
      .map((h) => h.seatId ?? h.originSeatId)
      .filter((id): id is string => typeof id === "string" && validSeatIds.has(id))
  ).size;
  const totalSeatCount = seats.length;

  const isDebate = breakdown.topicKind === "public_debate";

  const leaningShiftSummary = leaning
    ? isDebate
      ? leaning.currentValue === leaning.initialValue
        ? `听完圆桌前后，你对「${leaning.leftOption}」与「${leaning.rightOption}」的观点认同倾向停留在 ${leaning.currentValue}%`
        : `你的观点认同倾向从 ${leaning.initialValue}% 移动到了 ${leaning.currentValue}%（更认同「${leaning.currentValue < 45 ? leaning.leftOption : leaning.currentValue > 55 ? leaning.rightOption : "折中观察"}」）`
      : leaning.currentValue === leaning.initialValue
        ? `听完圆桌前后，你对「${leaning.leftOption}」与「${leaning.rightOption}」的倾斜停留在 ${leaning.currentValue}%`
        : `你的内心指针从 ${leaning.initialValue}% 移动到了 ${leaning.currentValue}%（更靠近「${leaning.currentValue < 45 ? leaning.leftOption : leaning.currentValue > 55 ? leaning.rightOption : "折中观察"}」）`
    : undefined;

  const zhihu = createZhihuClient(rt);
  const llm = createLlmClient(rt);

  const seatedFallbackQuestions = mergeRelatedQuestionsWithSeatedSources(
    [],
    sources,
    breakdown.sourceQuestionUrl
  );

  // Skip Zhihu recommendQuestions quota call completely when seated sources already supply >=3 distinct questions
  const relatedPromise: Promise<Array<{ title: string; url: string }>> =
    zhihu.isConfigured && seatedFallbackQuestions.length < 3
      ? runWithAbortTimeout(
          RELATED_QUESTIONS_TIMEOUT_MS,
          signal,
          async (childSignal) => {
            const recQuery =
              breakdown.options.slice(0, 2).join(" ") || breakdown.summary.slice(0, 16);
            const rec = await zhihu.recommendQuestions(recQuery, 3, childSignal);
            const apiItems = (rec.Items || [])
              .filter((it) => it.Title && it.Url && isAllowedZhihuUrl(it.Url))
              .slice(0, 3)
              .map((it) => ({ title: it.Title, url: it.Url }));
            return mergeRelatedQuestionsWithSeatedSources(
              apiItems,
              sources,
              breakdown.sourceQuestionUrl,
              breakdown
            );
          },
          seatedFallbackQuestions
        )
      : Promise.resolve(seatedFallbackQuestions);

  const zhidaPromise: Promise<string | undefined> =
    includeZhida && zhihu.isConfigured
      ? runWithAbortTimeout(
          ZHIDA_PERSPECTIVE_TIMEOUT_MS,
          signal,
          async (childSignal) => {
            const resp = await zhihu.askZhida(
              "zhida-fast-1p5",
              [
                {
                  role: "user",
                  content: isDebate
                    ? `请用 100 字以内客观概括这个公共热议议题最核心的多方争议焦点与判断依据：${breakdown.summary}`
                    : `请用 100 字以内客观概括这个纠结最关键的权衡点：${breakdown.summary}`,
                },
              ],
              childSignal
            );
            return resp.choices?.[0]?.message?.content?.trim();
          },
          undefined
        )
      : Promise.resolve(undefined);

  const safeContextWhitelist = sanitizeContextForEvidenceWhitelist(cleanUserContext);
  const cardEvidenceContext = [
    sanitizeContextForEvidenceWhitelist(breakdown.rawInput),
    sanitizeContextForEvidenceWhitelist(breakdown.summary),
    safeContextWhitelist,
  ]
    .filter(Boolean)
    .join(" ");

  const buildFallbackFutureLetters = (): FutureLetter[] => {
    const opts = breakdown.options.slice(0, 2);
    if (opts.length < 2) return [];
    const usedSeatIds = new Set<string>();
    return opts.map((opt, idx) => {
      const seat = findBestSeatForOption(seats, opt, usedSeatIds, idx) ?? seats[idx] ?? seats[0];
      if (seat) usedSeatIds.add(seat.seatId);
      const exp = seat?.experiences[0];
      const verbatim = exp?.source.excerpt
        ? extractCompleteSentenceExcerpt(exp.source.excerpt, 104)
        : undefined;
      return {
        option: opt,
        title: isDebate
          ? `「${opt}」一线答主 · 核心判断提醒`
          : `走过「${opt}」的知乎过来人 · 回望提醒`,
        verbatimQuote: verbatim,
        sourceAuthor: exp?.source.authorName,
        sourceVotes: exp?.source.voteUpCount,
        letter: isDebate
          ? idx === 0
            ? `站在「${opt}」一线来看，真正决定长期走向的不是热搜声量，而是「${breakdown.keyFactors[0] ?? "一线真实体感"}」能否持续兑现。${seat?.stanceTag ? `结合「${seat.stanceTag}」的亲历视角，` : ""}把关键事实摊在台面上对照看，判断才更扎实。`
            : `从「${opt}」的另一面提醒你：越是看似一边倒的叙事，越要盯紧「${breakdown.keyFactors[1] ?? breakdown.keyFactors[0] ?? "被忽略的隐性代价"}」这个盲区。${seat?.outcomeTag ? `以「${seat.outcomeTag}」的前车之鉴对照反方论据，` : ""}别被短期情绪带着走。`
          : idx === 0
            ? `如果回到当年站在「${opt}」路口的那一晚，最想提醒你的不是“一定能赢”，而是先看清「${breakdown.keyFactors[0] ?? "现实成本与消耗"}」会不会拖垮你的底线。${seat?.stanceTag ? `作为「${seat.stanceTag}」的过来人，` : ""}把最坏情况的退路先写清楚，走这条路才不会边走边慌。`
            : `走过「${opt}」再回头看，真正容易让人事后动摇的，往往不是眼前落差，而是「${breakdown.keyFactors[1] ?? breakdown.keyFactors[0] ?? "机会成本与节奏反差"}」带来的落差感。${seat?.outcomeTag ? `对照「${seat.outcomeTag}」的真实复盘，` : ""}确认自己能接住它的另一面代价，再踏实落子。`,
        groundedSeatLabel:
          seat?.label || (isDebate ? `一线立场席位 ${idx + 1}` : `过来人席位 ${idx + 1}`),
        sourceIds: seat ? seat.experiences.map((e) => e.sourceId).slice(0, 2) : [],
      };
    });
  };

  const sourceById = new Map(sources.map((s) => [s.sourceId, s]));
  const quoteById = new Map(
    seats.flatMap((s) =>
      s.experiences.map((e) => [e.sourceId, `${e.source.title} ${e.source.authorName} ${e.quote}`])
    )
  );
  const normalizeFutureLetters = (raw?: FutureLetter[]): FutureLetter[] => {
    const fallbackLetters = buildFallbackFutureLetters();
    if (!Array.isArray(raw) || raw.length === 0) return fallbackLetters;
    const usedFallbackSeatIds = new Set<string>();
    const cleaned = raw
      .filter(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof item.option === "string" &&
          item.option.trim().length > 0 &&
          typeof item.letter === "string" &&
          item.letter.trim().length >= 24
      )
      .slice(0, 2)
      .map((item, idx): FutureLetter | null => {
        const safeOption = item.option.trim();
        const safeIds = Array.from(
          new Set(
            (Array.isArray(item.sourceIds) ? item.sourceIds : []).filter(
              (id): id is string => typeof id === "string" && sourceById.has(id)
            )
          )
        ).slice(0, 2);
        const fallbackSeat =
          findBestSeatForOption(seats, safeOption, usedFallbackSeatIds, idx) ??
          seats[idx] ??
          seats[0];
        if (fallbackSeat) usedFallbackSeatIds.add(fallbackSeat.seatId);
        const finalIds =
          safeIds.length > 0
            ? safeIds
            : (fallbackSeat?.experiences.map((e) => e.sourceId).slice(0, 2) ?? []);
        const primarySrc = finalIds[0] ? sourceById.get(finalIds[0]) : fallbackSeat?.experiences[0]?.source;
        const backingQuotes = finalIds
          .map((id) => quoteById.get(id) ?? sourceById.get(id)?.excerpt ?? "")
          .filter(Boolean);
        const safeTitle =
          (typeof item.title === "string" ? item.title.trim() : "") ||
          (isDebate
            ? `「${safeOption}」一线答主 · 核心判断提醒`
            : `走过「${safeOption}」的知乎过来人 · 回望提醒`);
        const unsupported = findUnsupportedQuantitativeClaims(
          `${safeTitle} ${item.letter}`,
          backingQuotes,
          cardEvidenceContext
        );
        if (unsupported.length > 0) {
          const matchedFallback =
            fallbackLetters.find((fb) => fb.option === safeOption) ?? fallbackLetters[idx];
          return matchedFallback ?? null;
        }
        return {
          option: safeOption,
          title: safeTitle,
          verbatimQuote: primarySrc?.excerpt
            ? extractCompleteSentenceExcerpt(primarySrc.excerpt, 104)
            : undefined,
          sourceAuthor: primarySrc?.authorName,
          sourceVotes: primarySrc?.voteUpCount,
          letter: item.letter.trim(),
          groundedSeatLabel:
            (typeof item.groundedSeatLabel === "string" ? item.groundedSeatLabel.trim() : "") ||
            fallbackSeat?.label ||
            (isDebate ? "知乎一线答主" : "知乎过来人"),
          sourceIds: finalIds,
        };
      })
      .filter((item): item is FutureLetter => item !== null);
    return cleaned.length > 0 ? cleaned : fallbackLetters;
  };

  const buildHeuristicDecisionCard = (
    relatedQuestions: Array<{ title: string; url: string }>,
    zhidaPerspective: string | undefined
  ): DecisionCard => {
    const usedFitSeatIds = new Set<string>();
    const optionFits = breakdown.options.map((opt, idx) => {
      const matchedSeat = findBestSeatForOption(seats, opt, usedFitSeatIds, idx) ?? seats[idx];
      if (matchedSeat) usedFitSeatIds.add(matchedSeat.seatId);
      return {
        option: opt,
        bestFor:
          matchedSeat?.personaSummary ||
          (isDebate
            ? `更看重「${breakdown.keyFactors[idx % breakdown.keyFactors.length] ?? "长期趋势与一手实证"}」这一判断前提的观察视角`
            : `更看重「${breakdown.keyFactors[idx % breakdown.keyFactors.length] ?? "长期成长"}」并能承受对应代价的人`),
      };
    });
    return {
    dilemmaTitle: breakdown.summary,
    topicKind: breakdown.topicKind,
    topFactors: breakdown.keyFactors.slice(0, 4),
    consensusPoints: isDebate
      ? [
          "各方在核心事实与关键变量上仍有交叉共识，需把一手事实与情绪延伸分开看",
          "单一高赞立场往往只覆盖局部样本，必须对照对立视角才能看清全貌",
        ]
      : [
          "无论走哪条路，提前算清底线成本与可逆退路比盲目押注更重要",
          "别人的高赞成功案例不能直接套用，必须对照自身约束条件做取舍",
        ],
    coreDivergence: isDebate
      ? "这场热议可核验的是已发生的行业数据与一线案例，真正的分歧在于各方看重的评估周期与前提假设不同。"
      : "这场纠结可查清的是行业门槛与现实成本，真正无法替代你拍板的是个人风险偏好与当下承受力。",
    optionFits,
    futureLetters: buildFallbackFutureLetters(),
    commonPitfalls: isDebate
      ? [
          "只看单一高赞立场或热搜切片，忽略反方一手反例与统计口径",
          "把短期舆情情绪直接等同于长期基本面或行业终局",
          "混用不同阶段或不同体量的个案来推导普遍结论",
        ]
      : [
          "只看单一高赞成功案例，忽略幸存者偏差与自身约束条件",
          "为了逃避当下的焦虑匆忙做决定，没有提前设好时间/财务止损线",
          "把家人或他人的期待当成自己的目标，事后容易产生怨气",
        ],
    unverifiedGaps: isDebate
      ? [
          "部分一线内部数据与未公开细节尚未披露，公开讨论无法替代一手信源核验",
          "该议题涉及的行业与技术格局仍在快速演进，长期兑现度仍待时间检验",
        ]
      : [
          "你自身真实的情绪承压极限与家庭底线支持度，任何过来人原帖都无法替你核实",
          "目标行业/岗位未来 1–2 年的动态变化，建议结合最新一线招聘数据再做一次交叉验证",
        ],
    nextStepActions: isDebate
      ? [
          ...(cleanTestedShocks.length > 0
            ? [`对照核查「${cleanTestedShocks[0].title}」这一变数在各派原帖中的真实边界`]
            : []),
          `点开上方 1–2 篇高赞原帖，对照核验「${breakdown.options[0] ?? "主派观点"}」的一手论据`,
          `再深读一篇反方席位原帖，标出最让你意外的 1 个盲区事实`,
          "用 7 天时间观察后续一手进展，不被单一热搜情绪带节奏",
        ].slice(0, 3)
      : [
          ...(cleanTestedShocks.length > 0
            ? [`围绕刚压测的「${cleanTestedShocks[0].title}」，写下你的最低止损退路`]
            : []),
          `今晚花 15 分钟写下选「${breakdown.options[0] ?? "方案 A"}」最坏情况的兜底方案`,
          `找一位真实走过「${breakdown.options[1] ?? "方案 B"}」的前辈或知乎高赞答主深读其复盘`,
          "给自己定一个明确的 7 天决策截止日，避免无限期精神内耗",
        ].slice(0, 3),
    hostNote: isDebate
      ? "热点讨论越喧嚣，越值得把正反两派一线亲历摆在同一张桌上对照看清。"
      : cleanTestedShocks.length > 0
        ? `连「${cleanTestedShocks[0].title}」都提前放到桌上推演过了，把兜底线写清楚，决定权稳稳握在你自己手里。`
        : "没有完美无缺的路，只有你愿意承担其代价、也享受其收获的路。把决定权握在自己手里。",
    zhidaPerspective,
    leaningShiftSummary,
    leaning,
    resonatedPoints,
    ...(cleanTestedShocks.length > 0 ? { testedShocks: cleanTestedShocks } : {}),
    relatedQuestions,
    participatingSeatCount,
    totalSeatCount,
    sources,
    generatedAt: new Date().toISOString(),
  };
  };

  if (!llm.isConfigured) {
    const [relatedQuestions, zhidaPerspective] = await Promise.all([
      relatedPromise,
      zhidaPromise,
    ]);
    return {
      mode: "heuristic",
      card: buildHeuristicDecisionCard(relatedQuestions, zhidaPerspective),
    };
  }

  try {
    // Deduplicate long source excerpts already cited in recent roundtable transcript
    const recentTranscriptTurns = history.slice(-10);
    const citedInTranscript = new Set<string>(
      recentTranscriptTurns.flatMap((t) => (Array.isArray(t.citedSourceIds) ? t.citedSourceIds : []))
    );
    const seenEvidenceIds = new Set<string>();
    const compactSeatEvidence = seats.map((s) => ({
      label: s.label,
      stanceTag: s.stanceTag,
      outcomeTag: s.outcomeTag,
      sources: s.experiences
        .filter((e) => {
          if (seenEvidenceIds.has(e.sourceId)) return false;
          seenEvidenceIds.add(e.sourceId);
          return true;
        })
        .map((e) => ({
          sourceId: e.sourceId,
          author: e.source.authorName,
          excerpt: extractCompleteSentenceExcerpt(
            e.quote,
            citedInTranscript.has(e.sourceId) ? 160 : 300
          ),
        })),
    }));

    const sharedPayload = {
      dilemma: breakdown.summary,
      options: breakdown.options,
      factors: breakdown.keyFactors,
      ...(cleanUserContext ? { userContext: cleanUserContext } : {}),
      leaningShiftSummary,
      resonatedPoints: resonatedPoints.map((r) => `${r.speakerName}: ${r.excerpt}`),
      ...(cleanTestedShocks.length > 0
        ? {
            testedShocks: cleanTestedShocks.map((s) => ({
              title: s.title,
              reactions: s.reactions.map((r) => `${r.seatLabel}: ${r.badge}`),
            })),
          }
        : {}),
      seatEvidence: compactSeatEvidence,
      transcript: recentTranscriptTurns.map((t) => `${t.speakerName}: ${t.content}`),
    };
    const serializedPayload = JSON.stringify(sharedPayload);

    const coreSystemPrompt = isDebate
      ? `你是刘看山，请根据圆桌讨论生成「多方观点复盘卡」前半部分 JSON（仅输出以下核心分析字段）：
若输入包含 userContext 或 testedShocks，请自然呼应。
字段：
- dilemmaTitle: string（≤24字中性议题标题）
- topFactors: string[]（3-4个最关键争论焦点）
- consensusPoints: string[]（1-2句正反两派都承认的事实共识底线，每条≤32字）
- coreDivergence: string（1句话拆透核心分歧本质：哪些是已发生事实，哪些取决于判断前提，≤48字）
- optionFits: Array<{ option: string, bestFor: string }>（每派观点成立的核心前提，bestFor ≤32字）
- commonPitfalls: string[]（3个认知误区，每条≤32字）
- unverifiedGaps: string[]（1-2条公开讨论仍缺口的盲区，每条≤34字）
- hostNote: string（刘看山冷静敏锐的思辨收尾，不说教、不站队，≤50字）`
      : `你是刘看山，请根据圆桌讨论生成「个人决策卡」前半部分 JSON（仅输出以下核心分析字段）：
若输入包含 userContext 或 testedShocks，请重点贴合用户处境与刚压测的变数。
字段：
- dilemmaTitle: string（≤24字标题）
- topFactors: string[]（3-4个最关键考量因素，按重要性排序）
- consensusPoints: string[]（1-2句各派过来人都承认的底线共识，每条≤32字）
- coreDivergence: string（1句话拆透核心分歧本质：客观事实 vs 个人风险/价值取舍，≤48字）
- optionFits: Array<{ option: string, bestFor: string }>（每条路适合什么人，bestFor ≤32字，点出具体约束）
- commonPitfalls: string[]（过来人最常提到的3个坑，每条≤32字）
- unverifiedGaps: string[]（1-2条过来人与AI都替你核实不了的个人盲区，每条≤34字）
- hostNote: string（刘看山温暖敏锐克制的收尾，不说教、不替用户拍板，≤50字）`;

    const actionSystemPrompt = isDebate
      ? `你是刘看山，请根据圆桌讨论与 seatEvidence 生成「多方观点复盘卡」后半部分 JSON（仅输出以下 2 个字段）：
字段：
- futureLetters: Array<{ option: string, title: string, letter: string, groundedSeatLabel: string, sourceIds: string[] }>（恰好 2 条「一线亲历者代表性提醒」，分别对应前 2 个核心立场；70-105 字，严格忠实 seatEvidence 知乎原帖，绝不编造原帖未提及的数值，sourceIds 只能填 seatEvidence 中存在的 sourceId）
- nextStepActions: string[]（2-3条低成本核查一手信源或延伸阅读的具体行动，每条≤32字，呼应 testedShocks 若有）`
      : `你是刘看山，请根据圆桌讨论与 seatEvidence 生成「个人决策卡」后半部分 JSON（仅输出以下 2 个字段）：
严格约束：所有内容必须紧扣用户的核心议题（dilemma）与两个核心备选路径（options[0]、options[1]）。如果某位答主原帖里顺带提到了与用户议题无关的副业/兼职/建站教程等枝节，严禁把这些跑题细节塞进行动清单或时间胶囊里！
字段：
- futureLetters: Array<{ option: string, title: string, letter: string, groundedSeatLabel: string, sourceIds: string[] }>（恰好 2 条「过来人时间胶囊 · 回望提醒」，分别严格对应 options[0] 与 options[1]。严禁假扮“未来的用户本人”！优先挑选立场最贴合该路径的席位答主口吻写 70-105 字，交代回到当年最想提醒后来者的 1 件事，忌模板收尾，绝不编造原帖未提及的数值，sourceIds 只能填 seatEvidence 中存在的 sourceId）
- nextStepActions: string[]（2-3条今晚花15分钟就能立刻做、且直接服务于权衡 options[0] vs options[1] 的低成本验证行动，每条≤32字，呼应 userContext 与 testedShocks 若有，严禁出现与用户议题无关的技能教程或兼职动作）`;

    const runSingleCallFallback = (): Promise<Partial<DecisionCard>> =>
      llm.completeJson<Partial<DecisionCard>>(
        [
          {
            role: "system",
            content: `${coreSystemPrompt}\n\n并同时在同一 JSON 中补充：\n${actionSystemPrompt}`,
          },
          { role: "user", content: serializedPayload },
        ],
        { tier: "main", temperature: 0.55, maxTokens: 1150, timeoutMs: 22_000, signal }
      );

    // Parallel 2-half fast synthesis (~2x faster than single main-tier call) with safe fallback
    const synthesizeCard = async (): Promise<Partial<DecisionCard>> => {
      const [coreRes, actionRes] = await Promise.allSettled([
        llm.completeJson<Partial<DecisionCard>>(
          [
            { role: "system", content: coreSystemPrompt },
            { role: "user", content: serializedPayload },
          ],
          { tier: "fast", temperature: 0.5, maxTokens: 700, timeoutMs: 14_000, signal }
        ),
        llm.completeJson<Partial<DecisionCard>>(
          [
            { role: "system", content: actionSystemPrompt },
            { role: "user", content: serializedPayload },
          ],
          { tier: "fast", temperature: 0.5, maxTokens: 600, timeoutMs: 14_000, signal }
        ),
      ]);

      if (signal?.aborted) {
        throw signal.reason instanceof Error
          ? signal.reason
          : new DOMException("The operation was aborted.", "AbortError");
      }

      const coreVal =
        coreRes.status === "fulfilled" && coreRes.value && typeof coreRes.value === "object"
          ? coreRes.value
          : null;
      const actionVal =
        actionRes.status === "fulfilled" && actionRes.value && typeof actionRes.value === "object"
          ? actionRes.value
          : null;

      if (coreVal && actionVal) {
        return {
          ...coreVal,
          ...(Array.isArray(actionVal.futureLetters) && actionVal.futureLetters.length > 0
            ? { futureLetters: actionVal.futureLetters }
            : {}),
          ...(Array.isArray(actionVal.nextStepActions) && actionVal.nextStepActions.length > 0
            ? { nextStepActions: actionVal.nextStepActions }
            : {}),
        };
      }

      // If core half already supplied a complete object (or one half failed), fallback gracefully
      if (coreVal && !actionVal) {
        try {
          const single = await runSingleCallFallback();
          return {
            ...coreVal,
            ...single,
          };
        } catch {
          return coreVal;
        }
      }

      return runSingleCallFallback();
    };

    const [parsed, relatedQuestions, zhidaPerspective] = await Promise.all([
      synthesizeCard(),
      relatedPromise,
      zhidaPromise,
    ]);

    const parsedTitle =
      typeof parsed.dilemmaTitle === "string" ? parsed.dilemmaTitle.trim() : "";
    const parsedDivergence =
      typeof parsed.coreDivergence === "string" ? parsed.coreDivergence.trim() : "";
    const parsedHostNote =
      typeof parsed.hostNote === "string" ? parsed.hostNote.trim() : "";
    const parsedFactors = dedupeStrings(parsed.topFactors, 4);
    const parsedConsensus = dedupeStrings(parsed.consensusPoints, 2);
    const parsedFits = dedupeOptionFits(parsed.optionFits);
    const parsedPitfalls = dedupeStrings(parsed.commonPitfalls, 3);
    const parsedGaps = dedupeStrings(parsed.unverifiedGaps, 2);
    const parsedActions = dedupeStrings(parsed.nextStepActions, 3);

    return {
      mode: "llm",
      card: {
        dilemmaTitle: parsedTitle || breakdown.summary,
        topicKind: breakdown.topicKind,
        topFactors: parsedFactors.length > 0 ? parsedFactors : breakdown.keyFactors,
        consensusPoints:
          parsedConsensus.length > 0
            ? parsedConsensus
            : isDebate
              ? ["正反两派都认同：应把已发生的一手事实与短期情绪判断分开核验"]
              : ["所有过来人都提醒：先算清现实底线与退路，再决定是否承担试错代价"],
        coreDivergence:
          parsedDivergence ||
          (isDebate
            ? "已披露的行业事实与案例可以交叉核对，真正分歧在于各方看重的评估周期与前提假设。"
            : "客观门槛与现金流可以提前核对，真正的分歧在于你更看重短期确定性还是长期上限。"),
        optionFits:
          parsedFits.length > 0
            ? parsedFits
            : breakdown.options.map((o) => ({
                option: o,
                bestFor: isDebate
                  ? "更看重该立场核心假设与一线实证的观察视角"
                  : "适合与该路径长期收益匹配的人",
              })),
        futureLetters: normalizeFutureLetters(parsed.futureLetters),
        commonPitfalls:
          parsedPitfalls.length > 0
            ? parsedPitfalls
            : isDebate
              ? ["只看单一阵营高赞切片", "把短期热搜情绪当长期定局", "忽略统计口径与反方样本"]
              : ["忽略隐性时间成本", "盲目跟风缺乏止损线", "只听单一立场"],
        unverifiedGaps:
          parsedGaps.length > 0
            ? parsedGaps
            : isDebate
              ? [
                  "部分一线内部数据与未公开细节尚未披露，无法仅凭公开讨论完全核实",
                  "议题涉及的行业或技术格局仍在动态变化，长期结果仍待后续一手进展验证",
                ]
              : [
                  "你自身真实的抗压底线与家庭隐性支持度，需结合自身情况坦诚评估",
                  "具体团队/导师/岗位的当下真实氛围，无法仅凭往年帖子替代一线打听",
                ],
        nextStepActions:
          parsedActions.length > 0
            ? parsedActions
            : isDebate
              ? [
                  `点开上方 1–2 篇高赞原帖，对照核验「${breakdown.options[0] ?? "主派观点"}」的一手论据`,
                  "再深读一篇反方席位原帖，标出最容易被忽略的 1 个反例细节",
                  "持续观察 7 天后续一手进展，不被单一热搜情绪带节奏",
                ]
              : [
                  `今晚花 15 分钟写下「${breakdown.options[0] ?? "首选路径"}」的最坏情况兜底线`,
                  "核对 3 条真实行业数据或前辈复盘，校验最核心的顾虑",
                  "约定 7 天后复盘当前心态，不做情绪化冲动决定",
                ],
        hostNote:
          parsedHostNote ||
          (isDebate
            ? "热点讨论越喧嚣，越值得把正反两派一线亲历摆在同一张桌上对照看清。"
            : "听完过来人的故事，最终的罗盘依然在你手里。"),
        zhidaPerspective,
        leaningShiftSummary,
        leaning,
        resonatedPoints,
        ...(cleanTestedShocks.length > 0 ? { testedShocks: cleanTestedShocks } : {}),
        relatedQuestions,
        participatingSeatCount,
        totalSeatCount,
        sources,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn("[card] LLM synthesis failed, falling back to heuristic:", err);
    const [relatedQuestions, zhidaPerspective] = await Promise.all([
      relatedPromise,
      zhidaPromise,
    ]);
    return {
      mode: "heuristic",
      card: buildHeuristicDecisionCard(relatedQuestions, zhidaPerspective),
    };
  }
}
