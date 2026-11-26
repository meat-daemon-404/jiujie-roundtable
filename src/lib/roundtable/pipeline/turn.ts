import { createLlmClient, type LlmClient } from "@/lib/llm/client";
import {
  enforceTurnGrounding,
  findUnsupportedQuantitativeClaims,
  verifyCitations,
} from "../citation";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "../types";
import { type RoundtableStreamEvent, sanitizeContextForEvidenceWhitelist } from "./shared";

const VERIFIED_DELTA_CHUNK_SIZE = 18;
const VERIFIED_DELTA_DELAY_MS = 10;

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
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

  const chars = Array.from(turn.content);
  for (let offset = 0; offset < chars.length; offset += VERIFIED_DELTA_CHUNK_SIZE) {
    if (signal?.aborted) return;
    const delta = chars.slice(offset, offset + VERIFIED_DELTA_CHUNK_SIZE).join("");
    yield { type: "turn_delta", turnId: turn.turnId, delta };
    if (offset + VERIFIED_DELTA_CHUNK_SIZE < chars.length) {
      await sleepWithAbort(VERIFIED_DELTA_DELAY_MS, signal);
    }
  }

  if (signal?.aborted) return;
  yield { type: "turn_done", turn };
}

interface GenerateAndVerifySeatTurnParams {
  llm: LlmClient;
  seat: RoundtableSeat;
  idx: number;
  targetSeats: RoundtableSeat[];
  breakdown: DilemmaBreakdown;
  history: RoundtableTurn[];
  priorTurns: RoundtableTurn[];
  mode: "normal" | "clash";
  isDebate: boolean;
  userMessage?: string;
  userContext?: string;
  contextHint: string;
  leaningHint: string;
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
    targetSeats,
    breakdown,
    history,
    priorTurns,
    mode,
    isDebate,
    userMessage,
    userContext,
    contextHint,
    leaningHint,
    signal,
  } = params;

  const allowedIds = new Set(seat.experiences.map((e) => e.sourceId));
  const allowedTagList = seat.experiences.map((e) => `[来源:${e.sourceId}]`).join("、");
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

  let seatDraft = "";
  try {
    seatDraft = await llm.complete(seatMessages, {
      tier: "main",
      temperature: 0.6,
      maxTokens: 360,
      timeoutMs: 18_000,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    // Graceful per-seat fallback so one transient model hiccup never aborts the table
    const fallbackExp = seat.experiences[0];
    if (fallbackExp) {
      seatDraft = `（网络稍有波动，先为你摘录本席核心原帖观点）知乎答主「${fallbackExp.source.authorName}」提到：“${fallbackExp.quote.slice(0, 120)}……” [来源:${fallbackExp.sourceId}]`;
    }
  }

  let finalSeatContent = seatDraft.trim();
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
    { unsupportedClaims: remainingUnsupported }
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

  // 1. Host turn (true token streaming) + parallel prefetch/verification of seat 0.
  // Seat 0's priorSeatTurn only depends on `history`, never on the host's intro turn,
  // so prefetching & verifying it during host streaming hides verification latency.
  const isDebate = breakdown.topicKind === "public_debate";
  let seat0Error: unknown = null;
  const seat0Promise: Promise<RoundtableTurn | null> | null =
    targetSeats.length > 0
      ? generateAndVerifySeatTurn({
          llm,
          seat: targetSeats[0],
          idx: 0,
          targetSeats,
          breakdown,
          history,
          priorTurns: [],
          mode,
          isDebate,
          userMessage,
          userContext,
          contextHint,
          leaningHint,
          signal,
        }).catch((err) => {
          seat0Error = err;
          return null;
        })
      : null;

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

  // 2. Seat turns — Broadcast-Delay Pipeline Parallelism:
  // Each seat turn is verified, self-repaired (if needed), and grounding-enforced
  // BEFORE emitting turn_start -> paced turn_delta -> turn_done.
  for (const [idx, seat] of targetSeats.entries()) {
    if (signal?.aborted) return;

    let verifiedTurn: RoundtableTurn;
    if (idx === 0 && seat0Promise) {
      const prefetched = await seat0Promise;
      if (signal?.aborted) {
        if (seat0Error) throw seat0Error;
        return;
      }
      if (!prefetched) {
        if (seat0Error) throw seat0Error;
        continue;
      }
      verifiedTurn = prefetched;
    } else {
      verifiedTurn = await generateAndVerifySeatTurn({
        llm,
        seat,
        idx,
        targetSeats,
        breakdown,
        history,
        priorTurns: [...emittedTurns],
        mode,
        isDebate,
        userMessage,
        userContext,
        contextHint,
        leaningHint,
        signal,
      });
    }

    if (signal?.aborted) return;
    emittedTurns.push(verifiedTurn);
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
