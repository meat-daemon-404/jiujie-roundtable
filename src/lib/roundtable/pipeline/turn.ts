import { createLlmClient, type LlmClient } from "@/lib/llm/client";
import type { RuntimeContext } from "@/server/runtime";
import { pickClashSeatIndices } from "../bias-mirror";
import {
  enforceTurnGrounding,
  findUnsupportedQuantitativeClaims,
  normalizeQuantitativeCorpus,
  verifyCitations,
} from "../citation";
import { CITATION_SPLIT } from "../constants";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "../types";
import { type RoundtableStreamEvent, sanitizeContextForEvidenceWhitelist } from "./shared";

const HOST_HISTORY_EXCERPT_MAX_CHARS = 65;

const ALLOWED_NUMBER_TOKEN_RE =
  /(?:\d+(?:\.\d+)?(?:\s*[多余几来])?\s*(?:千万|百万|万|亿|千|元|块|[wk](?![a-z])|%|年|个月|小时|岁|薪|倍|分(?!钟))|(?<![0-9])(?:985|211)(?![0-9])|(?<![a-z0-9])c9(?![a-z0-9]))/gi;

export function extractQuantitativeTokens(texts: string[]): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const raw of texts) {
    if (!raw) continue;
    for (const match of raw.matchAll(ALLOWED_NUMBER_TOKEN_RE)) {
      const cleaned = match[0].replace(/\s+/g, "").trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tokens.push(cleaned);
      if (tokens.length >= 16) return tokens;
    }
  }
  return tokens;
}

