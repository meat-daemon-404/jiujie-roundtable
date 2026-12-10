import type { QuestionAnswerSummaryItem, ZhihuSearchItem } from "@/lib/zhihu/types";
import { extractMentionedYear, FIRST_PERSON_RE, OLDER_CYCLE_MAX_YEAR } from "../credibility";
import { isAllowedZhihuUrl } from "../seat-token";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  ExperienceRecord,
  RoundtableSeat,
  RoundtableTurn,
  SafetyCheckResult,
  SourceReference,
} from "../types";
import { extractZhihuQuestionId, stripZhihuUrls } from "../url";

const MARKETING_NOISE = /(培训机构|保过班|私信领取|加微信|点击咨询|陪跑复盘|报班指南|留服代办)/;
const REGRET_SIGNAL =
  /(后悔|坑|失败|落榜|劝退|踩坑|裁员|焦虑|发不出|难找|失利|内耗|泡沫|隐患|质疑|未必|夸大|警醒|被拒|落差)/;
const POSITIVE_SIGNAL =
  /(值得|庆幸|不后悔|上岸|涨薪|满意|幸运|真香|体验卡|成长|看好|利好|突破|红利|认可|受益)/;

export type RoundtableStreamEvent =
  | { type: "turn_preparing"; seatId: string; speakerName: string }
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

export function extractCompleteSentenceExcerpt(raw: string, maxLen = 104): string {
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

export function cleanExcerpt(text: string): string {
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

export function normalizeShockScenarios(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const cleaned = item
      .replace(/^[+＋•·\-\d.、\s]+/, "")
      .replace(/^["“「『【]+|["”」』】]+$/g, "")
      .replace(/[。！!？?…]+$/g, "")
      .replace(/\.{2,}$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned.length < 6 || cleaned.length > 22) continue;
    if (cleaned.includes("…") || cleaned.includes("...")) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= 3) break;
  }

  return result.length > 0 ? result : undefined;
}

