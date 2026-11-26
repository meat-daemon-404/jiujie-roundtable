import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient, ZhihuApiError } from "@/lib/zhihu/client";
import type { QuestionAnswerSummaryItem, ZhihuSearchItem } from "@/lib/zhihu/types";
import {
  enforceTurnGrounding,
  findUnsupportedQuantitativeClaims,
  verifyCitations,
} from "./citation";
import { findMatchingPreset } from "./presets";
import { signRoundtableSeats } from "./seat-token";
import { enrichSeatSimilarity } from "./similarity";
import type {
  DecisionCard,
  DilemmaBreakdown,
  EvidenceAudit,
  ExperienceRecord,
  FutureLetter,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  SafetyCheckResult,
  SourceReference,
  UserLeaningSnapshot,
} from "./types";
import { extractZhihuQuestionId, extractZhihuQuestionUrl, stripZhihuUrls } from "./url";

const MARKETING_NOISE = /(培训机构|保过班|私信领取|加微信|点击咨询|陪跑复盘|报班指南|留服代办)/;
const FIRST_PERSON_SIGNAL = /(我当年|我毕业|我工作|我辞职|我考研|我读博|我裸辞|我上岸|亲身|过来人|后悔|庆幸|后来我|我自己|我花了|烧了|放弃了|三年后|五年后|两年后)/;
const REGRET_SIGNAL = /(后悔|坑|失败|落榜|劝退|踩坑|裁员|焦虑|发不出|难找|失利|内耗)/;
const POSITIVE_SIGNAL = /(值得|庆幸|不后悔|上岸|涨薪|满意|幸运|真香|体验卡|成长)/;

export type RoundtableStreamEvent =
  | {
      type: "turn_start";
      turnId: string;
      speakerType: "host" | "seat";
      seatId?: string;
      speakerName: string;
    }
  | { type: "turn_delta"; turnId: string; delta: string }
  | { type: "turn_done"; turn: RoundtableTurn }
  | { type: "safety_block"; safety: SafetyCheckResult }
  | { type: "done"; mode: "llm" | "heuristic" }
  | { type: "error"; message: string };

function extractCompleteSentenceExcerpt(raw: string, maxLen = 104): string {
  const cleaned = cleanExcerpt(raw);
  if (cleaned.length <= maxLen) return cleaned;
  const candidate = cleaned.slice(0, maxLen);
  const lastStop = Math.max(
    candidate.lastIndexOf("。"),
    candidate.lastIndexOf("！"),
    candidate.lastIndexOf("？"),
    candidate.lastIndexOf("!"),
    candidate.lastIndexOf("?")
  );
  if (lastStop >= 26) {
    return candidate.slice(0, lastStop + 1);
  }
  const lastPause = Math.max(candidate.lastIndexOf("，"), candidate.lastIndexOf("；"));
  if (lastPause >= 36) {
    return `${candidate.slice(0, lastPause)}……`;
  }
  return `${candidate}……`;
}

function cleanExcerpt(text: string): string {
  return text.replace(/<\/?em>/gi, "").replace(/\s+/g, " ").trim();
}

const PUBLIC_DEBATE_HINT =
  /(如何评价|怎么评价|怎么看|为何|为什么|逆袭|真相|趋势|前景|热议|怎么看待|怎么理解)/;
const PERSONAL_CHOICE_HINT =
  /(我|自己|纠结|怎么选|该不该|要不要|值不值得|还是|辞职|考研|读博|买房|留学|跳槽|offer|分手|结婚)/i;
const HEARSAY_RUMOR_HINT =
  /(听说|据说|网传|听朋友说|别人说|有人说|网上说|传言|小道消息|坊间|据传)/;

/**
 * Keeps personal constraints (e.g. "我存款只有 3 万") in the numeric whitelist while
 * stripping external hearsay/rumor clauses ("听说某大厂年薪 200 万") so unverified rumors
 * cannot be laundered as grounded Zhihu citations.
 */
export function sanitizeContextForEvidenceWhitelist(userContext?: string): string {
  if (!userContext) return "";
  return userContext
    .split(/[，,。；;！？!\n]+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0 && !HEARSAY_RUMOR_HINT.test(c))
    .join(" ");
}

export function inferTopicKind(rawInput: string): "personal_choice" | "public_debate" {
  const cleaned = stripZhihuUrls(rawInput).trim();
  if (PUBLIC_DEBATE_HINT.test(cleaned) && !PERSONAL_CHOICE_HINT.test(cleaned)) {
    return "public_debate";
  }
  return "personal_choice";
}

export function normalizeQuickContextChips(
  rawChips: unknown,
  keyFactors: string[],
  topicKind: "personal_choice" | "public_debate" = "personal_choice"
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushChip = (raw: string) => {
    const cleaned = raw
      .replace(/^[+＋•·\-\s]+/, "")
      .replace(/[。！!？?…]+$/g, "")
      .trim();
    if (cleaned.length < 4 || cleaned.length > 18) return;
    if (seen.has(cleaned)) return;
    seen.add(cleaned);
    result.push(cleaned);
  };

  if (Array.isArray(rawChips)) {
    for (const item of rawChips) {
      if (typeof item === "string") pushChip(item);
      if (result.length >= 4) break;
    }
  }

  for (const factor of keyFactors) {
    if (result.length >= 3) break;
    const f = factor.trim().slice(0, 10);
    if (!f) continue;
    pushChip(topicKind === "public_debate" ? `更关注「${f}」` : `最看重「${f}」`);
  }

  const fallbacks =
    topicKind === "public_debate"
      ? ["想听一线从业者实话", "想对比长期与短期影响", "想看反方质疑论据"]
      : ["更怕不可逆的试错成本", "想先低成本小步验证", "更在意3年后的成长上限"];

  for (const fb of fallbacks) {
    if (result.length >= 3) break;
    pushChip(fb);
  }

  return result.slice(0, 4);
}

function heuristicBreakdown(rawInput: string): DilemmaBreakdown {
  const trimmed = rawInput.trim();
  const topicKind = inferTopicKind(trimmed);
  const vsParts = trimmed
    .replace(/[？?。！!]/g, " ")
    .split(/还是|或者|vs|VS|，|,/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 18);

  const options =
    vsParts.length >= 2
      ? Array.from(new Set(vsParts.slice(0, 3)))
      : topicKind === "public_debate"
        ? ["看好其长期势能", "警惕隐性泡沫与短板"]
        : ["推进方案 A", "选择更稳妥方案 B"];

  const coreTopic = trimmed.slice(0, 26).replace(/[？?。！!，,]/g, " ").trim();
  const keyFactors =
    topicKind === "public_debate"
      ? ["真实一线体感", "核心驱动力与壁垒", "被忽略的隐性代价", "长期可持续性"]
      : ["长期发展空间", "现实经济与时间成本", "试错与止损余地", "内心真实偏好"];

  return {
    rawInput: trimmed,
    summary: trimmed.length > 60 ? `${trimmed.slice(0, 60)}…` : trimmed,
    options,
    keyFactors,
    userProfile: {
      stage: topicKind === "public_debate" ? "议题思辨" : "关键决策期",
      background: trimmed.slice(0, 40),
    },
    searchQueries: [`${coreTopic} 亲历 体验`, `${options[0]} ${options[1] ?? ""} 过来人`.trim()],
    followUpQuestions:
      topicKind === "public_debate"
        ? ["你更想先听看好派还是质疑派的一线经历？"]
        : [
            "如果两年后回看今天，你最害怕自己因为什么而后悔？",
            "目前有没有硬约束（比如存款、家庭意见、时间截止点）？",
          ],
    topicKind,
    quickContextChips: normalizeQuickContextChips([], keyFactors, topicKind),
  };
}