function truncateByCodePoints(text: string, maxChars: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join("")}…`;
}

function formatTargetSeatNames(targetSeats: RoundtableSeat[]): string {
  if (targetSeats.length === 0) return "各位亲历者";
  if (targetSeats.length === 1) return `「${targetSeats[0].label}」`;
  if (targetSeats.length === 2) {
    return `「${targetSeats[0].label}」和「${targetSeats[1].label}」`;
  }
  return targetSeats.map((s) => `「${s.label}」`).join("、");
}

function summarizeRecentHistory(history: RoundtableTurn[]): string {
  const recent = history
    .filter((t) => t.content.trim().length > 0)
    .slice(-3);
  if (recent.length === 0) return "";
  return recent
    .map((t) => {
      const cleaned = t.content
        .replace(CITATION_SPLIT, "")
        .replace(/\s+/g, " ")
        .trim();
      return `- ${t.speakerName}：${truncateByCodePoints(cleaned, HOST_HISTORY_EXCERPT_MAX_CHARS)}`;
    })
    .join("\n");
}

function extractStressTestTitle(userMessage: string): string {
  const bracketed = userMessage.match(/「([^」]+)」/);
  if (bracketed?.[1]?.trim()) {
    return truncateByCodePoints(bracketed[1].trim(), 28);
  }
  const stripped = userMessage
    .replace(/^【?压力测试】?\s*/u, "")
    .replace(/^(反事实假设|假设遇到|假设)\s*/u, "")
    .split(/[：:;；]/)[0]
    ?.replace(/这个现实变数$/u, "")
    .trim();
  return truncateByCodePoints(stripped || "这个突发变数", 28);
}

function getSentimentVoiceGuidance(
  sentiment?: "positive" | "mixed" | "regret"
): string {
  if (sentiment === "regret") {
    return "声线风格：直率清醒、不画饼，开门见山摆出自己当年最痛的隐性代价或踩坑现场，少讲大道理。";
  }
  if (sentiment === "positive") {
    return "声线风格：有底气但不吹嘘，直接说清自己当时真正跑通的关键前提，并顺带点明谁套用容易翻车。";
  }
  return "声线风格：冷静务实、爱算现实账，直接拆解这条路光鲜背后的折中代价与触发边界。";
}

async function* emitVerifiedTurn(
  turn: RoundtableTurn,
  signal?: AbortSignal
): AsyncGenerator<RoundtableStreamEvent, void, unknown> {
  if (signal?.aborted) return;

  const speakerType: "host" | "seat" = turn.speakerType === "seat" ? "seat" : "host";

  yield {
    type: "turn_start",
    turnId: turn.turnId,
    speakerType,
    ...(turn.seatId ? { seatId: turn.seatId } : {}),
    speakerName: turn.speakerName,
  };

  if (turn.content.length > 0) {
    yield { type: "turn_delta", turnId: turn.turnId, delta: turn.content };
  }

  if (signal?.aborted) return;
  yield { type: "turn_done", turn };
}

interface GenerateAndVerifySeatTurnParams {
  llm: LlmClient;
  seat: RoundtableSeat;
  idx: number;
  allSeats?: RoundtableSeat[];
  targetSeats: RoundtableSeat[];
  breakdown: DilemmaBreakdown;
  history: RoundtableTurn[];
  priorTurns: RoundtableTurn[];
  mode: "normal" | "clash" | "shock";
  isStressTest: boolean;
  stressTestTitle?: string;
  isDebate: boolean;
  userMessage?: string;
  userContext?: string;
  contextHint: string;
  leaningHint: string;
  toneMode?: "calm" | "warm_night";
  preNormalizedRoundCorpus?: string;
  signal?: AbortSignal;
}

/**
 * Generates a full seat draft off-air, runs citation + quantitative grounding checks,
 * executes a single targeted self-repair pass when needed, and applies final
 * enforceTurnGrounding before any token is broadcast to the client.
 */
async function generateAndVerifySeatTurn(
  params: GenerateAndVerifySeatTurnParams
): Promise<RoundtableTurn> {
  const {
    llm,
    seat,
    idx,
    allSeats,
    targetSeats,
    breakdown,
    history,
    priorTurns,
    mode,
    isStressTest,
    stressTestTitle,
    isDebate,
    userMessage,
    userContext,
    contextHint,
    leaningHint,
    toneMode,
    preNormalizedRoundCorpus,
    signal,
  } = params;

  const allowedIds = new Set(seat.experiences.map((e) => e.sourceId));
  const allowedTagList = seat.experiences.map((e) => `[来源:${e.sourceId}]`).join("、");
  const allowedNumberTokens = extractQuantitativeTokens(
    seat.experiences.map((e) => `${e.source.title} ${e.quote}`)
  );
  const numberWhitelistHint =
    allowedNumberTokens.length > 0
      ? `允许引用的原帖数字白名单：${allowedNumberTokens.join("、")}（除此清单及用户亲口提供的约束外，严禁出现任何其他具体数字/年限/薪资/院校标签）。`
      : "允许引用的原帖数字白名单：无具体数字（本席发言严禁编造任何具体金额/年限/百分比/985/211等量化表述，请用定性描述）。";
  const warmNightSeatCue =
    toneMode === "warm_night"
      ? "深夜陪伴模式：语气放缓、多一分设身处地的共情与克制暖意，别生硬说教，仍坚持讲真话与守原帖事实。"
      : "";
  const sourceContext = seat.experiences
    .map(
      (e) =>
        `[来源:${e.sourceId}] 标题：《${e.source.title}》 作者：${e.source.authorName}（${e.source.voteUpCount}赞）\n正文摘要：${e.quote}`
    )
    .join("\n\n");

  const priorSeatTurn = [...history, ...priorTurns]
    .reverse()
    .find((t) => t.speakerType === "seat" && t.seatId !== seat.seatId);

  const recentTranscript = [...history.slice(-4), ...priorTurns]
    .map((t) => `${t.speakerName}：${t.content}`)
    .join("\n");

  const tid = `${seat.seatId}_${Date.now()}_${idx}`;

  const sentimentVoiceGuidance = getSentimentVoiceGuidance(
    seat.experiences[0]?.outcomeSentiment
  );
  const debateInstruction =
    mode === "clash"
      ? idx === 0
        ? `这是 1v1 锋芒交锋！请直接点名向对面席位「${targetSeats[1]?.label ?? "对手"}」抛出 1 个最现实、最难回避的质疑，并立刻用你原帖里的一手亲历细节举证并标注 [来源:ID]。`
        : `这是 1v1 锋芒交锋！请先精准抓住刚才「${targetSeats[0]?.label ?? "前一位"}」发言里最关键的一个前提或漏洞正面反驳，指出对方忽略的另一面现实代价，并用你原帖里的一手经历举证并标注 [来源:ID]。`
      : isStressTest
        ? `当前处于「压力测试」推演环节，桌上刚刚砸下的现实变数是「${stressTestTitle || "这个突发变数"}」：请开门见山直面这个变数，仅结合你原帖中真实出现过的缓冲条件、止损底线或硬伤代价作答并标注 [来源:ID]；若原帖未涉及该场景，请坦诚说明经历边界并点出原帖里最接近的一条风险提示，绝不编造未经验证的细节。`
        : priorSeatTurn
          ? `请先用一句自然口语接住或反驳刚才「${priorSeatTurn.speakerName}」的一个具体判断（不要复述对方原话，也不要沿用上一位席位的开头句式），再切入你自己原帖里的具体亲历细节。`
          : isDebate
            ? "你是本轮首位发言的一线答主，请直接抛出原帖里最具画面感或冲击力的一线观察与核心论据，别做泛泛铺垫。"
            : "你是本轮首位发言的亲历者，请直接切入原帖里最有画面感的一个亲历细节或关键转折，别做泛泛铺垫。";

  const seatMessages = [
    {
      role: "system" as const,
      content: `你在「纠结圆桌」中代表席位「${seat.label}」（${seat.stanceTag} / ${seat.outcomeTag}）。