export function heuristicBreakdown(rawInput: string): DilemmaBreakdown {
  const trimmed = rawInput.trim();
  const topicKind = inferTopicKind(trimmed);

  const cleanOptionText = (raw: string): string =>
    raw
      .replace(/^(?:我|目前|现在|最近|纠结|不知道|到底|请问|想问下|关于|是|选|该选)+/, "")
      .replace(/[？?。！!，,；;\s]+$/g, "")
      .trim();

  // Priority 1: explicit A vs B choice connectors ("还是" / "或者" / "vs")
  let options: string[] = [];
  if (/(?:还是|或者|\bvs\b|\bVS\b)/.test(trimmed)) {
    const explicitParts = trimmed
      .replace(/[？?。！!]/g, " ")
      .split(/还是|或者|\bvs\b|\bVS\b/)
      .map((s) => {
        const sub = s.split(/[，,；;]/).map((p) => p.trim()).filter(Boolean);
        return cleanOptionText(sub[sub.length - 1] ?? s);
      })
      .filter((s) => s.length >= 2 && s.length <= 20);
    if (explicitParts.length >= 2) {
      options = Array.from(new Set(explicitParts.slice(0, 3)));
    }
  }

  // Priority 2: binary decision question ("该不该X" / "要不要X" / "值不值得X" / "适不适合X")
  if (options.length < 2) {
    const binaryMatch = trimmed.match(
      /(?:该不该|要不要|值不值得|适不适合|需不需要)([^，,。；;？?！!]{2,18})/
    );
    if (binaryMatch && binaryMatch[1]) {
      const action = cleanOptionText(binaryMatch[1]);
      if (action.length >= 2) {
        const currentAnchor = trimmed.match(
          /(?:目前在|现在在|留在|继续在)([^，,。；;？?！!]{2,12})/
        );
        const keepCurrent = currentAnchor?.[1]
          ? `留在${cleanOptionText(currentAnchor[1]).slice(0, 10)}`
          : /辞职|跳槽|转行|降薪|离职|裸辞|去/.test(action)
            ? "留在原岗位观望"
            : `暂缓「${action.slice(0, 10)}」`;
        options = [keepCurrent, action];
      }
    }
  }

  // Priority 3: comma-separated clauses fallback
  if (options.length < 2) {
    const commaParts = trimmed
      .replace(/[？?。！!]/g, " ")
      .split(/[，,；;]/)
      .map((s) => cleanOptionText(s))
      .filter((s) => s.length >= 2 && s.length <= 18);
    if (commaParts.length >= 2) {
      options = Array.from(new Set(commaParts.slice(0, 3)));
    }
  }

  if (options.length < 2) {
    options =
      topicKind === "public_debate"
        ? ["看好其长期势能", "警惕隐性泡沫与短板"]
        : ["推进方案 A", "选择更稳妥方案 B"];
  }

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
    searchQueries: [
      `${options[1] ?? coreTopic} 过来人 真实体验`.trim().slice(0, 36),
      `${options[0]} ${options[1] ?? ""} 过来人`.trim().slice(0, 36),
    ],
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

export function toSourceReference(item: ZhihuSearchItem): SourceReference {
  const title = (typeof item.Title === "string" ? item.Title : "")
    .replace(/\s*-\s*知乎$/, "")
    .trim();
  const url = (typeof item.Url === "string" ? item.Url : "")
    .trim()
    .replace(/^http:\/\//i, "https://");
  const fullCleanText = cleanExcerpt(item.ContentText || "");
  const mentionedYear = extractMentionedYear(`${title} ${fullCleanText}`);
  return {
    sourceId: `zh_${item.ContentID}`,
    title,
    url,
    authorName: item.AuthorName || "知乎用户",
    voteUpCount: item.VoteUpCount || 0,
    commentCount: item.CommentCount || 0,
    authorityLevel: item.AuthorityLevel || "1",
    // Retain up to 480 chars cut cleanly on a sentence boundary so SourceDialog displays the facts cited by seats
    excerpt: extractCompleteSentenceExcerpt(fullCleanText, 480),
    origin: "search_supplement",
    ...(mentionedYear !== undefined ? { mentionedYear } : {}),
  };
}

export function scoreAndClassifyHeuristic(
  items: ZhihuSearchItem[],
  options: string[]
): ExperienceRecord[] {
  const seen = new Set<string>();
  const records: ExperienceRecord[] = [];

  for (const item of items) {
    if (!item || !item.ContentID || seen.has(item.ContentID)) continue;
    const rawTitle = typeof item.Title === "string" ? item.Title.trim() : "";
    const normalizedUrl =
      typeof item.Url === "string" ? item.Url.trim().replace(/^http:\/\//i, "https://") : "";
    if (!rawTitle || !isAllowedZhihuUrl(normalizedUrl)) continue;
    seen.add(item.ContentID);

    const text = `${rawTitle} ${cleanExcerpt(item.ContentText || "")}`;
    if (text.length < 60) continue;
    if (MARKETING_NOISE.test(text) && (item.VoteUpCount || 0) < 20) continue;

    const isFirstPerson = FIRST_PERSON_RE.test(text);
    const hasRegret = REGRET_SIGNAL.test(text);
    const hasPos = POSITIVE_SIGNAL.test(text);
    const sentiment: ExperienceRecord["outcomeSentiment"] =
      hasRegret && !hasPos ? "regret" : hasPos && !hasRegret ? "positive" : "mixed";

    const chosenOption =
      options.find((opt) => {
        const key = opt.slice(0, 2);
        return key.length >= 2 && text.includes(key);
      }) || options[records.length % Math.max(1, options.length)] || "亲历路径";

    const votes = item.VoteUpCount || 0;
    const voteMilestoneBonus = votes >= 200 ? 0.14 : votes >= 50 ? 0.08 : votes >= 15 ? 0.03 : 0;
    const voteBoost = Math.min(0.55, Math.log10(votes + 1) * 0.21) + voteMilestoneBonus;
    const commentBoost = Math.min(0.14, Math.log10((item.CommentCount || 0) + 1) * 0.07);
    const authorityCode = String(item.AuthorityLevel || "").trim();
    const authorityBoost =
      votes >= 10 && (authorityCode === "4" || authorityCode === "3") ? 0.08 : 0;
    const badgeBoost =
      typeof item.AuthorBadgeText === "string" && item.AuthorBadgeText.trim().length > 0
        ? 0.06
        : 0;
    const fpBoost = isFirstPerson ? 0.22 : 0;
    const answerBoost = item.ContentType === "Answer" ? 0.1 : 0;

    const fullCleanText = cleanExcerpt(item.ContentText || "");
    const source = toSourceReference(item);
    const temporalDecay =
      source.mentionedYear !== undefined && source.mentionedYear <= OLDER_CYCLE_MAX_YEAR
        ? -0.08
        : 0;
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
      credibilityScore: Number(
        Math.max(
          0,
          voteBoost + commentBoost + authorityBoost + badgeBoost + fpBoost + answerBoost + temporalDecay
        ).toFixed(3)
      ),
      source,
    });
  }

  return records.sort((a, b) => b.credibilityScore - a.credibilityScore);
}

export function clusterIntoSeatsHeuristic(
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
      label: "正向亲历席",
      stanceTag: options[0] ?? "路径 A",
      outcomeTag: "觉得值得",
      predicate: (r) => r.chosenOption === options[0] && r.outcomeSentiment !== "regret",
    },
    {
      key: "opt0_reg",
      label: "踩坑复盘席",
      stanceTag: `${(options[0] ?? "路径 A").slice(0, 4)}复盘`,
      outcomeTag: "提醒避坑",
      predicate: (r) => r.outcomeSentiment === "regret",
    },
    {
      key: "opt1_pos",
      label: "另一路径亲历席",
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

    const voteSummary =
      matched[0].source.voteUpCount > 0
        ? `（${matched[0].source.voteUpCount} 赞）`
        : "（原问题直连回答）";
    seats.push({
      seatId: `seat_${seats.length + 1}`,
      label: b.label,
      stanceTag: b.stanceTag,
      outcomeTag: b.outcomeTag,
      personaSummary: `${matched[0].source.authorName} 等人的真实知乎分享${voteSummary}`,
      experiences: matched,
    });
  }

  let idx = 0;
  while (seats.length < 4 && idx < records.length) {
    const r = records[idx++];
    if (used.has(r.sourceId)) continue;
    used.add(r.sourceId);
    const voteSummary =
      r.source.voteUpCount > 0 ? `（${r.source.voteUpCount} 赞）` : "（原问题直连回答）";
    seats.push({
      seatId: `seat_${seats.length + 1}`,
      label: r.outcomeSentiment === "regret" ? "避坑提醒者" : "另一位亲历者",
      stanceTag: r.chosenOption,
      outcomeTag: r.outcomeSentiment === "regret" ? "踩过坑" : "实战分享",
      personaSummary: `${r.source.authorName} 的知乎分享${voteSummary}`,
      experiences: [r],
    });
  }

  return seats.slice(0, 4);
}