export async function analyzeDilemma(
  rawInput: string,
  explicitQuestionUrl?: string,
  preferredTopicKind?: "personal_choice" | "public_debate"
): Promise<{
  breakdown: DilemmaBreakdown;
  mode: "llm" | "heuristic";
}> {
  const detectedUrl =
    (explicitQuestionUrl ? extractZhihuQuestionUrl(explicitQuestionUrl) : null) ??
    extractZhihuQuestionUrl(rawInput);
  const noteWithoutUrl = stripZhihuUrls(rawInput);

  let questionAnswerSnippets: string[] = [];
  if (detectedUrl) {
    const zhihu = createZhihuClient();
    if (zhihu.isConfigured) {
      try {
        // Align limit=20 with conveneRoundtable so URL-direct flows hit the 30-min LRU cache in 0ms
        const qa = await zhihu.getQuestionAnswers(detectedUrl, 0, 20);
        questionAnswerSnippets = (qa.Items || [])
          .map((item) => cleanExcerpt(item.Summary || ""))
          .filter((s) => s.length >= 40)
          .slice(0, 6)
          .map((s) => s.slice(0, 220));
      } catch {
        // Fallback smoothly to normal text / search breakdown
      }
    }
  }

  const llm = createLlmClient();
  const baseTextForFallback = noteWithoutUrl.length >= 4 ? noteWithoutUrl : rawInput;
  if (!llm.isConfigured) {
    const fb = heuristicBreakdown(baseTextForFallback);
    const finalKind = preferredTopicKind ?? fb.topicKind ?? "personal_choice";
    return {
      breakdown: {
        ...fb,
        rawInput: rawInput.trim(),
        sourceQuestionUrl: detectedUrl ?? undefined,
        topicKind: finalKind,
        quickContextChips: normalizeQuickContextChips(fb.quickContextChips, fb.keyFactors, finalKind),
      },
      mode: "heuristic",
    };
  }

  try {
    const userPrompt =
      detectedUrl && questionAnswerSnippets.length > 0
        ? JSON.stringify({
            userInput: rawInput.trim(),
            zhihuQuestionUrl: detectedUrl,
            sampleRealAnswersFromThisQuestion: questionAnswerSnippets,
          })
        : rawInput.trim();

    const parsed = await llm.completeJson<Partial<DilemmaBreakdown>>(
      [
        {
          role: "system",
          content: `你是「纠结圆桌」的主持人刘看山的拆解助手。请把用户输入（个人选择纠结，或粘贴的知乎问题链接与真实回答摘录）拆解成 JSON，用于去知乎召集真实“过来人/一线亲历者”入座。
严格输出 JSON 对象，包含字段：
- topicKind: "personal_choice" | "public_debate"（用户面临个人选择时填 "personal_choice"；若输入是行业现象/热点事件/“如何评价”类公共讨论，绝不强行编造个人纠结，填 "public_debate"）
- summary: string（一句话自然概括本场圆桌议题，≤42字；public_debate 用中性探讨口吻，严禁生硬拼凑“纠结押注未来”）
- options: string[]（优先输出 2 个最核心的对立路径/观点阵营，仅当确有三难/中间折中路线时才放第 3 个作为折中项；每个 ≤10字，必须具体可感知，禁止“押注组织资源博弈”等空泛宏观词）
- keyFactors: string[]（3-4个核心权衡维度/焦点，每个≤10字）
- userProfile: { stage?: string, background?: string, constraints?: string[] }
- searchQueries: string[]（恰好 2 条精准知乎站内检索词，偏向搜出真实亲历回答与一线复盘，避免营销号热词）
- followUpQuestions: string[]（1-2句温柔且贴合当前 topicKind 的刘看山追问）
- quickContextChips: string[]（3-4个高度贴合当前议题的完整短标签，每个 6-14 字，不要带省略号，方便用户一键点击补充自身处境或最关心的视角）`,
        },
        { role: "user", content: userPrompt },
      ],
      { tier: "fast", temperature: 0.3, maxTokens: 760 }
    );

    const fallback = heuristicBreakdown(baseTextForFallback);
    const topicKind: "personal_choice" | "public_debate" =
      preferredTopicKind ??
      (parsed.topicKind === "public_debate" || parsed.topicKind === "personal_choice"
        ? parsed.topicKind
        : fallback.topicKind ?? "personal_choice");
    const keyFactors = parsed.keyFactors?.length ? parsed.keyFactors.slice(0, 4) : fallback.keyFactors;
    return {
      mode: "llm",
      breakdown: {
        rawInput: rawInput.trim(),
        summary: parsed.summary || fallback.summary,
        options: parsed.options?.length ? parsed.options.slice(0, 3) : fallback.options,
        keyFactors,
        userProfile: parsed.userProfile || fallback.userProfile,
        searchQueries: parsed.searchQueries?.length
          ? parsed.searchQueries.slice(0, 2)
          : fallback.searchQueries.slice(0, 2),
        followUpQuestions: parsed.followUpQuestions?.length
          ? parsed.followUpQuestions.slice(0, 2)
          : fallback.followUpQuestions,
        sourceQuestionUrl: detectedUrl ?? undefined,
        topicKind,
        quickContextChips: normalizeQuickContextChips(parsed.quickContextChips, keyFactors, topicKind),
      },
    };
  } catch {
    const fb = heuristicBreakdown(baseTextForFallback);
    return {
      breakdown: {
        ...fb,
        rawInput: rawInput.trim(),
        sourceQuestionUrl: detectedUrl ?? undefined,
      },
      mode: "heuristic",
    };
  }
}

function toSourceReference(item: ZhihuSearchItem): SourceReference {
  return {
    sourceId: `zh_${item.ContentID}`,
    title: item.Title.replace(/\s*-\s*知乎$/, "").trim(),
    url: item.Url,
    authorName: item.AuthorName || "知乎用户",
    voteUpCount: item.VoteUpCount || 0,
    commentCount: item.CommentCount || 0,
    authorityLevel: item.AuthorityLevel || "1",
    // Keep public-facing UI excerpt concise while full quote stays server-side for rich LLM grounding
    excerpt: cleanExcerpt(item.ContentText || "").slice(0, 220),
  };
}

function scoreAndClassifyHeuristic(
  items: ZhihuSearchItem[],
  options: string[]
): ExperienceRecord[] {
  const seen = new Set<string>();
  const records: ExperienceRecord[] = [];

  for (const item of items) {
    if (!item.ContentID || seen.has(item.ContentID)) continue;
    seen.add(item.ContentID);

    const text = `${item.Title} ${cleanExcerpt(item.ContentText || "")}`;
    if (text.length < 60) continue;
    if (MARKETING_NOISE.test(text) && (item.VoteUpCount || 0) < 20) continue;

    const isFirstPerson = FIRST_PERSON_SIGNAL.test(text);
    const hasRegret = REGRET_SIGNAL.test(text);
    const hasPos = POSITIVE_SIGNAL.test(text);
    const sentiment: ExperienceRecord["outcomeSentiment"] =
      hasRegret && !hasPos ? "regret" : hasPos && !hasRegret ? "positive" : "mixed";

    const chosenOption =
      options.find((opt) => {
        const key = opt.slice(0, 2);
        return key.length >= 2 && text.includes(key);
      }) || options[records.length % Math.max(1, options.length)] || "亲历路径";

    const voteBoost = Math.min(0.45, Math.log10((item.VoteUpCount || 0) + 1) * 0.16);
    const commentBoost = Math.min(0.15, Math.log10((item.CommentCount || 0) + 1) * 0.08);
    const fpBoost = isFirstPerson ? 0.3 : 0;
    const answerBoost = item.ContentType === "Answer" ? 0.1 : 0;

    const fullCleanText = cleanExcerpt(item.ContentText || "");
    const source = toSourceReference(item);
    records.push({
      sourceId: source.sourceId,
      isFirstPerson,
      hasOutcome: hasRegret || hasPos,
      chosenOption,
      outcomeSentiment: sentiment,
      backgroundTag: item.AuthorBadgeText || (item.ContentType === "Answer" ? "知乎答主" : "知乎专栏作者"),
      keyTakeaway: source.excerpt.slice(0, 90),
      // P1-8: retain up to 800 chars server-side so veterans capture full outcomes & trade-offs
      quote: fullCleanText.slice(0, 800),
      credibilityScore: Number((voteBoost + commentBoost + fpBoost + answerBoost).toFixed(3)),
      source,
    });
  }

  return records.sort((a, b) => b.credibilityScore - a.credibilityScore);
}