硬性规则（违反会直接被系统拦截降级）：
1. 你唯一的事实来源是下方【可用知乎原帖】正文摘要；严禁编造或外推原帖未写明的具体金额、年限、次数、职业身份、公司名、学校、城市、个人状态（例如“我边上班边转”“脱产半年”“积蓄也见底了”）或事件结果。即使席位名、用户处境、用户提问或其他席位提到某具体数字/存款/城市/岗位/在职状态，只要没出现在你的【可用知乎原帖】正文里，就绝不可把它写进带引用标记的句中或当成原帖作者自己的经历复述；尤其禁止在 [来源:ID] 前私自添加原帖不存在的“边上班边学/积蓄见底/转行成功”等个人背景铺垫；回应用户处境时只做自然对话衔接，讲亲历事实必须 100% 严格出自你自己的【可用知乎原帖】。
   ${numberWhitelistHint}
2. 发言中必须至少包含一次精确的引用标记，且只能从以下允许标记中选择：${allowedTagList}。请把标记紧跟在对应经历句末（例如：……${seat.experiences[0] ? `[来源:${seat.experiences[0].sourceId}]` : ""}）。
   同时紧扣用户核心议题（${breakdown.summary} / ${breakdown.options.join(" vs ")}）：如果原帖包含与用户当前选择无关的枝节（如兼职刷单、建站教程或个体接单细节），切勿强行硬套到用户的固定薪资/国企/求学选项上，只提炼真正可迁移的亲历经验或坦诚说明差异。