export function questionAnswersToRecords(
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
    if (!item) continue;
    const token = item.ContentToken || `${qid}_${i + 1}`;
    if (seen.has(token)) continue;

    const rawUrl =
      typeof item.Url === "string" && item.Url.trim().length > 0 ? item.Url.trim() : questionUrl;
    const normalizedUrl = rawUrl.replace(/^http:\/\//i, "https://");
    if (!isAllowedZhihuUrl(normalizedUrl)) continue;
    seen.add(token);

    const excerpt = cleanExcerpt(item.Summary || "");
    if (excerpt.length < 50) continue;
    if (MARKETING_NOISE.test(excerpt)) continue;

    const isFirstPerson = FIRST_PERSON_RE.test(excerpt);
    const hasRegret = REGRET_SIGNAL.test(excerpt);
    const hasPos = POSITIVE_SIGNAL.test(excerpt);
    const sentiment: ExperienceRecord["outcomeSentiment"] =
      hasRegret && !hasPos ? "regret" : hasPos && !hasRegret ? "positive" : "mixed";

    const chosenOption =
      options.find((opt) => {
        const key = opt.slice(0, 2);
        return key.length >= 2 && excerpt.includes(key);
      }) || options[records.length % Math.max(1, options.length)] || "原题观点";

    const title = questionTitle.trim() || `知乎问题 #${qid}`;
    const mentionedYear = extractMentionedYear(`${title} ${excerpt}`);
    const source: SourceReference = {
      sourceId: `zh_ans_${token}`,
      title,
      url: normalizedUrl,
      authorName: `原问题答主 #${records.length + 1}`,
      voteUpCount: 0,
      commentCount: 0,
      authorityLevel: "1",
      excerpt: extractCompleteSentenceExcerpt(excerpt, 360),
      origin: "direct_question",
      ...(mentionedYear !== undefined ? { mentionedYear } : {}),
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

export function buildEvidenceAudit(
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
  const directSourceCount = uniqueSources.filter(
    (e) => e.source.origin === "direct_question"
  ).length;
  const supplementSourceCount = uniqueSources.filter(
    (e) => e.source.origin === "search_supplement"
  ).length;
  const olderCycleYears = uniqueSources
    .map(
      (e) =>
        e.source.mentionedYear ??
        extractMentionedYear(`${e.source.title} ${e.source.excerpt} ${e.quote}`)
    )
    .filter((y): y is number => y !== undefined && y <= OLDER_CYCLE_MAX_YEAR);
  const temporalWarning =
    olderCycleYears.length >= 2
      ? `本场有 ${olderCycleYears.length} 篇原帖提及较早年份（如 ${Math.min(...olderCycleYears)} 年），就业与行业周期可能已变化，建议结合近一年经历交叉验证`
      : undefined;
  const safeCandidates = Math.max(candidatesKept, uniqueSources.length);
  const lowAuthorityWarning =
    directSourceCount === 0 && totalVotes > 0 && totalVotes < 30
      ? `参考提示：该议题实时检索到的多为近期新帖（共 ${totalVotes} 赞），社区高赞共识还在沉淀中；建议点开「来源」核对原帖，或直接粘贴高赞知乎问题链接直连原题答主。`
      : undefined;
  const sampleSkewWarning = detectSampleSkewWarning(candidates) ?? lowAuthorityWarning;
  return {
    rawFetched: Math.max(rawFetched, safeCandidates + Math.max(0, dedupOrFiltered)),
    dedupOrFiltered: Math.max(0, dedupOrFiltered),
    candidatesKept: safeCandidates,
    firstPersonCount,
    seatSourceCount: uniqueSources.length,
    totalVotes,
    directSourceCount,
    supplementSourceCount,
    ...(sampleSkewWarning ? { sampleSkewWarning } : {}),
    ...(temporalWarning ? { temporalWarning } : {}),
  };
}