function clusterIntoSeatsHeuristic(
  records: ExperienceRecord[],
  options: string[]
): RoundtableSeat[] {
  const buckets: Array<{
    key: string;
    label: string;
    stanceTag: string;
    outcomeTag: string;
    predicate: (r: ExperienceRecord, idx: number) => boolean;
  }> = [
    {
      key: "opt0_pos",
      label: `${options[0] ?? "路径 A"}·正向亲历`,
      stanceTag: options[0] ?? "路径 A",
      outcomeTag: "觉得值得",
      predicate: (r) => r.chosenOption === options[0] && r.outcomeSentiment !== "regret",
    },
    {
      key: "opt0_reg",
      label: `${options[0] ?? "路径 A"}·踩坑复盘`,
      stanceTag: options[0] ?? "路径 A",
      outcomeTag: "提醒避坑",
      predicate: (r) => r.outcomeSentiment === "regret",
    },
    {
      key: "opt1_pos",
      label: `${options[1] ?? "另一条路"}·过来人`,
      stanceTag: options[1] ?? "路径 B",
      outcomeTag: "走出新路",
      predicate: (r) => Boolean(options[1]) && r.chosenOption === options[1],
    },
    {
      key: "mixed",
      label: "冷静折中·多维对照",
      stanceTag: options[2] ?? "折中视角",
      outcomeTag: "利弊权衡",
      predicate: () => true,
    },
  ];

  const used = new Set<string>();
  const seats: RoundtableSeat[] = [];

  for (const b of buckets) {
    const matched = records.filter((r, i) => !used.has(r.sourceId) && b.predicate(r, i)).slice(0, 2);
    if (matched.length === 0) continue;
    for (const m of matched) used.add(m.sourceId);

    seats.push({
      seatId: `seat_${seats.length + 1}`,
      label: b.label,
      stanceTag: b.stanceTag,
      outcomeTag: b.outcomeTag,
      personaSummary: `${matched[0].source.authorName} 等人的真实知乎分享（${matched[0].source.voteUpCount} 赞）`,
      experiences: matched,
    });
  }

  let idx = 0;
  while (seats.length < 4 && idx < records.length) {
    const r = records[idx++];
    if (used.has(r.sourceId)) continue;
    used.add(r.sourceId);
    seats.push({
      seatId: `seat_${seats.length + 1}`,
      label: r.outcomeSentiment === "regret" ? "避坑提醒者" : "另一位亲历者",
      stanceTag: r.chosenOption,
      outcomeTag: r.outcomeSentiment === "regret" ? "踩过坑" : "实战分享",
      personaSummary: `${r.source.authorName} 的知乎分享（${r.source.voteUpCount} 赞）`,
      experiences: [r],
    });
  }

  return seats.slice(0, 4);
}

function questionAnswersToRecords(
  items: QuestionAnswerSummaryItem[],
  questionUrl: string,
  questionTitle: string,
  options: string[]
): ExperienceRecord[] {
  const qid = extractZhihuQuestionId(questionUrl) || "topic";
  const seen = new Set<string>();
  const records: ExperienceRecord[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const token = item.ContentToken || `${qid}_${i + 1}`;
    if (seen.has(token)) continue;
    seen.add(token);

    const excerpt = cleanExcerpt(item.Summary || "");
    if (excerpt.length < 50) continue;
    if (MARKETING_NOISE.test(excerpt)) continue;

    const isFirstPerson = FIRST_PERSON_SIGNAL.test(excerpt);
    const hasRegret = REGRET_SIGNAL.test(excerpt);
    const hasPos = POSITIVE_SIGNAL.test(excerpt);
    const sentiment: ExperienceRecord["outcomeSentiment"] =
      hasRegret && !hasPos ? "regret" : hasPos && !hasRegret ? "positive" : "mixed";

    const chosenOption =
      options.find((opt) => {
        const key = opt.slice(0, 2);
        return key.length >= 2 && excerpt.includes(key);
      }) || options[records.length % Math.max(1, options.length)] || "原题观点";

    const source: SourceReference = {
      sourceId: `zh_ans_${token}`,
      title: questionTitle || `知乎问题 #${qid}`,
      url: item.Url || questionUrl,
      authorName: `原问题答主 #${records.length + 1}`,
      voteUpCount: 0,
      commentCount: 0,
      authorityLevel: "1",
      excerpt: excerpt.slice(0, 360),
    };

    records.push({
      sourceId: source.sourceId,
      isFirstPerson,
      hasOutcome: hasRegret || hasPos,
      chosenOption,
      outcomeSentiment: sentiment,
      backgroundTag: "原问题直连答主",
      keyTakeaway: source.excerpt.slice(0, 90),
      quote: source.excerpt,
      credibilityScore: Number((0.72 + (isFirstPerson ? 0.18 : 0) + Math.max(0, 0.1 - i * 0.005)).toFixed(3)),
      source,
    });
  }

  return records;
}

function detectSampleSkewWarning(candidates?: ExperienceRecord[]): string | undefined {
  if (!candidates || candidates.length < 4) return undefined;
  let regretCount = 0;
  let positiveCount = 0;
  for (const c of candidates) {
    if (c.outcomeSentiment === "regret") regretCount += 1;
    else if (c.outcomeSentiment === "positive") positiveCount += 1;
  }
  const regretRatio = regretCount / candidates.length;
  const positiveRatio = positiveCount / candidates.length;
  if (regretRatio >= 0.75) {
    return `⚠️ 样本偏斜提示：本次知乎实查的 ${candidates.length} 篇候选中约 ${Math.round(regretRatio * 100)}% 偏踩坑/劝退（社区天然更容易聚集吐槽帖），已如实呈现，请注意抱怨偏差，勿仅凭单一社区样本拍板。`;
  }
  if (positiveRatio >= 0.75) {
    return `⚠️ 样本偏斜提示：本次知乎实查的 ${candidates.length} 篇候选中约 ${Math.round(positiveRatio * 100)}% 偏正向分享（高赞帖易含幸存者偏差），请重点留意避坑与代价边界。`;
  }
  return undefined;
}

function buildEvidenceAudit(
  seats: RoundtableSeat[],
  rawFetched: number,
  dedupOrFiltered: number,
  candidatesKept: number,
  candidates?: ExperienceRecord[]
): EvidenceAudit {
  const uniqueSources = Array.from(
    new Map(seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e]))).values()
  );
  const firstPersonCount = uniqueSources.filter((e) => e.isFirstPerson).length;
  const totalVotes = uniqueSources.reduce((sum, e) => sum + (e.source.voteUpCount || 0), 0);
  const safeCandidates = Math.max(candidatesKept, uniqueSources.length);
  const sampleSkewWarning = detectSampleSkewWarning(candidates);
  return {
    rawFetched: Math.max(rawFetched, safeCandidates + Math.max(0, dedupOrFiltered)),
    dedupOrFiltered: Math.max(0, dedupOrFiltered),
    candidatesKept: safeCandidates,
    firstPersonCount,
    seatSourceCount: uniqueSources.length,
    totalVotes,
    ...(sampleSkewWarning ? { sampleSkewWarning } : {}),
  };
}

