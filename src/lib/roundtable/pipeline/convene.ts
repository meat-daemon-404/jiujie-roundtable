import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient, ZhihuApiError } from "@/lib/zhihu/client";
import type { ZhihuSearchItem } from "@/lib/zhihu/types";
import type { RuntimeContext } from "@/server/runtime";
import { normalizeAuthorityLevel } from "../credibility";
import { findMatchingPreset, type PresetDilemma } from "../presets";
import { isAllowedZhihuUrl, signRoundtableSeats } from "../seat-token";
import { enrichSeatSimilarity } from "../similarity";
import { extractZhihuQuestionId } from "../url";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  ExperienceRecord,
  RoundtableSeat,
  SourceReference,
} from "../types";
import {
  buildEvidenceAudit,
  clusterIntoSeatsHeuristic,
  questionAnswersToRecords,
  scoreAndClassifyHeuristic,
} from "./shared";

function normalizeHttpsUrl(url: string): string {
  return url.trim().replace(/^http:\/\//i, "https://");
}

function canonicalUrlKey(url: string): string | null {
  try {
    const parsed = new URL(url);
    return `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

const COURSE_SPAM_AD_RE =
  /(北大青鸟|知学堂|达内|黑马程序员|尚硅谷|传智|蜗牛学苑|千锋|拉勾教育|neuralflow|ai专项班|专项班|训练营|训练班|培训班|保就业|包就业|点链接|点击链接|加一下他们|私信领取|加微|加v|扫码领取|免费试听|试听课|报名咨询|课程推荐|优惠券|领资料|免费领|零基础速成|就业班|实训营|转行班|咨询老师)/i;

function isCourseSpamRecord(record: ExperienceRecord): boolean {
  const combined = `${record.source.title} ${record.source.authorName} ${record.quote} ${record.source.excerpt}`;
  return COURSE_SPAM_AD_RE.test(combined);
}

function isLowVoteZhuanlan(record: ExperienceRecord): boolean {
  return (
    /(?:^|\/\/)zhuanlan\.zhihu\.com\b/i.test(record.source.url) &&
    record.source.voteUpCount < 10
  );
}

function normalizeRecordUrl(record: ExperienceRecord): ExperienceRecord {
  const normalizedUrl = normalizeHttpsUrl(record.source.url);
  const cappedAuthority = normalizeAuthorityLevel(
    record.source.authorityLevel,
    record.source.voteUpCount
  );
  if (
    normalizedUrl === record.source.url &&
    cappedAuthority === record.source.authorityLevel
  ) {
    return record;
  }
  return {
    ...record,
    source: {
      ...record.source,
      url: normalizedUrl,
      authorityLevel: cappedAuthority,
    },
  };
}

function isPresetTopicRelevant(preset: PresetDilemma, breakdown: DilemmaBreakdown): boolean {
  const queryText = `${breakdown.rawInput} ${breakdown.summary} ${breakdown.options.join(" ")}`.toLowerCase();
  if (preset.rawInput.trim() === breakdown.rawInput.trim()) return true;
  const tagTokens = preset.tag
    .toLowerCase()
    .split(/[\s/·与、，,]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (tagTokens.some((tok) => queryText.includes(tok))) return true;
  const titleTerms = [preset.title, ...preset.breakdown.options]
    .join(" ")
    .toLowerCase()
    .split(/[\s/：:？?、，,vs]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  return titleTerms.some((term) => queryText.includes(term));
}

export async function conveneRoundtable(
  breakdown: DilemmaBreakdown,
  followUpNote?: string,
  options?: {
    preferPresetId?: string;
    signal?: AbortSignal;
    rt?: RuntimeContext;
    preFetchedSearchItems?: ZhihuSearchItem[];
    preFetchedQueries?: string[];
  }
): Promise<{
  seats: RoundtableSeat[];
  sources: SourceReference[];
  evidenceAudit: EvidenceAudit;
  seatSignature: string;
  degraded: boolean;
  degradedReason?: string;
  fallbackTopicMismatch?: boolean;
  mode:
    | "live_question_url"
    | "live_question_hybrid"
    | "live_llm"
    | "live_heuristic"
    | "preset_instant"
    | "preset_fallback";
}> {
  const attachAuth = async (targetSeats: RoundtableSeat[]) => ({
    seatSignature: await signRoundtableSeats(targetSeats, breakdown, undefined, options?.rt),
  });

  if (options?.preferPresetId) {
    const preset = findMatchingPreset(options.preferPresetId, breakdown.rawInput);
    if (preset && preset.id === options.preferPresetId && preset.isRealZhihuPack) {
      const enriched = enrichSeatSimilarity(preset.seats, breakdown, {
        followUpNote,
        hasUserBackground: Boolean(followUpNote?.trim()),
      });
      const sources = enriched.flatMap((s) => s.experiences.map((e) => e.source));
      const audit =
        preset.evidenceAudit ?? buildEvidenceAudit(enriched, sources.length, 0, sources.length);
      return {
        seats: enriched,
        sources,
        evidenceAudit: audit,
        ...(await attachAuth(enriched)),
        degraded: false,
        mode: "preset_instant",
      };
    }
  }

  const zhihu = createZhihuClient(options?.rt);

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
      ...(await attachAuth(enriched)),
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
        const qa = options?.signal
          ? await zhihu.getQuestionAnswers(breakdown.sourceQuestionUrl, 0, 20, options.signal)
          : await zhihu.getQuestionAnswers(breakdown.sourceQuestionUrl, 0, 20);
        const qaItems = Array.isArray(qa?.Items) ? qa.Items : [];
        directRawCount = qaItems.length;
        directRecords = questionAnswersToRecords(
          qaItems,
          breakdown.sourceQuestionUrl,
          breakdown.summary,
          breakdown.options
        );
      } catch {
        // Fall back smoothly to zhihu_search below
      }
    }

    const usedDirectQuestionUrl = directRecords.length >= 4;
    const directOptionCounts = new Map<string, number>();
    for (const rec of directRecords) {
      if (rec.chosenOption) {
        directOptionCounts.set(rec.chosenOption, (directOptionCounts.get(rec.chosenOption) ?? 0) + 1);
      }
    }
    const missingDirectOption =
      usedDirectQuestionUrl && breakdown.options.length >= 2
        ? breakdown.options.find((opt) => (directOptionCounts.get(opt) ?? 0) === 0)
        : undefined;
    const directIsOneSided = Boolean(missingDirectOption);

    const allItems: ZhihuSearchItem[] = Array.isArray(options?.preFetchedSearchItems)
      ? [...options.preFetchedSearchItems]
      : [];
    let lastSearchError: unknown = null;
    const triedQueries = new Set<string>(
      Array.isArray(options?.preFetchedQueries)
        ? options.preFetchedQueries.map((q) => q.trim()).filter(Boolean)
        : []
    );
    // Helper: check whether a candidate pool has at least 1 distinctive match for an option
    // (using option-specific CJK bigrams / ASCII tokens that aren't shared with the rival option).
    const STOP_BIGRAMS = new Set(["继续", "现在", "选择", "直接", "还是", "不要", "应该", "是否", "考虑", "准备"]);
    const extractDistinctiveTokens = (opt: string, otherOpts: string[]): string[] => {
      const otherText = otherOpts.join(" ").toLowerCase();
      const tokens: string[] = [];
      const cjk = opt.replace(/[^\u4e00-\u9fa5]/g, "");
      for (let i = 0; i < cjk.length - 1; i++) {
        const bg = cjk.slice(i, i + 2);
        if (!STOP_BIGRAMS.has(bg) && !otherText.includes(bg)) {
          tokens.push(bg);
        }
      }
      const ascii = opt.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
      for (const tok of ascii) {
        if (!otherText.includes(tok)) tokens.push(tok);
      }
      return tokens;
    };
    const countDistinctiveHits = (
      texts: Array<{ chosenOption?: string; text: string }>,
      opt: string,
      otherOpts: string[]
    ): number => {
      const optLower = opt.toLowerCase();
      const distinctive = extractDistinctiveTokens(opt, otherOpts);
      let hits = 0;
      for (const entry of texts) {
        if (entry.chosenOption === opt) {
          hits += 1;
          continue;
        }
        const hay = entry.text.toLowerCase();
        if (hay.includes(optLower) || distinctive.some((t) => hay.includes(t))) {
          hits += 1;
        }
      }
      return hits;
    };

    // Always verify pre-fetched speculative items cover BOTH sides of a two-sided dilemma.
    // Never let a single-side speculative search skip LLM-crafted opposing search queries!
    const preTexts = allItems.map((it) => ({
      text: `${it.Title ?? ""} ${it.ContentText ?? ""}`,
    }));
    const missingPreOption =
      allItems.length > 0 && breakdown.options.length >= 2
        ? breakdown.options
            .slice(0, 2)
            .find((opt, i) =>
              countDistinctiveHits(
                preTexts,
                opt,
                breakdown.options.filter((_, j) => j !== i)
              ) === 0
            )
        : undefined;
    const hasBalancedPreFetched = allItems.length >= 6 && !missingPreOption;

    if ((directRecords.length < 8 || directIsOneSided) && !hasBalancedPreFetched) {
      // 2 high-signal search queries yield ~20 real Zhihu posts — overlap network RTT while global pacer protects QPS
      const rawQueries = breakdown.searchQueries.filter((q) => typeof q === "string" && q.trim());
      const fallbackQuery = breakdown.summary.trim().slice(0, 24);
      const opposingQuery = missingDirectOption
        ? `${missingDirectOption} ${breakdown.topicKind === "public_debate" ? "一线观点" : "过来人 经历"}`.slice(0, 40)
        : missingPreOption
          ? `${missingPreOption} ${breakdown.topicKind === "public_debate" ? "真实观点" : "过来人 经历"}`.slice(0, 40)
          : "";
      const baseQueries =
        directIsOneSided && opposingQuery
          ? [opposingQuery]
          : missingPreOption && opposingQuery
            ? [
                ...rawQueries.filter((q) =>
                  extractDistinctiveTokens(
                    missingPreOption,
                    breakdown.options.filter((o) => o !== missingPreOption)
                  ).some((t) => q.toLowerCase().includes(t))
                ),
                opposingQuery,
              ]
            : rawQueries.length > 0
              ? rawQueries
              : fallbackQuery
                ? [fallbackQuery]
                : [];
      const queries = baseQueries
        .filter((q) => !triedQueries.has(q.trim()))
        .slice(0, usedDirectQuestionUrl || missingPreOption ? 1 : allItems.length > 0 ? 1 : 2);
      queries.forEach((q) => triedQueries.add(q.trim()));
      const settled = await Promise.allSettled(
        queries.map((q) =>
          options?.signal ? zhihu.zhihuSearch(q, 10, options.signal) : zhihu.zhihuSearch(q, 10)
        )
      );
      settled.forEach((outcome, idx) => {
        if (outcome.status === "fulfilled") {
          allItems.push(...(outcome.value?.Items || []));
        } else {
          lastSearchError = outcome.reason;
          console.warn(
            `[conveneRoundtable] zhihuSearch failed for query "${queries[idx]}":`,
            outcome.reason instanceof Error ? outcome.reason.message : outcome.reason
          );
        }
      });
    }

    const collectValidCandidates = (items: ZhihuSearchItem[]): ExperienceRecord[] => {
      const searchRecords = scoreAndClassifyHeuristic(items, breakdown.options);
      const mergedMap = new Map<string, ExperienceRecord>();
      const seenCanonicalUrls = new Set<string>();
      const questionUrlKey = breakdown.sourceQuestionUrl
        ? canonicalUrlKey(normalizeHttpsUrl(breakdown.sourceQuestionUrl))
        : null;
      for (const rawRecord of [...directRecords, ...searchRecords]) {
        const r = normalizeRecordUrl(rawRecord);
        if (!isAllowedZhihuUrl(r.source.url)) continue;
        if (isCourseSpamRecord(r)) continue;
        if (mergedMap.has(r.sourceId)) continue;
        const urlKey = canonicalUrlKey(r.source.url);
        const isBareQuestionFallback =
          r.source.origin === "direct_question" && questionUrlKey !== null && urlKey === questionUrlKey;
        if (urlKey && !isBareQuestionFallback) {
          if (seenCanonicalUrls.has(urlKey)) continue;
          seenCanonicalUrls.add(urlKey);
        }
        const isUltraStale =
          typeof r.source.mentionedYear === "number" && r.source.mentionedYear <= 2017;
        const penalty = (isLowVoteZhuanlan(r) ? 0.45 : 0) + (isUltraStale ? 0.22 : 0);
        const adjustedRecord =
          penalty > 0
            ? {
                ...r,
                credibilityScore: Number(Math.max(0.05, r.credibilityScore - penalty).toFixed(3)),
              }
            : r;
        mergedMap.set(r.sourceId, adjustedRecord);
      }
      const candidates = Array.from(mergedMap.values());
      const highSignalCandidates = candidates.filter((r) => !isLowVoteZhuanlan(r));
      // When enough genuine Q&A answers or >=10-vote articles exist, exclude <10-vote zhuanlan posts
      // so low-signal promo/column posts never crowd out real community Q&A seats.
      const pool = highSignalCandidates.length >= 4 ? highSignalCandidates : candidates;
      return pool.sort((a, b) => {
        const zhuanlanDiff = Number(isLowVoteZhuanlan(a)) - Number(isLowVoteZhuanlan(b));
        if (zhuanlanDiff !== 0) return zhuanlanDiff;
        const directDiff =
          Number(a.source.origin !== "direct_question") -
          Number(b.source.origin !== "direct_question");
        if (directDiff !== 0) return directDiff;
        return b.credibilityScore - a.credibilityScore;
      });
    };

    let validCandidates = collectValidCandidates(allItems);
    const hitRateLimit = lastSearchError instanceof ZhihuApiError && lastSearchError.isRateLimited;
    if (validCandidates.length === 0 && !hitRateLimit) {
      const broadenedQuery = breakdown.options
        .map((opt) => opt.trim())
        .filter(Boolean)
        .join(" ")
        .slice(0, 40)
        .trim();
      if (broadenedQuery && !triedQueries.has(broadenedQuery)) {
        triedQueries.add(broadenedQuery);
        try {
          const broadened = options?.signal
            ? await zhihu.zhihuSearch(broadenedQuery, 10, options.signal)
            : await zhihu.zhihuSearch(broadenedQuery, 10);
          if (Array.isArray(broadened?.Items) && broadened.Items.length > 0) {
            allItems.push(...broadened.Items);
            validCandidates = collectValidCandidates(allItems);
          }
        } catch (retryErr) {
          lastSearchError = retryErr;
          console.warn(
            `[conveneRoundtable] broadened zhihuSearch failed for "${broadenedQuery}":`,
            retryErr instanceof Error ? retryErr.message : retryErr
          );
        }
      }
    }

    // Authority upgrade pass: when live search returns fewer than 2 high-vote (>=20) posts,
    // first run 1 broadened high-signal zhihuSearch (abundant 5,000 quota), and only fall back
    // to parent question answers (100-quota question_discovery) if 0 high-vote hits remain.
    let highVoteCount = validCandidates.filter((c) => c.source.voteUpCount >= 20).length;
    if (
      !breakdown.sourceQuestionUrl &&
      !hitRateLimit &&
      directRecords.length === 0 &&
      validCandidates.length > 0 &&
      highVoteCount < 2
    ) {
      const suffix = breakdown.topicKind === "public_debate" ? "真实经历" : "过来人";
      const authorityQuery = [
        breakdown.options
          .slice(0, 2)
          .map((opt) => opt.trim())
          .filter(Boolean)
          .join(" "),
        suffix,
      ]
        .filter(Boolean)
        .join(" ")
        .slice(0, 40)
        .trim();
      if (authorityQuery && !triedQueries.has(authorityQuery)) {
        triedQueries.add(authorityQuery);
        try {
          const boosted = options?.signal
            ? await zhihu.zhihuSearch(authorityQuery, 10, options.signal)
            : await zhihu.zhihuSearch(authorityQuery, 10);
          if (Array.isArray(boosted?.Items) && boosted.Items.length > 0) {
            allItems.push(...boosted.Items);
            validCandidates = collectValidCandidates(allItems);
            highVoteCount = validCandidates.filter((c) => c.source.voteUpCount >= 20).length;
          }
        } catch {
          // Keep existing search candidates cleanly on error
        }
      }

      if (highVoteCount < 1) {
        const qidScores = new Map<string, number>();
        for (const c of validCandidates) {
          const qid = extractZhihuQuestionId(c.source.url);
          if (!qid) continue;
          qidScores.set(qid, (qidScores.get(qid) ?? 0) + 1 + Math.log10((c.source.voteUpCount || 0) + 1));
        }
        const bestQid = Array.from(qidScores.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (bestQid) {
          const parentQuestionUrl = `https://www.zhihu.com/question/${bestQid}`;
          try {
            const qa = options?.signal
              ? await zhihu.getQuestionAnswers(parentQuestionUrl, 0, 20, options.signal)
              : await zhihu.getQuestionAnswers(parentQuestionUrl, 0, 20);
            const qaItems = Array.isArray(qa?.Items) ? qa.Items : [];
            if (qaItems.length > 0) {
              directRawCount += qaItems.length;
              directRecords = questionAnswersToRecords(
                qaItems,
                parentQuestionUrl,
                breakdown.summary,
                breakdown.options
              );
              validCandidates = collectValidCandidates(allItems);
            }
          } catch {
            // Keep existing search candidates cleanly on error
          }
        }
      }
    }

    // Post-authority two-sided balance guard: if a rich candidate pool (>=3 posts) still completely
    // misses one side of an A-vs-B dilemma, run 1 targeted search for the missing option.
    if (breakdown.options.length >= 2 && validCandidates.length >= 3 && !hitRateLimit) {
      const candidateTexts = validCandidates.map((c) => ({
        chosenOption: c.chosenOption,
        text: `${c.source.title} ${c.quote}`,
      }));
      const missingSide = breakdown.options
        .slice(0, 2)
        .find((opt, i) =>
          countDistinctiveHits(
            candidateTexts,
            opt,
            breakdown.options.filter((_, j) => j !== i)
          ) === 0
        );
      if (missingSide) {
        const suffix = breakdown.topicKind === "public_debate" ? "一线观点" : "过来人 真实体验";
        const balanceQuery = `${missingSide} ${suffix}`.slice(0, 40).trim();
        if (balanceQuery && !triedQueries.has(balanceQuery)) {
          triedQueries.add(balanceQuery);
          try {
            const balanced = options?.signal
              ? await zhihu.zhihuSearch(balanceQuery, 10, options.signal)
              : await zhihu.zhihuSearch(balanceQuery, 10);
            if (Array.isArray(balanced?.Items) && balanced.Items.length > 0) {
              allItems.push(...balanced.Items);
              validCandidates = collectValidCandidates(allItems);
            }
          } catch {
            // Keep existing candidates cleanly
          }
        }
      }
    }

    const rawFetched = directRawCount + allItems.length;
    if (validCandidates.length === 0 && lastSearchError) {
      throw lastSearchError;
    }
    const dedupOrFiltered = Math.max(0, rawFetched - validCandidates.length);
    let ranked = validCandidates.slice(0, 14);
    if (directIsOneSided && validCandidates.length > 14) {
      // Reserve up to 4 candidate slots for supplemental opposing-stance search records so one-sided direct Q&A
      // threads never crowd out genuine opposing Zhihu voices before LLM clustering.
      const directPool = validCandidates.filter((c) => c.source.origin === "direct_question");
      const searchPool = validCandidates.filter((c) => c.source.origin !== "direct_question");
      if (searchPool.length > 0) {
        const reservedSearch = searchPool.slice(0, 4);
        const reservedDirect = directPool.slice(0, 14 - reservedSearch.length);
        ranked = [...reservedDirect, ...reservedSearch];
      }
    }

    if (ranked.length === 0) {
      const fallback = findMatchingPreset(undefined, breakdown.rawInput);
      const topicMismatch = !isPresetTopicRelevant(fallback, breakdown);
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
        ...(await attachAuth(enriched)),
        degraded: true,
        degradedReason: "当前检索词未命中足够的知乎回答，已切换预置真实示例供体验，建议换个更具体的说法再试。",
        ...(topicMismatch ? { fallbackTopicMismatch: true } : {}),
        mode: "preset_fallback",
      };
    }

    const llm = createLlmClient(options?.rt);
    const isDebate = breakdown.topicKind === "public_debate";

    if (llm.isConfigured && ranked.length >= 2) {
      try {
        // Slim clustering input to top 10 high-signal candidates x 220-char excerpt (~42% fewer tokens)
        // so fast clustering completes reliably as live_llm without hitting timeout fallbacks.
        const compactList = ranked.slice(0, 10).map((r) => ({
          sourceId: r.sourceId,
          title: r.source.title,
          votes: r.source.voteUpCount,
          ...(r.source.authorityLevel ? { authority: r.source.authorityLevel } : {}),
          ...(r.backgroundTag ? { badge: r.backgroundTag } : {}),
          origin: r.source.origin,
          author: r.source.authorName,
          excerpt: r.quote.slice(0, 220),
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
              content: isDebate
                ? `你是「纠结圆桌」的席位聚类引擎。根据本场知乎热议议题和真实回答摘要列表，选出 3-4 个观点/判断有明显差异的“一线亲历者/不同观察立场”席位。
严格要求：
1. 只能使用输入里真实存在的 sourceId，每个席位绑定 1-3 个 sourceId，尽量不重复分配。
2. 在保证立场差异的前提下，优先挑选高赞同（votes 更高）、原问题直连（direct_question）或带行业认证/详实论据的深度回答，过滤营销号与培训班导流软文，尽量不要用 1-5 赞的零碎帖子替代高赞回答；如果原帖未明确交代事件结果，hasOutcome 填 false 且 outcomeTag 诚实标为“一线观察”，严禁编造结论。
3. label、stanceTag、outcomeTag、personaSummary 必须严格忠实于所绑定原帖中作者真实写明的职业身份、背景与观点，严禁张冠李戴（例如原帖写后端转AI绝不可标成测试转AI）或编造原帖未提及的数字、年限、学历、在职/脱产状态或结论；3-4 个席位的 stanceTag 须尽量互不相同（至少 2 种对立/差异立场），若候选回答覆盖了正反两面或不同选项，必须为对立双方各留至少 1 席，严禁 4 席一边倒变成回音室。
4. 输出 JSON: { "seats": [{ "label": "≤10字立场席位名", "stanceTag": "≤6字观察立场", "outcomeTag": "≤6字判断或一线观察", "hasOutcome": true/false, "personaSummary": "≤28字简介", "matchReason": "≤16字说明与用户关注焦点的契合点（无明显契合则留空）", "sourceIds": ["zh_..."] }] }`
                : `你是「纠结圆桌」的席位聚类引擎。根据用户纠结和知乎真实回答摘要列表，选出 3-4 个观点/结局有明显差异的“过来人”席位。
严格要求：
1. 只能使用输入里真实存在的 sourceId，每个席位绑定 1-3 个 sourceId，尽量不重复分配。
2. 在保证不同立场/结局的前提下，优先选择高赞同（votes 更高）、原问题直连（direct_question）、亲历详实、非营销号与非培训班导流的回答，尽量避免用 1-5 赞的碎片回复挤掉高赞深度亲历；如果原帖未明确交代最终结局，hasOutcome 填 false 且 outcomeTag 诚实标为“过程分享”，严禁编造结局。
3. label、stanceTag、outcomeTag、personaSummary 必须严格忠实于所绑定原帖中作者实际写出的身份与转型轨迹，严禁张冠李戴或臆造原帖未写过的具体数字/次数/公司/岗位/状态（例如原帖写后端转AI绝不可标成“在职转行测试人”，原帖写一战绝不可标成三战，未写“在职”或“脱产半年”就绝不可硬安标签）；3-4 个席位的 stanceTag 须尽量互不相同（至少 2 种差异立场），若候选回答覆盖了多个选项或正反两面，必须为对立两派各留至少 1 席，严禁 4 席一边倒变成回音室。
4. 输出 JSON: { "seats": [{ "label": "≤10字席位名", "stanceTag": "≤6字选择", "outcomeTag": "≤6字结局或过程分享", "hasOutcome": true/false, "personaSummary": "≤28字简介", "matchReason": "≤16字说明与用户背景的契合点（无明显契合则留空）", "sourceIds": ["zh_..."] }] }`,
            },
            {
              role: "user",
              content: JSON.stringify({
                dilemma: breakdown.summary,
                topicKind: breakdown.topicKind ?? "personal_choice",
                userProfile: breakdown.userProfile,
                options: breakdown.options,
                followUpNote: followUpNote || "",
                candidates: compactList,
              }),
            },
          ],
          { tier: "fast", temperature: 0.3, maxTokens: 1000, timeoutMs: 15_000, signal: options?.signal }
        );

        const byId = new Map(ranked.map((r) => [r.sourceId, r]));
        const assignedSourceIds = new Set<string>();
        const llmSeats: RoundtableSeat[] = [];
        let seatsWithUniquePrimary = 0;
        const rawSeats = Array.isArray(clustered?.seats) ? clustered.seats : [];

        for (const s of rawSeats) {
          if (!s || typeof s !== "object") continue;
          const uniqueSourceIds = Array.isArray(s.sourceIds)
            ? Array.from(
                new Set(s.sourceIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0))
              )
            : [];
          const validExps = uniqueSourceIds
            .map((id) => byId.get(id))
            .filter((x): x is ExperienceRecord => Boolean(x));
          if (validExps.length === 0) continue;

          const unassignedExps = validExps.filter((e) => !assignedSourceIds.has(e.sourceId));
          const exps = (unassignedExps.length > 0 ? unassignedExps : validExps).slice(0, 3);
          if (unassignedExps.length > 0) {
            seatsWithUniquePrimary += 1;
          }
          for (const e of exps) {
            assignedSourceIds.add(e.sourceId);
          }

          const defaultOutcomeTag = isDebate ? "一线观察" : "过程分享";
          const rawOutcome = typeof s.outcomeTag === "string" ? s.outcomeTag.trim() : "";
          const honestOutcome = (
            s.hasOutcome === false ? defaultOutcomeTag : rawOutcome || defaultOutcomeTag
          ).slice(0, 16);
          const rawLabel = typeof s.label === "string" ? s.label.trim().slice(0, 24) : "";
          const rawStance = typeof s.stanceTag === "string" ? s.stanceTag.trim().slice(0, 16) : "";
          const rawPersona = typeof s.personaSummary === "string" ? s.personaSummary.trim().slice(0, 60) : "";
          const rawMatchReason = typeof s.matchReason === "string" ? s.matchReason.trim().slice(0, 32) : "";
          llmSeats.push({
            seatId: `seat_${llmSeats.length + 1}`,
            label:
              rawLabel ||
              (isDebate ? `观察立场 ${llmSeats.length + 1}` : `过来人 ${llmSeats.length + 1}`),
            stanceTag: (rawStance || exps[0].chosenOption).slice(0, 16),
            outcomeTag: honestOutcome,
            personaSummary: (rawPersona || exps[0].keyTakeaway.slice(0, 28)).slice(0, 60),
            matchReason: rawMatchReason || undefined,
            experiences: exps,
          });
          if (llmSeats.length >= 4) break;
        }

        if (llmSeats.length >= 2 && seatsWithUniquePrimary >= 2) {
          const enrichedSeats = enrichSeatSimilarity(llmSeats.slice(0, 4), breakdown, {
            followUpNote,
            hasUserBackground: true,
          });
          const allSources = Array.from(
            new Map(
              enrichedSeats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))
            ).values()
          );
          const evidenceAudit = buildEvidenceAudit(
            enrichedSeats,
            rawFetched,
            dedupOrFiltered,
            validCandidates.length,
            validCandidates
          );
          const directCount = evidenceAudit.directSourceCount ?? 0;
          const supplementCount = evidenceAudit.supplementSourceCount ?? 0;
          const resolvedMode =
            directCount > 0 && supplementCount > 0
              ? "live_question_hybrid"
              : directCount > 0
                ? "live_question_url"
                : "live_llm";
          return {
            seats: enrichedSeats,
            sources: allSources,
            evidenceAudit,
            ...(await attachAuth(enrichedSeats)),
            degraded: false,
            mode: resolvedMode,
          };
        }
      } catch (err) {
        if (options?.signal?.aborted) throw err;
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
    const evidenceAudit = buildEvidenceAudit(
      seats,
      rawFetched,
      dedupOrFiltered,
      validCandidates.length,
      validCandidates
    );
    const directCount = evidenceAudit.directSourceCount ?? 0;
    const supplementCount = evidenceAudit.supplementSourceCount ?? 0;
    const resolvedMode =
      directCount > 0 && supplementCount > 0
        ? "live_question_hybrid"
        : directCount > 0
          ? "live_question_url"
          : "live_heuristic";
    return {
      seats,
      sources,
      evidenceAudit,
      ...(await attachAuth(seats)),
      degraded: false,
      mode: resolvedMode,
    };
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    const isRateLimit = err instanceof ZhihuApiError && err.isRateLimited;
    const fallback = findMatchingPreset(undefined, breakdown.rawInput);
    const topicMismatch = !isPresetTopicRelevant(fallback, breakdown);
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
      ...(await attachAuth(enriched)),
      degraded: true,
      degradedReason: isRateLimit
        ? "知乎开放平台当前触发限流或额度上限（30001），已切换预置真实示例供继续体验。"
        : "知乎接口暂时超时或不可用，已切换预置示例，稍后可重试实时召集。",
      ...(topicMismatch ? { fallbackTopicMismatch: true } : {}),
      mode: "preset_fallback",
    };
  }
}