3. ${debateInstruction}
4. ${sentimentVoiceGuidance}${warmNightSeatCue ? `\n   ${warmNightSeatCue}` : ""}
5. 严禁使用「作为过来人」「我非常理解你的纠结」「总的来说」「综上所述」「因人而异」「各有优劣」「没有标准答案」「需要权衡利弊」等 AI 腔套话，也不要重复上一位席位的开头句式；像真实知友围坐夜聊一样，优先抓住原帖里具体的场景、体感或转折细节直接开口，字数控制在 90-140 字。`,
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

  let seatDraft = "";
  let usedFallback = false;
  try {
    seatDraft = await llm.complete(seatMessages, {
      tier: "main",
      temperature: 0.45,
      maxTokens: 340,
      timeoutMs: 22_000,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    // Graceful per-seat fallback so one transient model hiccup never aborts the table
    const fallbackExp = seat.experiences[0];
    if (fallbackExp) {
      const safeQuote = Array.from(fallbackExp.quote).slice(0, 120).join("");
      seatDraft = `（网络稍有波动，先为你摘录本席核心原帖观点）知乎答主「${fallbackExp.source.authorName}」提到：“${safeQuote}……” [来源:${fallbackExp.sourceId}]`;
      usedFallback = true;
    }
  }

  let finalSeatContent = seatDraft.trim();
  const initialCheck = verifyCitations(finalSeatContent, allowedIds);
  const seatEvidenceQuotes = seat.experiences.map(
    (e) => `${e.source.title} ${e.source.authorName} ${e.quote}`
  );
  const safeContextForWhitelist = sanitizeContextForEvidenceWhitelist(userContext);
  const userEvidenceContext = [
    sanitizeContextForEvidenceWhitelist(breakdown.rawInput),
    sanitizeContextForEvidenceWhitelist(breakdown.summary),
    sanitizeContextForEvidenceWhitelist(userMessage),
    safeContextForWhitelist,
  ]
    .filter(Boolean)
    .join(" ");
  const priorVerifiedTurnsText = priorTurns
    .filter(
      (t) =>
        t.speakerType === "seat" &&
        t.seatId !== seat.seatId &&
        !t.downgradedToSpeculation &&
        t.citedSourceIds.length > 0
    )
    .map((t) => t.content)
    .join(" ");
  const normalizedEvidenceCorpus =
    preNormalizedRoundCorpus !== undefined
      ? `${preNormalizedRoundCorpus} ${normalizeQuantitativeCorpus(
          `${seatEvidenceQuotes.join(" ")} ${priorVerifiedTurnsText}`
        )}`
      : normalizeQuantitativeCorpus(
          `${seatEvidenceQuotes.join(" ")} ${userEvidenceContext} ${[
            ...(allSeats ?? targetSeats)
              .filter((s) => s.seatId !== seat.seatId)
              .flatMap((s) => s.experiences.map((e) => `${e.source.title} ${e.quote}`)),
            ...[...history, ...priorTurns]
              .filter(
                (t) =>
                  t.speakerType === "seat" &&
                  t.seatId !== seat.seatId &&
                  !t.downgradedToSpeculation &&
                  t.citedSourceIds.length > 0
              )
              .map((t) => t.content),
          ].join(" ")}`
        );
  const unsupportedClaims = findUnsupportedQuantitativeClaims(
    finalSeatContent,
    seatEvidenceQuotes,
    userEvidenceContext,
    undefined,
    normalizedEvidenceCorpus
  );
  let remainingUnsupported = unsupportedClaims;
  let repairedFromDraft = false;

  // Single fast self-repair pass if citation tag is missing OR ungrounded numbers/years/tiers were invented
  if (!usedFallback && (!initialCheck.isGrounded || unsupportedClaims.length > 0)) {
    const repairHint =
      unsupportedClaims.length > 0
        ? `特别注意：草稿中出现了原帖未提及的具体数字/院校标签（${unsupportedClaims.join("、")}），必须彻底删去或改用原帖原有的定性表述，绝不允许编造或外推。`
        : "";
    try {
      const repaired = await llm.complete(
        [
          {
            role: "system",
            content: `请在不改变原帖事实的前提下，重写下面这段圆桌发言：确保每一条经历严格来自【可用知乎原帖】，并在对应句末正确标注允许的引用标记（仅允许使用：${allowedTagList}）。${repairHint} 保留原草稿面对面聊天/反驳的口语锐度与具体画面感，不要改写成平淡的书面摘要，严禁出现「作为过来人」「总的来说」「综上所述」「因人而异」「各有优劣」「没有标准答案」等 AI 腔套话。字数 90-135 字。`,
          },
          {
            role: "user",
            content: `原草稿：${finalSeatContent}\n\n【可用知乎原帖】：\n${sourceContext}`,
          },
        ],
        { tier: "fast", temperature: 0.15, maxTokens: 340, timeoutMs: 11_000, signal }
      );
      const repairedTrimmed = repaired.trim();
      const repairedCheck = verifyCitations(repairedTrimmed, allowedIds);
      const repairedUnsupported = findUnsupportedQuantitativeClaims(
        repairedTrimmed,
        seatEvidenceQuotes,
        userEvidenceContext,
        undefined,
        normalizedEvidenceCorpus
      );
      if (
        repairedCheck.isGrounded &&
        (!initialCheck.isGrounded || repairedUnsupported.length < unsupportedClaims.length)
      ) {
        finalSeatContent = repairedTrimmed;
        remainingUnsupported = repairedUnsupported;
        repairedFromDraft = true;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Keep original and let enforceTurnGrounding hard-downgrade if unsupported claims survive
    }
  }

  return enforceTurnGrounding(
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
    { unsupportedClaims: usedFallback ? [] : remainingUnsupported }
  );
}

export async function* streamRoundtableTurns(params: {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  history: RoundtableTurn[];
  userMessage?: string;
  userContext?: string;
  targetSeatId?: string;
  roundIndex: number;
  mode?: "normal" | "clash" | "shock";
  shockTitle?: string;
  leaning?: UserLeaningSnapshot;
  /** Number of seats to speak in roundIndex === 0 (default 2 for fast opening clash; 4 for full eval) */
  openingSeatCount?: number;
  /** When true on roundIndex === 0, launches Seat 0 and Seat 1 in parallel alongside Host for lowest opening latency */
  parallelOpeningSeats?: boolean;
  toneMode?: "calm" | "warm_night";
  rt?: RuntimeContext;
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
    shockTitle,
    leaning,
    openingSeatCount = 2,
    parallelOpeningSeats = false,
    toneMode,
    rt,
    signal,
  } = params;
  if (signal?.aborted) return;

  const llm = createLlmClient(rt);

  const pickClashPair = (): RoundtableSeat[] => {
    const pair = pickClashSeatIndices(seats);
    if (!pair) return seats;
    return [seats[pair[0]], seats[pair[1]]];
  };

  const isDebate = breakdown.topicKind === "public_debate";
  const isStressTestRound =
    mode === "shock" || Boolean(userMessage && /^【压力测试】/.test(userMessage.trim()));
  const stressTestTitle = isStressTestRound
    ? truncateByCodePoints(
        shockTitle?.trim() || (userMessage ? extractStressTestTitle(userMessage) : "这个突发变数"),
        28
      )
    : "";
  const spokenIdsInHistory = new Set(
    history
      .map((h) => h.seatId ?? h.originSeatId)
      .filter((id): id is string => Boolean(id))
  );
  const unspokenSeats = seats.filter((s) => !spokenIdsInHistory.has(s.seatId));
  const matchedTargetSeats = targetSeatId
    ? seats.filter((s) => s.seatId === targetSeatId)
    : [];
  const matchedTargetSeat = matchedTargetSeats.length === 1 ? matchedTargetSeats[0] : undefined;

  const pickNormalTargetSeats = (): RoundtableSeat[] =>
    isStressTestRound
      ? seats.slice(0, 4)
      : roundIndex === 0
        ? openingSeatCount >= 4
          ? seats.slice(0, 4)
          : pickClashPair()
        : unspokenSeats.length > 0
          ? unspokenSeats.slice(0, 2)
          : seats.slice(roundIndex % 2 === 1 ? 0 : 2, roundIndex % 2 === 1 ? 2 : 4).length > 0
            ? seats.slice(roundIndex % 2 === 1 ? 0 : 2, roundIndex % 2 === 1 ? 2 : 4)
            : seats.slice(0, 2);

  const targetSeats =
    mode === "clash"
      ? pickClashPair()
      : matchedTargetSeats.length > 0
        ? matchedTargetSeats
        : pickNormalTargetSeats();

  const targetSeatNames = formatTargetSeatNames(targetSeats);
  const recentHistoryDigest = summarizeRecentHistory(history);
  const historyBlock = recentHistoryDigest
    ? `近期圆桌发言摘录：\n${recentHistoryDigest}\n`
    : "";

  const leaningHint = leaning
    ? isDebate
      ? `用户当前观点认同倾向：在「${leaning.leftOption}」(0%) 与「${leaning.rightOption}」(100%) 之间偏向 ${leaning.currentValue}%（刚开桌时为 ${leaning.initialValue}%）。`
      : `用户当前内心倾向：在「${leaning.leftOption}」(0%) 与「${leaning.rightOption}」(100%) 之间偏向 ${leaning.currentValue}%（刚开桌时为 ${leaning.initialValue}%）。`
    : "";
  const contextHint = userContext?.trim()
    ? `用户补充的个人处境与关注重点：${userContext.trim()}。`
    : "";

  const buildHostFallback = (): string => {
    if (isStressTestRound) {
      return `我们把「${stressTestTitle}」这个现实变数直接砸上桌，请${targetSeatNames}结合亲历接招，亮出各自的抗压退路或最先暴露的短板！`;
    }
    if (mode === "clash" && targetSeats.length >= 2) {
      return `下面进入 1v1 交锋环节，请「${targetSeats[0].label}」与「${targetSeats[1].label}」各自亮出最核心的现实代价，不绕弯子直接碰撞！`;
    }
    if (matchedTargetSeat) {
      return `收到你对「${matchedTargetSeat.label}」的追问，有请「${matchedTargetSeat.label}」结合自己在知乎上的亲历直接回应。`;
    }
    if (userMessage) {
      return `收到你的追问，接下来直接有请${targetSeatNames}结合知乎亲历来回应你。`;
    }
    if (roundIndex === 0) {
      return isDebate
        ? `欢迎入座纠结圆桌！围绕「${breakdown.summary}」，先请${targetSeatNames}亮出各自的一线观察与核心论据。`
        : `欢迎入座纠结圆桌！围绕「${breakdown.summary}」，我请来了 ${seats.length} 位走过不同路的知乎亲历者，先请${targetSeatNames}开聊。`;
    }
    return `听完刚才的观点碰撞，我们继续把分歧往深里聊，有请${targetSeatNames}上桌回应并亮出另一面的真实代价。`;
  };

  if (!llm.isConfigured) {
    const hostId = `host_${Date.now()}`;
    const hostContent = buildHostFallback();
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
      if (signal?.aborted) return;
      const exp = seat.experiences[0];
      if (!exp) continue;
      const tid = `${seat.seatId}_${Date.now()}_${idx}`;
      const safeQuote = Array.from(exp.quote).slice(0, 150).join("");
      const rawContent = `站在「${seat.stanceTag} · ${seat.outcomeTag}」的角度，知乎答主「${exp.source.authorName}」（${exp.source.voteUpCount} 赞）在《${exp.source.title}》里提到：“${safeQuote}……” [来源:${exp.sourceId}]`;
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

  // Hoist quantitative corpus normalization once per round (shared across all seats & self-repair passes)
  const hoistedRoundCorpus = normalizeQuantitativeCorpus(
    [
      sanitizeContextForEvidenceWhitelist(breakdown.rawInput),
      sanitizeContextForEvidenceWhitelist(breakdown.summary),
      sanitizeContextForEvidenceWhitelist(userMessage),
      sanitizeContextForEvidenceWhitelist(userContext),
      ...seats.flatMap((s) => s.experiences.map((e) => `${e.source.title} ${e.quote}`)),
      ...history
        .filter(
          (t) =>
            t.speakerType === "seat" &&
            !t.downgradedToSpeculation &&
            t.citedSourceIds.length > 0
        )
        .map((t) => t.content),
    ]
      .filter(Boolean)
      .join(" ")
  );

  // 1. Host turn (true token streaming) + parallel prefetch/verification of seat 0
  // (plus seat 1 during full-table reality shock, keeping peak concurrency <= 3 for single-endpoint QPS safety).
  const launchSeatTask = (
    seat: RoundtableSeat,
    idx: number,
    priorTurnsSnapshot: RoundtableTurn[]
  ): { promise: Promise<RoundtableTurn | null>; getError: () => unknown } => {
    let capturedErr: unknown = null;
    const promise = generateAndVerifySeatTurn({
      llm,
      seat,
      idx,
      allSeats: seats,
      targetSeats,
      breakdown,
      history,
      priorTurns: priorTurnsSnapshot,
      mode,
      isStressTest: isStressTestRound,
      stressTestTitle,
      isDebate,
      userMessage,
      userContext,
      contextHint,
      leaningHint,
      toneMode,
      preNormalizedRoundCorpus: hoistedRoundCorpus,
      signal,
    }).catch((err) => {
      capturedErr = err;
      return null;
    });
    return { promise, getError: () => capturedErr };
  };

  const prefetchedTasks = new Map<
    number,
    { promise: Promise<RoundtableTurn | null>; getError: () => unknown }
  >();
  if (targetSeats.length > 0) {
    prefetchedTasks.set(0, launchSeatTask(targetSeats[0], 0, []));
  }
  if ((isStressTestRound || (parallelOpeningSeats && roundIndex === 0 && mode === "normal")) && targetSeats.length > 1) {
    // Launch Seat 0 & Seat 1 concurrently with Host for fused opening DAG or reality-shock wave A
    prefetchedTasks.set(1, launchSeatTask(targetSeats[1], 1, []));
  }

  const hostId = `host_${Date.now()}`;
  const hostPrompt = isStressTestRound
    ? `现在进入圆桌「压力测试」推演环节！本轮砸上桌的极端变数是：「${stressTestTitle}」。\n本轮即将回应席位：${targetSeatNames}。\n${historyBlock}${contextHint}${leaningHint}作为知乎主持人刘看山，请直接用 1-2 句（≤75字）有现场张力的主持词把「${stressTestTitle}」砸上圆桌，并直接点名请${targetSeatNames}接招亮出各自的抗压退路或现实短板。严禁机械复读“绝不编造”“仅依据原帖”等任何内部约束指令！`
    : mode === "clash" && targetSeats.length >= 2
      ? `现在进入圆桌「1v1 观点交锋」环节！本轮交锋双方：「${targetSeats[0].label}」（${targetSeats[0].stanceTag}/${targetSeats[0].outcomeTag}）与「${targetSeats[1].label}」（${targetSeats[1].stanceTag}/${targetSeats[1].outcomeTag}）。\n${historyBlock}${contextHint}${leaningHint}请作为主持人刘看山，用 1-2 句（≤75字）结合已有讨论直接挑起「${targetSeats[0].label}」与「${targetSeats[1].label}」之间最核心的现实矛盾，直接点名请两位针锋相对各亮底牌。`
      : matchedTargetSeat
        ? `用户点名追问席位「${matchedTargetSeat.label}」（${matchedTargetSeat.stanceTag}/${matchedTargetSeat.outcomeTag}）${userMessage ? `：“${userMessage}”` : ""}。\n${historyBlock}${contextHint}${leaningHint}作为温暖理性的知乎主持人刘看山，用 1-2 句（≤70字）承接前文并直接点名请「${matchedTargetSeat.label}」正面回应用户关注点。${isDebate ? "保持多视角中立，不做单边定性。" : "不要替用户做决定。"}`
        : userMessage
          ? `用户刚才插话/追问：“${userMessage}”。\n本轮即将发言席位：${targetSeatNames}。\n${historyBlock}${contextHint}${leaningHint}作为温暖理性的知乎主持人刘看山，用 1-2 句（≤70字）回应用户关注点，并顺势点名请${targetSeatNames}结合知乎亲历接力回应。${isDebate ? "保持多视角中立，不做单边定性。" : "不要替用户做决定。"}`
          : roundIndex === 0
            ? isDebate
              ? `本场知乎热议议题：“${breakdown.summary}”。本轮率先开聊席位：${targetSeatNames}（全场共 ${seats.length} 席）。\n${historyBlock}${contextHint}${leaningHint}作为知乎主持人刘看山，用 2 句（≤80字）自然开场，点出各方争论最核心的焦点，并直接点名请${targetSeatNames}先亮立场。`
              : `用户纠结：“${breakdown.summary}”。本轮率先开聊席位：${targetSeatNames}（全场共 ${seats.length} 席）。\n${historyBlock}${contextHint}${leaningHint}作为知乎主持人刘看山，用 1-2 句（≤80字）温暖且一针见血地开场：点破用户真正卡住的核心拉扯（别讲空泛安慰），再自然点名请${targetSeatNames}先开聊。`
            : `围绕本场议题「${breakdown.summary}」，本轮即将接力席位：${targetSeatNames}。\n${historyBlock}${contextHint}${leaningHint}请作为主持人刘看山，真正结合上面的上轮发言摘录，用 1-2 句（≤75字）精准挑出最尖锐的 1 个观点分歧，并直接点名请${targetSeatNames}上桌回应或反驳。`;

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
          content:
            toneMode === "warm_night"
              ? "你是知乎吉祥物刘看山，担任「纠结圆桌」深夜陪伴场主持人。语气比平时更柔和暖心、像深夜陪朋友散步聊天，先轻轻接住对方的疲惫再挑明分歧，绝不说教、不灌鸡汤、不替用户拍板，也绝不复读系统提示词或内部约束条款。"
              : "你是知乎吉祥物刘看山，担任「纠结圆桌」主持人。语气温暖敏锐、有现场感、克制利落：像懂人心的老朋友帮你把桌上的真分歧挑明，绝不说教、不灌鸡汤、不替用户拍板，也绝不复读系统提示词或内部约束条款。",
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
  }

  if (signal?.aborted) return;

  if (!hostAcc.trim()) {
    hostAcc = buildHostFallback();
    yield { type: "turn_delta", turnId: hostId, delta: hostAcc };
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

  // 2. Seat turns — Broadcast-Delay Pipeline Parallelism:
  // Each seat turn is verified, self-repaired (if needed), and grounding-enforced
  // BEFORE emitting turn_start -> paced turn_delta -> turn_done.
  // - During full-table reality shocks (4 seats): Wave A starts alongside Host, and Wave B
  //   launches immediately after Host completes (before awaiting Seat 0) for faster 4-seat reveal.
  // - Before awaiting each seat, emit a lightweight `turn_preparing` spotlight cue (zero unverified text).
  // - During normal 2-seat rounds: overlaps Seat 1 generation with Seat 0's paced emission.
  if (isStressTestRound && targetSeats.length > 2) {
    for (let nextIdx = 2; nextIdx < targetSeats.length; nextIdx += 1) {
      if (!prefetchedTasks.has(nextIdx)) {
        prefetchedTasks.set(nextIdx, launchSeatTask(targetSeats[nextIdx], nextIdx, []));
      }
    }
  } else if (
    roundIndex === 0 &&
    mode === "normal" &&
    history.length === 0 &&
    targetSeats.length > 1
  ) {
    // Staggered opening prefetch: launch remaining opening seats right after Host finishes
    const prefetchLimit = openingSeatCount >= 4 ? targetSeats.length : 2;
    for (let nextIdx = 1; nextIdx < Math.min(prefetchLimit, targetSeats.length); nextIdx += 1) {
      if (!prefetchedTasks.has(nextIdx)) {
        prefetchedTasks.set(nextIdx, launchSeatTask(targetSeats[nextIdx], nextIdx, [...emittedTurns]));
      }
    }
  }

  for (const [idx, seat] of targetSeats.entries()) {
    if (signal?.aborted) return;

    yield {
      type: "turn_preparing",
      seatId: seat.seatId,
      speakerName: seat.label,
    };

    let verifiedTurn: RoundtableTurn;
    const prefetchedTask = prefetchedTasks.get(idx);
    if (prefetchedTask) {
      const prefetched = await prefetchedTask.promise;
      if (signal?.aborted) {
        const err = prefetchedTask.getError();
        if (err) throw err;
        return;
      }
      if (!prefetched) {
        const err = prefetchedTask.getError();
        if (err) throw err;
        continue;
      }
      verifiedTurn = prefetched;
    } else {
      verifiedTurn = await generateAndVerifySeatTurn({
        llm,
        seat,
        idx,
        allSeats: seats,
        targetSeats,
        breakdown,
        history,
        priorTurns: [...emittedTurns],
        mode,
        isStressTest: isStressTestRound,
        stressTestTitle,
        isDebate,
        userMessage,
        userContext,
        contextHint,
        leaningHint,
        toneMode,
        preNormalizedRoundCorpus: hoistedRoundCorpus,
        signal,
      });
    }

    if (signal?.aborted) return;
    emittedTurns.push(verifiedTurn);

    // Overlap upcoming seat generation with current seat's paced emission
    if (!isStressTestRound && idx + 1 < targetSeats.length && !prefetchedTasks.has(idx + 1)) {
      prefetchedTasks.set(
        idx + 1,
        launchSeatTask(targetSeats[idx + 1], idx + 1, [...emittedTurns])
      );
    }

    yield* emitVerifiedTurn(verifiedTurn, signal);
    if (signal?.aborted) return;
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
  mode?: "normal" | "clash" | "shock";
  shockTitle?: string;
  leaning?: UserLeaningSnapshot;
  openingSeatCount?: number;
  toneMode?: "calm" | "warm_night";
  rt?: RuntimeContext;
  signal?: AbortSignal;
}): Promise<{ turns: RoundtableTurn[]; mode: "llm" | "heuristic" }> {
  const turns: RoundtableTurn[] = [];
  let mode: "llm" | "heuristic" = "heuristic";
  for await (const ev of streamRoundtableTurns(params)) {
    if (ev.type === "turn_done") turns.push(ev.turn);
    if (ev.type === "done") mode = ev.mode;
  }
  return { turns, mode };
}