export async function conveneRoundtable(
  breakdown: DilemmaBreakdown,
  followUpNote?: string,
  options?: { preferPresetId?: string }
): Promise<{
  seats: RoundtableSeat[];
  sources: SourceReference[];
  evidenceAudit: EvidenceAudit;
  seatSignature: string;
  degraded: boolean;
  degradedReason?: string;
  mode: "live_question_url" | "live_llm" | "live_heuristic" | "preset_instant" | "preset_fallback";
}> {
  if (options?.preferPresetId) {
    const preset = findMatchingPreset(options.preferPresetId, breakdown.rawInput);
    if (preset && preset.id === options.preferPresetId && preset.isRealZhihuPack) {
      const enriched = enrichSeatSimilarity(preset.seats, breakdown, {
        followUpNote,
        hasUserBackground: false,
      });
      const sources = enriched.flatMap((s) => s.experiences.map((e) => e.source));
      const audit =
        preset.evidenceAudit ?? buildEvidenceAudit(enriched, sources.length, 0, sources.length);
      return {
        seats: enriched,
        sources,
        evidenceAudit: audit,
        seatSignature: signRoundtableSeats(enriched),
        degraded: false,
        mode: "preset_instant",
      };
    }
  }

  const zhihu = createZhihuClient();

  if (!zhihu.isConfigured) {
    const fallback = findMatchingPreset(undefined, breakdown.rawInput);
    const enriched = enrichSeatSimilarity(fallback.seats, breakdown, {
      followUpNote,
      hasUserBackground: Boolean(followUpNote?.trim()),
    });
    const sources = enriched.flatMap((s) => s.experiences.map((e) => e.source));
    const audit =
      fallback.evidenceAudit ?? buildEvidenceAudit(enriched, sources.length, 0, sources.length);
    return {
      seats: enriched,
      sources,
      evidenceAudit: audit,
      seatSignature: signRoundtableSeats(enriched),
      degraded: true,
      degradedReason: "当前为离线示例模式，展示预置真实知乎原帖圆桌供体验。",
      mode: "preset_fallback",
    };
  }

  try {
    let directRawCount = 0;
    let directRecords: ExperienceRecord[] = [];
    if (breakdown.sourceQuestionUrl) {
      try {
        const qa = await zhihu.getQuestionAnswers(breakdown.sourceQuestionUrl, 0, 20);
        directRawCount = (qa.Items || []).length;
        directRecords = questionAnswersToRecords(
          qa.Items || [],
          breakdown.sourceQuestionUrl,
          breakdown.summary,
          breakdown.options
        );
      } catch {
        // Fall back smoothly to zhihu_search below
      }
    }

    const usedDirectQuestionUrl = directRecords.length >= 4;
    const allItems: ZhihuSearchItem[] = [];
    if (directRecords.length < 8) {
      // 2 high-signal search queries yield ~20 real Zhihu posts — 33% faster & lower quota burn
      const queries = breakdown.searchQueries.slice(0, usedDirectQuestionUrl ? 1 : 2);
      for (const q of queries) {
        const res = await zhihu.zhihuSearch(q, 10);
        allItems.push(...(res.Items || []));
      }
    }

    const rawFetched = directRawCount + allItems.length;
    const searchRecords = scoreAndClassifyHeuristic(allItems, breakdown.options);
    const mergedMap = new Map<string, ExperienceRecord>();
    for (const r of [...directRecords, ...searchRecords]) {
      if (!mergedMap.has(r.sourceId)) mergedMap.set(r.sourceId, r);
    }
    const validCandidates = Array.from(mergedMap.values());
    const dedupOrFiltered = Math.max(0, rawFetched - validCandidates.length);
    const ranked = validCandidates.slice(0, 14);

    if (ranked.length === 0) {
      const fallback = findMatchingPreset(undefined, breakdown.rawInput);
      const enriched = enrichSeatSimilarity(fallback.seats, breakdown, {
        followUpNote,
        hasUserBackground: false,
      });
      const sources = enriched.flatMap((s) => s.experiences.map((e) => e.source));
      const audit =
        fallback.evidenceAudit ?? buildEvidenceAudit(enriched, sources.length, 0, sources.length);
      return {
        seats: enriched,
        sources,
        evidenceAudit: audit,
        seatSignature: signRoundtableSeats(enriched),
        degraded: true,
        degradedReason: "当前检索词未命中足够的知乎回答，已切换预置真实示例供体验，建议换个更具体的说法再试。",
        mode: "preset_fallback",
      };
    }

    const llm = createLlmClient();

    if (llm.isConfigured && ranked.length >= 2) {
      try {
        const compactList = ranked.map((r) => ({
          sourceId: r.sourceId,
          title: r.source.title,
          votes: r.source.voteUpCount,
          author: r.source.authorName,
          excerpt: r.quote.slice(0, 320),
        }));

        const clustered = await llm.completeJson<{
          seats: Array<{
            label: string;
            stanceTag: string;
            outcomeTag: string;
            hasOutcome?: boolean;
            personaSummary: string;
            matchReason?: string;
            sourceIds: string[];
          }>;
        }>(
          [
            {
              role: "system",
              content: `你是「纠结圆桌」的席位聚类引擎。根据用户纠结和知乎真实回答摘要列表，选出 3-4 个观点/结局有明显差异的“过来人”席位。
严格要求：
1. 只能使用输入里真实存在的 sourceId，每个席位绑定 1-3 个 sourceId，尽量不重复分配。
2. 优先选择亲历型、有结果交代、非营销号的回答；如果原帖未明确交代最终结局，hasOutcome 填 false 且 outcomeTag 诚实标为“过程分享”，严禁编造结局。
3. 输出 JSON: { "seats": [{ "label": "≤10字席位名", "stanceTag": "≤6字选择", "outcomeTag": "≤6字结局或过程分享", "hasOutcome": true/false, "personaSummary": "≤28字简介", "matchReason": "≤16字说明与用户背景的契合点（无明显契合则留空）", "sourceIds": ["zh_..."] }] }`,
            },
            {
              role: "user",
              content: JSON.stringify({
                dilemma: breakdown.summary,
                userProfile: breakdown.userProfile,
                options: breakdown.options,
                followUpNote: followUpNote || "",
                candidates: compactList,
              }),
            },
          ],
          { tier: "fast", temperature: 0.3, maxTokens: 1000 }
        );

        const byId = new Map(ranked.map((r) => [r.sourceId, r]));
        const llmSeats: RoundtableSeat[] = [];

        for (const s of clustered.seats || []) {
          const exps = (s.sourceIds || [])
            .map((id) => byId.get(id))
            .filter((x): x is ExperienceRecord => Boolean(x));
          if (exps.length === 0) continue;
          const honestOutcome = s.hasOutcome === false ? "过程分享" : s.outcomeTag || "过程分享";
          llmSeats.push({
            seatId: `seat_${llmSeats.length + 1}`,
            label: s.label || `过来人 ${llmSeats.length + 1}`,
            stanceTag: s.stanceTag || exps[0].chosenOption,
            outcomeTag: honestOutcome,
            personaSummary: s.personaSummary || exps[0].keyTakeaway.slice(0, 28),
            matchReason: s.matchReason?.trim() || undefined,
            experiences: exps,
          });
        }

        if (llmSeats.length >= 2) {
          const enrichedSeats = enrichSeatSimilarity(llmSeats.slice(0, 4), breakdown, {
            followUpNote,
            hasUserBackground: true,
          });
          const allSources = Array.from(
            new Map(
              enrichedSeats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))
            ).values()
          );
          return {
            seats: enrichedSeats,
            sources: allSources,
            evidenceAudit: buildEvidenceAudit(
              enrichedSeats,
              rawFetched,
              dedupOrFiltered,
              validCandidates.length,
              validCandidates
            ),
            seatSignature: signRoundtableSeats(enrichedSeats),
            degraded: false,
            mode: usedDirectQuestionUrl ? "live_question_url" : "live_llm",
          };
        }
      } catch {
        // Fall through cleanly to heuristic clustering on live Zhihu results
      }
    }

    const seats = enrichSeatSimilarity(
      clusterIntoSeatsHeuristic(ranked, breakdown.options),
      breakdown,
      { followUpNote, hasUserBackground: true }
    );
    const sources = Array.from(
      new Map(seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))).values()
    );
    return {
      seats,
      sources,
      evidenceAudit: buildEvidenceAudit(
        seats,
        rawFetched,
        dedupOrFiltered,
        validCandidates.length,
        validCandidates
      ),
      seatSignature: signRoundtableSeats(seats),
      degraded: false,
      mode: usedDirectQuestionUrl ? "live_question_url" : "live_heuristic",
    };
  } catch (err) {
    const isRateLimit = err instanceof ZhihuApiError && err.isRateLimited;
    const fallback = findMatchingPreset(undefined, breakdown.rawInput);
    const enriched = enrichSeatSimilarity(fallback.seats, breakdown, {
      followUpNote,
      hasUserBackground: false,
    });
    const sources = enriched.flatMap((s) => s.experiences.map((e) => e.source));
    const audit =
      fallback.evidenceAudit ?? buildEvidenceAudit(enriched, sources.length, 0, sources.length);
    return {
      seats: enriched,
      sources,
      evidenceAudit: audit,
      seatSignature: signRoundtableSeats(enriched),
      degraded: true,
      degradedReason: isRateLimit
        ? "知乎开放平台当前触发限流或额度上限（30001），已切换预置真实示例供继续体验。"
        : "知乎接口暂时超时或不可用，已切换预置示例，稍后可重试实时召集。",
      mode: "preset_fallback",
    };
  }
}

