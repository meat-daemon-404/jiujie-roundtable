import { createLlmClient } from "@/lib/llm/client";
import { createZhihuClient } from "@/lib/zhihu/client";
import type { RuntimeContext } from "@/server/runtime";
import { getPresetById, STARTER_DILEMMAS } from "../presets";
import type { DilemmaBreakdown } from "../types";
import { extractZhihuQuestionUrl, stripZhihuUrls } from "../url";
import {
  cleanExcerpt,
  heuristicBreakdown,
  normalizeQuickContextChips,
  normalizeShockScenarios,
} from "./shared";

function buildBareUrlGuidanceBreakdown(
  rawInput: string,
  detectedUrl: string,
  preferredTopicKind?: "personal_choice" | "public_debate"
): DilemmaBreakdown {
  const topicKind = preferredTopicKind ?? "personal_choice";
  const keyFactors = ["补充两个纠结选项", "补充当下背景约束", "直接换一个公开热门问题"];
  return {
    rawInput: rawInput.trim(),
    summary: "暂未读到该知乎链接的公开回答，请补充一句话说明你的纠结",
    options: ["补充具体纠结再开桌", "先体验相关高频圆桌"],
    keyFactors,
    userProfile: {
      stage: "待补充议题",
    },
    searchQueries: [],
    followUpQuestions: [
      "未能直接读取到这条知乎链接的公开回答，请用一句话补充你最纠结的两个选项（例如“大厂还是国企”），刘看山立刻为你召集亲历者！",
    ],
    sourceQuestionUrl: detectedUrl,
    topicKind,
    quickContextChips: normalizeQuickContextChips([], keyFactors, topicKind),
  };
}