export async function* streamRoundtableTurns(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  history: RoundtableTurn[];
  userMessage?: string;
  userContext?: string;
  targetSeatId?: string;
  roundIndex: number;
  mode?: "normal" | "clash";
  leaning?: UserLeaningSnapshot;
  /** Number of seats to speak in roundIndex === 0 (default 2 for fast opening clash; 4 for full eval) */
  openingSeatCount?: number;
  signal?: AbortSignal;
}): AsyncGenerator<RoundtableStreamEvent, void, unknown> {
  const {
    breakdown,
    seats,
    history,
    userMessage,
    userContext,
    targetSeatId,
    roundIndex,
    mode = "normal",
    leaning,
    openingSeatCount = 2,
    signal,
  } = params;
  const llm = createLlmClient();

  const pickClashPair = (): RoundtableSeat[] => {
    if (seats.length <= 2) return seats;
    const pos = seats.find((s) => s.experiences[0]?.outcomeSentiment === "positive");
    const reg = seats.find(
      (s) => s.seatId !== pos?.seatId && s.experiences[0]?.outcomeSentiment === "regret"
    );
    if (pos && reg) return [pos, reg];
    const diffStance = seats.find((s) => s.seatId !== seats[0].seatId && s.stanceTag !== seats[0].stanceTag);
    if (diffStance) return [seats[0], diffStance];
    return [seats[0], seats[1]];
  };

  const spokenIdsInHistory = new Set(
    history.filter((h) => h.speakerType === "seat" && h.seatId).map((h) => h.seatId as string)
  );
  const unspokenSeats = seats.filter((s) => !spokenIdsInHistory.has(s.seatId));

  const targetSeats =
    mode === "clash"
      ? pickClashPair()
      : targetSeatId
        ? seats.filter((s) => s.seatId === targetSeatId)
        : roundIndex === 0
          ? openingSeatCount >= 4
            ? seats.slice(0, 4)
            : pickClashPair()
          : unspokenSeats.length > 0
            ? unspokenSeats.slice(0, 2)
            : seats.slice(roundIndex % 2 === 1 ? 0 : 2, roundIndex % 2 === 1 ? 2 : 4).length > 0
              ? seats.slice(roundIndex % 2 === 1 ? 0 : 2, roundIndex % 2 === 1 ? 2 : 4)
              : seats.slice(0, 2);

  const leaningHint = leaning
    ? `用户当前内心倾向：在「${leaning.leftOption}」(0%) 与「${leaning.rightOption}」(100%) 之间偏向 ${leaning.currentValue}%（刚开桌时为 ${leaning.initialValue}%）。`
    : "";
  const contextHint = userContext?.trim()
    ? `用户补充的个人处境与关注重点：${userContext.trim()}。`
    : "";

  if (!llm.isConfigured) {
    const hostId = `host_${Date.now()}`;
    const hostContent = userMessage
      ? `收到你的追问：“${userMessage}”。我请对应席位的过来人结合他们在知乎上的亲身经历来回应你。`
      : `欢迎来到纠结圆桌！围绕「${breakdown.summary}」，我帮你从知乎请来了 ${seats.length} 位走过不同路的过来人。我们先听听他们各自怎么说。`;
    yield { type: "turn_start", turnId: hostId, speakerType: "host", speakerName: "刘看山（圆桌主持）" };
    yield { type: "turn_delta", turnId: hostId, delta: hostContent };
    yield {
      type: "turn_done",
      turn: {
        turnId: hostId,
        speakerType: "host",
        speakerName: "刘看山（圆桌主持）",
        content: hostContent,
        citedSourceIds: [],
      },
    };

    for (const [idx, seat] of targetSeats.entries()) {
      const exp = seat.experiences[0];
      if (!exp) continue;
      const tid = `${seat.seatId}_${Date.now()}_${idx}`;
      const rawContent = `站在「${seat.stanceTag} · ${seat.outcomeTag}」的角度，知乎答主「${exp.source.authorName}」（${exp.source.voteUpCount} 赞）在《${exp.source.title}》里提到：“${exp.quote.slice(0, 150)}……” [来源:${exp.sourceId}]`;
      yield {
        type: "turn_start",
        turnId: tid,
        speakerType: "seat",
        seatId: seat.seatId,
        speakerName: seat.label,
      };
      yield { type: "turn_delta", turnId: tid, delta: rawContent };
      const guarded = enforceTurnGrounding(
        {
          turnId: tid,
          speakerType: "seat",
          seatId: seat.seatId,
          speakerName: seat.label,
          content: rawContent,
          citedSourceIds: [exp.sourceId],
        },
        new Set(seat.experiences.map((e) => e.sourceId))
      );
      yield { type: "turn_done", turn: guarded };
    }

    yield { type: "done", mode: "heuristic" };
    return;
  }

  const emittedTurns: RoundtableTurn[] = [];

  // 1. Host turn (streamed)
  const isDebate = breakdown.topicKind === "public_debate";
  const hostId = `host_${Date.now()}`;
  const hostPrompt =
    mode === "clash" && targetSeats.length >= 2
      ? `现在进入圆桌「1v1 观点交锋」环节！请作为主持人刘看山，用 1-2 句（≤70字）直接挑起「${targetSeats[0].label}」（${targetSeats[0].stanceTag}/${targetSeats[0].outcomeTag}）与「${targetSeats[1].label}」（${targetSeats[1].stanceTag}/${targetSeats[1].outcomeTag}）之间最核心的现实矛盾，请两位针锋相对地各亮底牌。${contextHint}${leaningHint}`
      : userMessage
        ? `用户刚才插话/追问：“${userMessage}”。${contextHint}${leaningHint}作为温暖理性的知乎主持人刘看山，用 1-2 句（≤65字）回应用户关注点，并引出接下来的知乎亲历者分享。${isDebate ? "保持多视角中立，不做单边定性。" : "不要替用户做决定。"}`
        : roundIndex === 0
          ? isDebate
            ? `本场知乎热议议题：“${breakdown.summary}”。${contextHint}${leaningHint}作为知乎主持人刘看山，用 2 句（≤80字）自然开场，点出各方争论最核心的焦点，请已入座的 ${seats.length} 位一线亲历者与业内答主各抒己见。`
            : `用户纠结：“${breakdown.summary}”。${contextHint}${leaningHint}作为知乎主持人刘看山，用 2 句（≤80字）温柔开场，点出这个选择最核心的分歧，请已入座的 ${seats.length} 位过来人开聊。`
          : `围绕本场议题“${breakdown.summary}”，${contextHint}${leaningHint}请作为刘看山点出上一轮最尖锐的 1 个观点交锋点（≤65字），并点名下一组亲历者回应或反驳。`;

  yield {
    type: "turn_start",
    turnId: hostId,
    speakerType: "host",
    speakerName: "刘看山（圆桌主持）",
  };

  let hostAcc = "";
  try {
    for await (const delta of llm.streamComplete(
      [
        {
          role: "system",
          content: "你是知乎吉祥物刘看山，担任「纠结圆桌」主持人。语气真诚、有陪伴感、克制、不讲空洞鸡汤。",
        },
        { role: "user", content: hostPrompt },
      ],
      { tier: "fast", temperature: 0.7, maxTokens: 220, timeoutMs: 12_000, signal }
    )) {
      hostAcc += delta;
      yield { type: "turn_delta", turnId: hostId, delta };
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    if (!hostAcc.trim()) {
      hostAcc =
        mode === "clash" && targetSeats.length >= 2
          ? `下面进入 1v1 交锋环节，请「${targetSeats[0].label}」与「${targetSeats[1].label}」各自亮出最核心的现实代价，不绕弯子直接碰撞！`
          : userMessage
            ? `收到你的追问，我请对应席位的过来人结合他们在知乎上的亲身经历直接回应你。`
            : roundIndex === 0
              ? `欢迎入座纠结圆桌！围绕「${breakdown.summary}」，我请来了 ${seats.length} 位走过不同路的知乎过来人，先听听他们各自的亲身经历。`
              : `听完刚才的交锋，我们继续把分歧往深里聊，请下一组过来人亮出另一面的真实代价。`;
      yield { type: "turn_delta", turnId: hostId, delta: hostAcc };
    }
  }

  const hostTurn: RoundtableTurn = {
    turnId: hostId,
    speakerType: "host",
    speakerName: "刘看山（圆桌主持）",
    content: hostAcc.trim(),
    citedSourceIds: [],
  };
  emittedTurns.push(hostTurn);
  yield { type: "turn_done", turn: hostTurn };

  // 2. Seat turns — debate chemistry + strict per-seat source isolation + single self-repair pass
  for (const [idx, seat] of targetSeats.entries()) {
    const allowedIds = new Set(seat.experiences.map((e) => e.sourceId));
    const allowedTagList = seat.experiences.map((e) => `[来源:${e.sourceId}]`).join("、");
    const sourceContext = seat.experiences
      .map(
        (e) =>
          `[来源:${e.sourceId}] 标题：《${e.source.title}》 作者：${e.source.authorName}（${e.source.voteUpCount}赞）\n正文摘要：${e.quote}`
      )
      .join("\n\n");

    const priorSeatTurn = [...history, ...emittedTurns]
      .reverse()
      .find((t) => t.speakerType === "seat" && t.seatId !== seat.seatId);

    const recentTranscript = [...history.slice(-4), ...emittedTurns]
      .map((t) => `${t.speakerName}：${t.content}`)
      .join("\n");

    const tid = `${seat.seatId}_${Date.now()}_${idx}`;
    yield {
      type: "turn_start",
      turnId: tid,
      speakerType: "seat",
      seatId: seat.seatId,
      speakerName: seat.label,
    };

    const isStressTest = Boolean(userMessage && userMessage.includes("压力测试"));
    const debateInstruction =
      mode === "clash"
        ? idx === 0
          ? `这是 1v1 锋芒交锋！请直接向对面席位「${targetSeats[1]?.label ?? "对手"}」抛出一个最现实、最扎心的质疑，并用你亲历的事实支撑。`
          : `这是 1v1 锋芒交锋！请直接点名反驳刚才「${targetSeats[0]?.label ?? "前一位"}」的说法，指出对方没看到的另一面现实代价，并用你的亲历举证。`
        : isStressTest
          ? "当前处于「压力测试」推演环节：请仅结合你原帖中真实出现过的风险、缓冲条件或代价来回应这个极端假设；若原帖未涉及该极端场景，请坦诚说明自己经历的边界，绝不编造未经验证的细节。"
          : priorSeatTurn
            ? `请先自然呼应或温和反驳刚才「${priorSeatTurn.speakerName}」的一个具体观点，再切入你自己的亲历视角，让圆桌有真实的面对面交锋感。`
            : "你是本轮首位发言的过来人，请直接抛出你最真实、最有冲击力的亲历感受。";

    const seatMessages = [
      {
        role: "system" as const,
        content: `你在「纠结圆桌」中代表席位「${seat.label}」（${seat.stanceTag} / ${seat.outcomeTag}）。
硬性规则（违反会直接被系统拦截降级）：
1. 你只能转述或引用下方【可用知乎原帖】中真实出现的经历、细节和观点；严禁编造原帖未提及的具体金额、年限、公司名、学历或结果，不确定的细节请用原帖原有表述带过。
2. 发言中必须至少包含一次精确的引用标记，且只能从以下允许标记中选择：${allowedTagList}。请把标记紧跟在对应经历句末（例如：……${seat.experiences[0] ? `[来源:${seat.experiences[0].sourceId}]` : ""}）。
3. ${debateInstruction}
4. 语气像真实的知乎高赞答主围坐聊天，坦诚有温度、不打官腔，字数控制在 90-140 字。`,
      },
      {
        role: "user" as const,
        content: `${isDebate ? "本场热议议题" : "用户纠结"}：${breakdown.summary}
${contextHint ? `${contextHint}（仅可将其作为回应用户的对话背景，严禁把用户听说的外部传闻或未经证实数字转述为知乎原帖数据。）` : ""}
${leaningHint}
${userMessage ? `用户最新追问：${userMessage}` : ""}
近期圆桌对话：\n${recentTranscript}

【可用知乎原帖（你唯一允许引用的事实来源）】：
${sourceContext}`,
      },
    ];

    let seatAcc = "";
    try {
      for await (const delta of llm.streamComplete(seatMessages, {
        tier: "main",
        temperature: 0.6,
        maxTokens: 360,
        timeoutMs: 18_000,
        signal,
      })) {
        seatAcc += delta;
        yield { type: "turn_delta", turnId: tid, delta };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Graceful per-seat fallback so one transient model hiccup never aborts the table
      const fallbackExp = seat.experiences[0];
      if (fallbackExp) {
        seatAcc = `（网络稍有波动，先为你摘录本席核心原帖观点）知乎答主「${fallbackExp.source.authorName}」提到：“${fallbackExp.quote.slice(0, 120)}……” [来源:${fallbackExp.sourceId}]`;
        yield { type: "turn_delta", turnId: tid, delta: seatAcc };
      }
    }

    let finalSeatContent = seatAcc.trim();
    const initialCheck = verifyCitations(finalSeatContent, allowedIds);
    const seatEvidenceQuotes = seat.experiences.map((e) => `${e.source.title} ${e.quote}`);
    const safeContextForWhitelist = sanitizeContextForEvidenceWhitelist(userContext);
    const userEvidenceContext = `${breakdown.rawInput} ${breakdown.summary} ${sanitizeContextForEvidenceWhitelist(userMessage)} ${safeContextForWhitelist}`;
    const unsupportedClaims = findUnsupportedQuantitativeClaims(
      finalSeatContent,
      seatEvidenceQuotes,
      userEvidenceContext
    );
    let remainingUnsupported = unsupportedClaims;
    let repairedFromDraft = false;

    // Single fast self-repair pass if citation tag is missing OR ungrounded numbers/years/tiers were invented
    if (!initialCheck.isGrounded || unsupportedClaims.length > 0) {
      const repairHint =
        unsupportedClaims.length > 0
          ? `特别注意：草稿中出现了原帖未提及的具体数字/院校标签（${unsupportedClaims.join("、")}），必须彻底删去或改用原帖原有的定性表述，绝不允许编造或外推。`
          : "";
      try {
        const repaired = await llm.complete(
          [
            {
              role: "system",
              content: `请在不改变原帖事实的前提下，重写下面这段圆桌发言：确保每一条经历严格来自【可用知乎原帖】，并在对应句末正确标注允许的引用标记（仅允许使用：${allowedTagList}）。${repairHint} 字数 90-135 字。`,
            },
            {
              role: "user",
              content: `原草稿：${finalSeatContent}\n\n【可用知乎原帖】：\n${sourceContext}`,
            },
          ],
          { tier: "fast", temperature: 0.15, maxTokens: 340, timeoutMs: 14_000, signal }
        );
        const repairedTrimmed = repaired.trim();
        const repairedCheck = verifyCitations(repairedTrimmed, allowedIds);
        const repairedUnsupported = findUnsupportedQuantitativeClaims(
          repairedTrimmed,
          seatEvidenceQuotes,
          userEvidenceContext
        );
        if (
          repairedCheck.isGrounded &&
          (!initialCheck.isGrounded || repairedUnsupported.length < unsupportedClaims.length)
        ) {
          finalSeatContent = repairedTrimmed;
          remainingUnsupported = repairedUnsupported;
          repairedFromDraft = true;
        }
      } catch {
        // Keep original and let enforceTurnGrounding hard-downgrade if unsupported claims survive
      }
    }

    const guarded = enforceTurnGrounding(
      {
        turnId: tid,
        speakerType: "seat",
        seatId: seat.seatId,
        speakerName: seat.label,
        content: finalSeatContent,
        citedSourceIds: [],
        ...(repairedFromDraft ? { repairedFromDraft: true } : {}),
      },
      allowedIds,
      { unsupportedClaims: remainingUnsupported }
    );
    emittedTurns.push(guarded);
    yield { type: "turn_done", turn: guarded };
  }

  yield { type: "done", mode: "llm" };
}

export async function generateRoundtableTurns(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  history: RoundtableTurn[];
  userMessage?: string;
  userContext?: string;
  targetSeatId?: string;
  roundIndex: number;
  mode?: "normal" | "clash";
  leaning?: UserLeaningSnapshot;
  openingSeatCount?: number;
}): Promise<{ turns: RoundtableTurn[]; mode: "llm" | "heuristic" }> {
  const turns: RoundtableTurn[] = [];
  let mode: "llm" | "heuristic" = "heuristic";
  for await (const ev of streamRoundtableTurns(params)) {
    if (ev.type === "turn_done") turns.push(ev.turn);
    if (ev.type === "done") mode = ev.mode;
  }
  return { turns, mode };
}

export async function generateDecisionCard(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  history: RoundtableTurn[];
  includeZhida?: boolean;
  leaning?: UserLeaningSnapshot;
  resonatedPoints?: ResonatedPoint[];
  userContext?: string;
}): Promise<{ card: DecisionCard; mode: "llm" | "heuristic" }> {
  const {
    breakdown,
    seats,
    history,
    includeZhida,
    leaning,
    resonatedPoints = [],
    userContext,
  } = params;
  const cleanUserContext = userContext?.trim() || undefined;
  const sources = Array.from(
    new Map(seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))).values()
  );
  const participatingSeatCount = new Set(
    history.filter((h) => h.speakerType === "seat" && h.seatId).map((h) => h.seatId as string)
  ).size;
  const totalSeatCount = seats.length;

  const leaningShiftSummary = leaning
    ? leaning.currentValue === leaning.initialValue
      ? `听完圆桌前后，你对「${leaning.leftOption}」与「${leaning.rightOption}」的倾斜停留在 ${leaning.currentValue}%`
      : `你的内心指针从 ${leaning.initialValue}% 移动到了 ${leaning.currentValue}%（更靠近「${leaning.currentValue < 45 ? leaning.leftOption : leaning.currentValue > 55 ? leaning.rightOption : "折中观察"}」）`
    : undefined;

  const zhihu = createZhihuClient();
  const llm = createLlmClient();

  const relatedPromise: Promise<Array<{ title: string; url: string }>> = zhihu.isConfigured
    ? (async () => {
        try {
          const recQuery = breakdown.options.slice(0, 2).join(" ") || breakdown.summary.slice(0, 16);
          const rec = await zhihu.recommendQuestions(recQuery, 3);
          return (rec.Items || [])
            .filter((it) => it.Title && it.Url)
            .slice(0, 3)
            .map((it) => ({ title: it.Title, url: it.Url }));
        } catch {
          return [];
        }
      })()
    : Promise.resolve([]);

  const zhidaPromise: Promise<string | undefined> =
    includeZhida && zhihu.isConfigured
      ? (async () => {
          try {
            const resp = await zhihu.askZhida("zhida-fast-1p5", [
              {
                role: "user",
                content: `请用 100 字以内客观概括这个纠结最关键的权衡点：${breakdown.summary}`,
              },
            ]);
            return resp.choices?.[0]?.message?.content?.trim();
          } catch {
            return undefined;
          }
        })()
      : Promise.resolve(undefined);

  const isDebate = breakdown.topicKind === "public_debate";
  const safeContextWhitelist = sanitizeContextForEvidenceWhitelist(cleanUserContext);

  const buildFallbackFutureLetters = (): FutureLetter[] => {
    const opts = breakdown.options.slice(0, 2);
    if (opts.length < 2) return [];
    return opts.map((opt, idx) => {
      const seat = seats[idx] ?? seats[0];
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
          ? `围绕「${opt}」这一派视角，真正值得持续跟踪的不是一时情绪，而是「${breakdown.keyFactors[0] ?? "一线真实体感与长期兑现度"}」能否经受时间检验。把一手信源和反方质疑摆在一起看，判断才不会轻易被热搜带偏。`
          : `如果回到当年做决定的那一晚，最想提醒你的不是“选这条路一定会赢”，而是提前看清「${breakdown.keyFactors[0] ?? "眼前代价与长远发展"}」的真实消耗。把最坏情况的兜底线写下来，你走上「${opt}」时心里才不会一直发慌。`,
        groundedSeatLabel: seat?.label || `过来人席位 ${idx + 1}`,
        sourceIds: seat ? seat.experiences.map((e) => e.sourceId).slice(0, 2) : [],
      };
    });
  };

  const sourceById = new Map(sources.map((s) => [s.sourceId, s]));
  const quoteById = new Map(
    seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, `${e.source.title} ${e.quote}`]))
  );
  const normalizeFutureLetters = (raw?: FutureLetter[]): FutureLetter[] => {
    const fallbackLetters = buildFallbackFutureLetters();
    if (!Array.isArray(raw) || raw.length === 0) return fallbackLetters;
    const cleaned = raw
      .filter((item) => item && typeof item.option === "string" && typeof item.letter === "string" && item.letter.trim().length >= 24)
      .slice(0, 2)
      .map((item, idx) => {
        const safeIds = (Array.isArray(item.sourceIds) ? item.sourceIds : []).filter((id) =>
          sourceById.has(id)
        );
        const fallbackSeat = seats[idx] ?? seats[0];
        const finalIds =
          safeIds.length > 0
            ? safeIds
            : (fallbackSeat?.experiences.map((e) => e.sourceId).slice(0, 2) ?? []);
        const primarySrc = finalIds[0] ? sourceById.get(finalIds[0]) : fallbackSeat?.experiences[0]?.source;
        const backingQuotes = finalIds
          .map((id) => quoteById.get(id) ?? sourceById.get(id)?.excerpt ?? "")
          .filter(Boolean);
        const unsupported = findUnsupportedQuantitativeClaims(
          item.letter,
          backingQuotes,
          `${breakdown.rawInput} ${breakdown.summary} ${safeContextWhitelist}`
        );
        const safeLetter =
          unsupported.length > 0 && fallbackLetters[idx]
            ? fallbackLetters[idx].letter
            : item.letter.trim();
        return {
          option: item.option.trim(),
          title: item.title?.trim() || `走过「${item.option.trim()}」的知乎过来人 · 回望提醒`,
          verbatimQuote: primarySrc?.excerpt
            ? extractCompleteSentenceExcerpt(primarySrc.excerpt, 104)
            : undefined,
          sourceAuthor: primarySrc?.authorName,
          sourceVotes: primarySrc?.voteUpCount,
          letter: safeLetter,
          groundedSeatLabel: item.groundedSeatLabel?.trim() || fallbackSeat?.label || "知乎过来人",
          sourceIds: finalIds,
        };
      });
    return cleaned.length > 0 ? cleaned : fallbackLetters;
  };

  if (!llm.isConfigured) {
    const [relatedQuestions, zhidaPerspective] = await Promise.all([
      relatedPromise,
      zhidaPromise,
    ]);
    return {
      mode: "heuristic",
      card: {
        dilemmaTitle: breakdown.summary,
        topFactors: breakdown.keyFactors.slice(0, 4),
        consensusPoints: [
          "无论走哪条路，提前算清底线成本与可逆退路比盲目押注更重要",
          "别人的高赞成功案例不能直接套用，必须对照自身约束条件做取舍",
        ],
        coreDivergence: "这场纠结可查清的是行业门槛与现实成本，真正无法替代你拍板的是个人风险偏好与当下承受力。",
        optionFits: breakdown.options.map((opt, idx) => ({
          option: opt,
          bestFor:
            seats[idx]?.personaSummary ||
            `更看重「${breakdown.keyFactors[idx % breakdown.keyFactors.length] ?? "长期成长"}」并能承受对应代价的人`,
        })),
        futureLetters: buildFallbackFutureLetters(),
        commonPitfalls: [
          "只看单一高赞成功案例，忽略幸存者偏差与自身约束条件",
          "为了逃避当下的焦虑匆忙做决定，没有提前设好时间/财务止损线",
          "把家人或他人的期待当成自己的目标，事后容易产生怨气",
        ],
        unverifiedGaps: [
          "你自身真实的情绪承压极限与家庭底线支持度，任何过来人原帖都无法替你核实",
          "目标行业/岗位未来 1–2 年的动态变化，建议结合最新一线招聘数据再做一次交叉验证",
        ],
        nextStepActions: isDebate
          ? [
              `点开上方 1–2 篇高赞原帖，对照核验「${breakdown.options[0] ?? "主派观点"}」的一手论据`,
              `再深读一篇反方席位原帖，标出最让你意外的 1 个盲区事实`,
              "用 7 天时间观察后续一手进展，不被单一热搜情绪带节奏",
            ]
          : [
              `今晚花 15 分钟写下选「${breakdown.options[0] ?? "方案 A"}」最坏情况的兜底方案`,
              `找一位真实走过「${breakdown.options[1] ?? "方案 B"}」的前辈或知乎高赞答主深读其复盘`,
              "给自己定一个明确的 7 天决策截止日，避免无限期精神内耗",
            ],
        hostNote: isDebate
          ? "热点讨论越喧嚣，越值得把正反两派一线亲历摆在同一张桌上对照看清。"
          : "没有完美无缺的路，只有你愿意承担其代价、也享受其收获的路。把决定权握在自己手里。",
        zhidaPerspective,
        leaningShiftSummary,
        leaning,
        resonatedPoints,
        relatedQuestions,
        participatingSeatCount,
        totalSeatCount,
        sources,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  try {
    const [parsed, relatedQuestions, zhidaPerspective] = await Promise.all([
      llm.completeJson<Partial<DecisionCard>>(
        [
          {
            role: "system",
            content: isDebate
              ? `你是刘看山，请根据刚刚围绕知乎热议议题的多视角圆桌讨论、用户关注视角（若有）与立场变化，生成一张清晰、克制、中立的「多方观点复盘卡」JSON（沿用决策卡字段结构）。
若输入包含 userContext，请优先回应用户关心的视角（严禁把传闻写进原帖引用）。
字段：
- dilemmaTitle: string（≤24字中性议题标题）
- topFactors: string[]（3-4个最关键争论焦点）
- consensusPoints: string[]（1-2句正反两派都承认的事实共识底线，每条≤32字）
- coreDivergence: string（1句话拆透核心分歧本质：哪些是已发生事实，哪些取决于判断前提，≤48字）
- optionFits: Array<{ option: string, bestFor: string }>（每派观点成立的前提或最关注的视角，bestFor ≤32字）
- futureLetters: Array<{ option: string, title: string, letter: string, groundedSeatLabel: string, sourceIds: string[] }>（恰好 2 条「一线亲历者代表性提醒」，分别对应前 2 个核心立场；70-105 字，严格忠实知乎原帖，绝不假扮“用户未来的选择”，绝不编造原帖未提及的数值，sourceIds 只能填 seatEvidence 中存在的 sourceId）
- commonPitfalls: string[]（讨论该议题时最容易踩的 3 个认知误区，每条≤32字）
- unverifiedGaps: string[]（1-2条坦诚说明“目前公开讨论仍缺口/待时间检验的盲区”，每条≤34字）
- nextStepActions: string[]（2-3条低成本核查一手信源或延伸阅读的具体行动，每条≤32字，不要强行要求做人生选择）
- hostNote: string（刘看山的一句理性思辨收尾，≤50字）`
              : `你是刘看山，请根据刚刚的圆桌讨论、用户补充的个人处境（若有）和用户内心倾向变化，为用户生成一张清晰、克制、有温度的「个人决策卡」JSON。
若输入包含 userContext，请让 optionFits、commonPitfalls、nextStepActions、hostNote 重点贴合用户补充的处境与顾虑（同时 futureLetters 仍须严格忠实对应知乎原帖，绝不编造原帖未提及的数值或细节）。
字段：
- dilemmaTitle: string（≤24字标题）
- topFactors: string[]（3-4个最关键考量因素，按重要性排序）
- consensusPoints: string[]（1-2句无论哪一派过来人都承认的底线共识，每条≤32字）
- coreDivergence: string（1句话拆透核心分歧本质：哪些是可查证的客观事实，哪些其实取决于个人风险/价值取舍，≤48字）
- optionFits: Array<{ option: string, bestFor: string }>（每条备选路分别适合什么样的人，bestFor ≤32字）
- futureLetters: Array<{ option: string, title: string, letter: string, groundedSeatLabel: string, sourceIds: string[] }>（恰好 2 条「过来人时间胶囊 · 回望提醒」，分别对应前 2 个备选路径。硬性要求：严禁假扮“未来的用户本人”做抒情诱导！请以对应席位知乎过来人的坦诚口吻写 70-105 字，交代“如果回到当年做决定的那一晚，结合自己的亲历代价最想提醒后来者的 1 件事”；绝不能编造原帖未提及的具体金额/年限/学校，sourceIds 只能填输入 seatEvidence 里真实存在的 sourceId）
- commonPitfalls: string[]（过来人最常提到的3个坑，每条≤32字）
- unverifiedGaps: string[]（1-2条坦诚说明“过来人经历和 AI 都替你核实不了的个人盲区”，体现克制与诚实，每条≤34字）
- nextStepActions: string[]（2-3条今晚花15分钟就能立刻做的低成本验证行动，每条≤32字，具体可执行）
- hostNote: string（刘看山写给用户的一句暖心收尾，结合用户此刻的内心倾向，≤50字）`,
          },
          {
            role: "user",
            content: JSON.stringify({
              dilemma: breakdown.summary,
              options: breakdown.options,
              factors: breakdown.keyFactors,
              ...(cleanUserContext ? { userContext: cleanUserContext } : {}),
              leaningShiftSummary,
              resonatedPoints: resonatedPoints.map((r) => `${r.speakerName}: ${r.excerpt}`),
              seatEvidence: seats.map((s) => ({
                label: s.label,
                stanceTag: s.stanceTag,
                outcomeTag: s.outcomeTag,
                sources: s.experiences.map((e) => ({
                  sourceId: e.sourceId,
                  author: e.source.authorName,
                  excerpt: e.quote.slice(0, 140),
                })),
              })),
              transcript: history.slice(-10).map((t) => `${t.speakerName}: ${t.content}`),
            }),
          },
        ],
        { tier: "main", temperature: 0.55, maxTokens: 1450 }
      ),
      relatedPromise,
      zhidaPromise,
    ]);

    return {
      mode: "llm",
      card: {
        dilemmaTitle: parsed.dilemmaTitle || breakdown.summary,
        topFactors: parsed.topFactors?.length ? parsed.topFactors.slice(0, 4) : breakdown.keyFactors,
        consensusPoints: parsed.consensusPoints?.length
          ? parsed.consensusPoints.slice(0, 2)
          : ["所有过来人都提醒：先算清现实底线与退路，再决定是否承担试错代价"],
        coreDivergence:
          parsed.coreDivergence ||
          "客观门槛与现金流可以提前核对，真正的分歧在于你更看重短期确定性还是长期上限。",
        optionFits: parsed.optionFits?.length
          ? parsed.optionFits
          : breakdown.options.map((o) => ({ option: o, bestFor: "适合与该路径长期收益匹配的人" })),
        futureLetters: normalizeFutureLetters(parsed.futureLetters),
        commonPitfalls: parsed.commonPitfalls?.length
          ? parsed.commonPitfalls.slice(0, 3)
          : ["忽略隐性时间成本", "盲目跟风缺乏止损线", "只听单一立场"],
        unverifiedGaps: parsed.unverifiedGaps?.length
          ? parsed.unverifiedGaps.slice(0, 2)
          : [
              "你自身真实的抗压底线与家庭隐性支持度，需结合自身情况坦诚评估",
              "具体团队/导师/岗位的当下真实氛围，无法仅凭往年帖子替代一线打听",
            ],
        nextStepActions: parsed.nextStepActions?.length
          ? parsed.nextStepActions.slice(0, 3)
          : [
              `今晚花 15 分钟写下「${breakdown.options[0] ?? "首选路径"}」的最坏情况兜底线`,
              "核对 3 条真实行业数据或前辈复盘，校验最核心的顾虑",
              "约定 7 天后复盘当前心态，不做情绪化冲动决定",
            ],
        hostNote: parsed.hostNote || "听完过来人的故事，最终的罗盘依然在你手里。",
        zhidaPerspective,
        leaningShiftSummary,
        leaning,
        resonatedPoints,
        relatedQuestions,
        participatingSeatCount,
        totalSeatCount,
        sources,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch {
    const [relatedQuestions, zhidaPerspective] = await Promise.all([
      relatedPromise,
      zhidaPromise,
    ]);
    return {
      mode: "heuristic",
      card: {
        dilemmaTitle: breakdown.summary,
        topFactors: breakdown.keyFactors.slice(0, 4),
        consensusPoints: ["无论选哪条路，提前设好止损期限和底线成本都是共识"],
        coreDivergence: "客观条件可核对，核心分歧在于各自愿意承受的短期压力与长期不确定性。",
        optionFits: breakdown.options.map((option) => ({
          option,
          bestFor: "适合明确知道这条路的核心收益与代价的人",
        })),
        futureLetters: buildFallbackFutureLetters(),
        commonPitfalls: ["忽略时间与机会成本", "未设置清晰止损线", "过度依赖单一视角"],
        unverifiedGaps: [
          "你个人的真实风险承受边界与家庭支持情况，任何历史回答都无法替代你本人核实",
        ],
        nextStepActions: [
          `今晚花 15 分钟写下「${breakdown.options[0] ?? "首选路径"}」的最坏情况止损线`,
          "深读本场溯源的 2 篇高赞知乎原帖，对照自身约束条件",
        ],
        hostNote: "听完不同路径的过来人，愿你做出让自己心安的选择。",
        zhidaPerspective,
        leaningShiftSummary,
        leaning,
        resonatedPoints,
        relatedQuestions,
        participatingSeatCount,
        totalSeatCount,
        sources,
        generatedAt: new Date().toISOString(),
      },
    };
  }
}