export async function analyzeDilemma(
  rawInput: string,
  explicitQuestionUrl?: string,
  preferredTopicKind?: "personal_choice" | "public_debate",
  options?: { signal?: AbortSignal; rt?: RuntimeContext }
): Promise<{
  breakdown: DilemmaBreakdown;
  mode: "llm" | "heuristic";
}> {
  const signal = options?.signal;
  const rt = options?.rt;
  const trimmedRawInput = rawInput.trim();
  const detectedUrl =
    (explicitQuestionUrl ? extractZhihuQuestionUrl(explicitQuestionUrl) : null) ??
    extractZhihuQuestionUrl(rawInput);

  // 0ms deterministic fast-path when input matches an exact curated starter dilemma prompt/title
  if (!detectedUrl) {
    const exactStarter = STARTER_DILEMMAS.find(
      (s) => s.prompt.trim() === trimmedRawInput || s.title.trim() === trimmedRawInput
    );
    if (exactStarter) {
      const pack = getPresetById(exactStarter.id);
      if (
        pack &&
        (!preferredTopicKind ||
          (pack.breakdown.topicKind ?? "personal_choice") === preferredTopicKind)
      ) {
        return {
          breakdown: {
            ...structuredClone(pack.breakdown),
            rawInput: trimmedRawInput,
          },
          mode: "llm",
        };
      }
    }
  }

  const noteWithoutUrl = stripZhihuUrls(rawInput);
  const isBareUrlInput = Boolean(detectedUrl && noteWithoutUrl.length < 4);

  let questionAnswerSnippets: string[] = [];
  let zhihuAttempted = false;
  if (detectedUrl) {
    const zhihu = createZhihuClient(rt);
    if (zhihu.isConfigured) {
      zhihuAttempted = true;
      try {
        // Align limit=20 with conveneRoundtable so URL-direct flows hit L1+L2 edge cache in ~0ms
        const qa = signal
          ? await zhihu.getQuestionAnswers(detectedUrl, 0, 20, signal)
          : await zhihu.getQuestionAnswers(detectedUrl, 0, 20);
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

  // Bare Zhihu URL yielded 0 readable answers via Open Platform: never feed raw URL into LLM/heuristic as topic
  if (isBareUrlInput && detectedUrl && zhihuAttempted && questionAnswerSnippets.length === 0) {
    return {
      breakdown: buildBareUrlGuidanceBreakdown(rawInput, detectedUrl, preferredTopicKind),
      mode: "heuristic",
    };
  }

  const llm = createLlmClient(rt);
  const baseTextForFallback = noteWithoutUrl.length >= 4 ? noteWithoutUrl : rawInput;
  if (!llm.isConfigured) {
    if (isBareUrlInput && detectedUrl && questionAnswerSnippets.length === 0) {
      return {
        breakdown: buildBareUrlGuidanceBreakdown(rawInput, detectedUrl, preferredTopicKind),
        mode: "heuristic",
      };
    }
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
- topicKind: "personal_choice" | "public_debate"（凡是“要不要/该不该/选A还是选B/值不值得/怎么选”类个人人生、升学或职业抉择——即使输入是纯知乎问题链接、没写“我”字——一律填 "personal_choice"；仅当输入是“如何评价/怎么看/行业趋势/社会热点事件”等公共议题讨论时才填 "public_debate"）
- summary: string（一句话自然概括本场圆桌议题，≤42字；public_debate 用中性探讨口吻，严禁生硬拼凑“纠结押注未来”）
- options: string[]（优先输出 2 个最核心的对立路径/观点阵营，仅当确有三难/中间折中路线时才放第 3 个作为折中项；每个 ≤10字，必须具体可感知，禁止“押注组织资源博弈”等空泛宏观词）
- keyFactors: string[]（3-4个核心权衡维度/焦点，每个≤10字）
- userProfile: { stage?: string, background?: string, constraints?: string[] }
- searchQueries: string[]（恰好 2 条精准知乎站内检索词，偏向搜出真实亲历回答与一线复盘，避免营销号热词）
- followUpQuestions: string[]（1-2句温柔且贴合当前 topicKind 的刘看山追问）
- quickContextChips: string[]（3-4个高度贴合当前议题的完整短标签，每个 6-14 字，不要带省略号，方便用户一键点击补充自身处境或最关心的视角）
- shockScenarios: string[]（3个该议题最扎心的现实黑天鹅/反事实变数短标题，每个 6-16 字，无省略号，如“二战落榜且存款见底”“入职半年遭遇业务裁撤”）`,
        },
        { role: "user", content: userPrompt },
      ],
      { tier: "fast", temperature: 0.3, maxTokens: 860, timeoutMs: 14_000, signal }
    );

    const cleanList = (raw: unknown, maxItems: number, maxLen: number): string[] => {
      if (!Array.isArray(raw)) return [];
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of raw) {
        if (typeof item !== "string") continue;
        const t = item.trim().slice(0, maxLen);
        if (!t || seen.has(t)) continue;
        seen.add(t);
        out.push(t);
        if (out.length >= maxItems) break;
      }
      return out;
    };

    const fallback = heuristicBreakdown(baseTextForFallback);
    const parsedSummary =
      typeof parsed.summary === "string" && parsed.summary.trim().length >= 2
        ? parsed.summary.trim().slice(0, 120)
        : fallback.summary;
    const rawTopicKind: "personal_choice" | "public_debate" =
      preferredTopicKind ??
      (parsed.topicKind === "public_debate" || parsed.topicKind === "personal_choice"
        ? parsed.topicKind
        : fallback.topicKind ?? "personal_choice");
    const SUMMARY_CHOICE_PATTERN =
      /(该不该|要不要|值不值得|怎么选|二选一|该.{1,10}还是|选.{1,10}还是|继续.{1,8}还是)/;
    const SUMMARY_DEBATE_PATTERN = /(如何评价|怎么评价|如何看待|怎么看待|为何|为什么)/;
    const topicKind: "personal_choice" | "public_debate" =
      !preferredTopicKind &&
      rawTopicKind === "public_debate" &&
      SUMMARY_CHOICE_PATTERN.test(parsedSummary) &&
      !SUMMARY_DEBATE_PATTERN.test(parsedSummary)
        ? "personal_choice"
        : rawTopicKind;
    const parsedOptions = cleanList(parsed.options, 3, 24);
    const parsedFactors = cleanList(parsed.keyFactors, 4, 24);
    const parsedQueries = cleanList(parsed.searchQueries, 2, 60);
    const parsedFollowUps = cleanList(parsed.followUpQuestions, 2, 80);
    const keyFactors = parsedFactors.length > 0 ? parsedFactors : fallback.keyFactors;
    const shockScenarios = normalizeShockScenarios(parsed.shockScenarios);
    const rawProfile =
      parsed.userProfile && typeof parsed.userProfile === "object" && !Array.isArray(parsed.userProfile)
        ? (parsed.userProfile as Record<string, unknown>)
        : null;
    const sanitizedStage =
      rawProfile && typeof rawProfile.stage === "string" && rawProfile.stage.trim()
        ? rawProfile.stage.trim().slice(0, 40)
        : fallback.userProfile.stage;
    const sanitizedBackground =
      rawProfile && typeof rawProfile.background === "string" && rawProfile.background.trim()
        ? rawProfile.background.trim().slice(0, 200)
        : fallback.userProfile.background;
    const sanitizedConstraints = rawProfile ? cleanList(rawProfile.constraints, 5, 40) : [];
    const sanitizedUserProfile: DilemmaBreakdown["userProfile"] = {
      ...(sanitizedStage ? { stage: sanitizedStage } : {}),
      ...(sanitizedBackground ? { background: sanitizedBackground } : {}),
      ...(sanitizedConstraints.length > 0 ? { constraints: sanitizedConstraints } : {}),
    };

    return {
      mode: "llm",
      breakdown: {
        rawInput: rawInput.trim(),
        summary: parsedSummary,
        options: parsedOptions.length >= 2 ? parsedOptions : fallback.options,
        keyFactors,
        userProfile: sanitizedUserProfile,
        searchQueries: parsedQueries.length > 0 ? parsedQueries : fallback.searchQueries.slice(0, 2),
        followUpQuestions: parsedFollowUps.length > 0 ? parsedFollowUps : fallback.followUpQuestions,
        sourceQuestionUrl: detectedUrl ?? undefined,
        topicKind,
        quickContextChips: normalizeQuickContextChips(parsed.quickContextChips, keyFactors, topicKind),
        ...(shockScenarios ? { shockScenarios } : {}),
      },
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn(
      "[analyzeDilemma] LLM breakdown fell back to heuristic:",
      err instanceof Error ? err.message : err
    );
    if (isBareUrlInput && detectedUrl && questionAnswerSnippets.length === 0) {
      return {
        breakdown: buildBareUrlGuidanceBreakdown(rawInput, detectedUrl, preferredTopicKind),
        mode: "heuristic",
      };
    }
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
}
