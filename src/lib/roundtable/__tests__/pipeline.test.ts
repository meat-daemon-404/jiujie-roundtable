import { describe, expect, it, vi } from "vitest";
import { LlmClient } from "@/lib/llm/client";
import { findUnsupportedQuantitativeClaims } from "../citation";
import {
  analyzeDilemma,
  conveneRoundtable,
  generateDecisionCard,
  generateRoundtableTurns,
  inferTopicKind,
  normalizeQuickContextChips,
  type RoundtableStreamEvent,
  sanitizeContextForEvidenceWhitelist,
  streamRoundtableTurns,
} from "../pipeline";
import { FALLBACK_PRESET } from "../presets";
import { signRoundtableSeats, verifyRoundtableSeatsSignature } from "../seat-token";
import { enrichSeatSimilarity } from "../similarity";

describe("roundtable graceful degradation without API keys", () => {
  it("falls back cleanly to heuristic breakdown, real preset pack, and decision card", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;

    try {
      const a = await analyzeDilemma("纠结继续在大厂加班还是去国企养老？");
      expect(a.mode).toBe("heuristic");
      expect(a.breakdown.options.length).toBeGreaterThanOrEqual(2);
      expect(a.breakdown.topicKind).toBe("personal_choice");
      expect(a.breakdown.quickContextChips?.length).toBeGreaterThanOrEqual(3);
      expect(a.breakdown.searchQueries.length).toBe(2);

      const c = await conveneRoundtable(a.breakdown);
      expect(c.degraded).toBe(true);
      expect(c.degradedReason).toBeTruthy();
      expect(c.seats.length).toBeGreaterThanOrEqual(3);

      const cardRes = await generateDecisionCard({
        breakdown: a.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
        leaning: {
          initialValue: 50,
          currentValue: 75,
          leftOption: "大厂",
          rightOption: "国企",
        },
      });
      expect(cardRes.card.leaningShiftSummary).toContain("50%");
      expect(cardRes.card.leaningShiftSummary).toContain("75%");
      expect(cardRes.card.sources.length).toBeGreaterThanOrEqual(3);
    } finally {
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });

  it("distinguishes public debate topics and generates complete non-truncated chips", () => {
    expect(inferTopicKind("如何评价谷歌 AI 逆袭？")).toBe("public_debate");
    expect(inferTopicKind("双非大三，纠结考研还是直接进大厂")).toBe("personal_choice");

    const chips = normalizeQuickContextChips(
      ["+ 想看反方核心质疑。", "太短", "这是一段故意超长超过十八个字符会被过滤掉的无效背景芯片测试"],
      ["技术护城河", "商业化落地"],
      "public_debate"
    );
    expect(chips.length).toBeGreaterThanOrEqual(3);
    expect(chips).toContain("想看反方核心质疑");
    expect(chips.every((c) => c.length >= 4 && c.length <= 18 && !c.includes("…"))).toBe(true);
  });

  it("recalculates live seat similarity without breaking immutable seatSignature", () => {
    const sig = signRoundtableSeats(FALLBACK_PRESET.seats);
    const reScored = enrichSeatSimilarity(FALLBACK_PRESET.seats, FALLBACK_PRESET.breakdown, {
      followUpNote: "双非本科应届生，担心秋招和大厂转正压力",
      hasUserBackground: true,
    });
    expect(verifyRoundtableSeatsSignature(reScored, sig)).toBe(true);
  });

  it("supports userContext in generateRoundtableTurns and generateDecisionCard without breaking citation or quantitative checks", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;

    const userContext = "双非本科应届生，存款只有 3 万，更担心大厂试用期风险";

    try {
      const turnRes = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
        roundIndex: 0,
        userContext,
      });

      expect(turnRes.mode).toBe("heuristic");
      expect(turnRes.turns.length).toBeGreaterThanOrEqual(3);
      const seatTurns = turnRes.turns.filter((t) => t.speakerType === "seat");
      expect(seatTurns.length).toBeGreaterThanOrEqual(2);
      expect(
        seatTurns.every((t) => t.citedSourceIds.length > 0 && !t.downgradedToSpeculation)
      ).toBe(true);

      // Echoing numeric facts supplied in userContext must not be flagged as fabricated claims
      const seatQuotes = FALLBACK_PRESET.seats[0].experiences.map(
        (e) => `${e.source.title} ${e.quote}`
      );
      const userEvidenceContext = `${FALLBACK_PRESET.breakdown.rawInput} ${FALLBACK_PRESET.breakdown.summary} ${userContext}`;
      expect(
        findUnsupportedQuantitativeClaims(
          "结合你目前存款只有3万、又担心大厂试用期风险的处境，建议先留足缓冲再做决定。",
          seatQuotes,
          userEvidenceContext
        )
      ).toEqual([]);

      const cardRes = await generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: turnRes.turns,
        userContext,
      });

      expect(cardRes.card.dilemmaTitle).toBeTruthy();
      expect(cardRes.card.optionFits.length).toBeGreaterThanOrEqual(2);
      expect(cardRes.card.commonPitfalls.length).toBeGreaterThanOrEqual(2);
      expect(cardRes.card.nextStepActions?.length ?? 0).toBeGreaterThanOrEqual(2);
      expect(cardRes.card.hostNote).toBeTruthy();
      expect(cardRes.card.sources.length).toBeGreaterThanOrEqual(3);
    } finally {
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });

  it("strips hearsay rumor clauses from evidence whitelist while keeping personal constraints", () => {
    const safe = sanitizeContextForEvidenceWhitelist(
      "我目前存款只有 3 万，听说某大厂年薪 200 万且三年裁员 80%，希望先低成本试错"
    );
    expect(safe).toContain("3 万");
    expect(safe).toContain("低成本试错");
    expect(safe).not.toContain("200 万");
    expect(safe).not.toContain("80%");
  });

  it("adapts decision card wording naturally for public_debate topics", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    try {
      const a = await analyzeDilemma("如何评价谷歌 AI 逆袭？", undefined, "public_debate");
      expect(a.breakdown.topicKind).toBe("public_debate");
      const cardRes = await generateDecisionCard({
        breakdown: a.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
      });
      expect(cardRes.card.topicKind).toBe("public_debate");
      expect(cardRes.card.futureLetters?.[0]?.title).toContain("核心判断提醒");
      expect(cardRes.card.futureLetters?.[0]?.letter).not.toContain("做决定的那一晚");
      expect(cardRes.card.hostNote).toContain("热点讨论");
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });
});

describe("streamRoundtableTurns broadcast-delay pipeline", () => {
  it("verifies and repairs seat drafts before emitting any turn_delta so streamed text 100% matches final turn_done", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const seats = FALLBACK_PRESET.seats.slice(0, 2);
    const seat0SourceId = seats[0].experiences[0].sourceId;
    const seat1SourceId = seats[1].experiences[0].sourceId;

    let seat0StartedBeforeHostEnded = false;
    let hostFinished = false;
    let completeCallCount = 0;

    const streamSpy = vi
      .spyOn(LlmClient.prototype, "streamComplete")
      .mockImplementation(async function* () {
        yield "欢迎来到纠结圆桌，";
        await new Promise((resolve) => setTimeout(resolve, 15));
        yield "先请两位过来人结合亲历聊一聊。";
        hostFinished = true;
      });

    const completeSpy = vi
      .spyOn(LlmClient.prototype, "complete")
      .mockImplementation(async (messages, options) => {
        completeCallCount += 1;
        // Call 1: seat 0 draft (runs in parallel with host streaming) — intentionally contains fabricated figure
        if (completeCallCount === 1) {
          seat0StartedBeforeHostEnded = !hostFinished;
          expect(options?.tier).toBe("main");
          return `当年我选这条路直接拿到999万年薪，体验非常不错 [来源:${seat0SourceId}]`;
        }
        // Call 2: seat 0 self-repair — strips fabricated figure and keeps valid citation
        if (completeCallCount === 2) {
          expect(options?.tier).toBe("fast");
          return `从我自己的亲历来看，这条路前期确实辛苦，但积累下来的真实体验和成长让我不后悔 [来源:${seat0SourceId}]`;
        }
        // Call 3: seat 1 draft — must see seat 0's repaired content (never the fabricated 999万 draft)
        if (completeCallCount === 3) {
          const userPrompt = messages.find((m) => m.role === "user")?.content ?? "";
          expect(userPrompt).not.toContain("999万");
          expect(userPrompt).toContain("积累下来的真实体验和成长让我不后悔");
          return `我也结合自己的经历补充另一面，真实代价往往在于精力透支和试错周期，建议想清楚底线 [来源:${seat1SourceId}]`;
        }
        throw new Error(`Unexpected llm.complete call #${completeCallCount}`);
      });

    try {
      const events: RoundtableStreamEvent[] = [];
      for await (const ev of streamRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history: [],
        roundIndex: 0,
      })) {
        events.push(ev);
      }

      // 1. Parallel prefetch: seat 0 started while host was still streaming
      expect(seat0StartedBeforeHostEnded).toBe(true);
      expect(streamSpy).toHaveBeenCalledTimes(1);
      expect(completeSpy).toHaveBeenCalledTimes(3);

      // 2. Event order: [turn_start -> turn_delta+ -> turn_done] x 3, followed by done
      const lastEvent = events.at(-1);
      expect(lastEvent).toEqual({ type: "done", mode: "llm" });

      const turnEvents = events.slice(0, -1);
      let state: "idle" | "started" | "streaming" = "idle";
      let currentTurnId = "";
      let currentStart: Extract<RoundtableStreamEvent, { type: "turn_start" }> | null = null;
      let deltaAcc = "";
      const completedTurns: Array<{
        start: Extract<RoundtableStreamEvent, { type: "turn_start" }>;
        streamedContent: string;
        doneTurn: Extract<RoundtableStreamEvent, { type: "turn_done" }>["turn"];
      }> = [];

      for (const ev of turnEvents) {
        if (ev.type === "turn_start") {
          expect(state).toBe("idle");
          state = "started";
          currentTurnId = ev.turnId;
          currentStart = ev;
          deltaAcc = "";
        } else if (ev.type === "turn_delta") {
          expect(state === "started" || state === "streaming").toBe(true);
          expect(ev.turnId).toBe(currentTurnId);
          // Fabricated number from seat 0's unverified draft must NEVER reach any turn_delta
          expect(ev.delta).not.toContain("999万");
          state = "streaming";
          deltaAcc += ev.delta;
        } else if (ev.type === "turn_done") {
          expect(state).toBe("streaming");
          expect(ev.turn.turnId).toBe(currentTurnId);
          expect(currentStart).not.toBeNull();
          completedTurns.push({
            start: currentStart!,
            streamedContent: deltaAcc,
            doneTurn: ev.turn,
          });
          state = "idle";
          currentTurnId = "";
          currentStart = null;
          deltaAcc = "";
        } else {
          throw new Error(`Unexpected event type before done: ${ev.type}`);
        }
      }

      expect(state).toBe("idle");
      expect(completedTurns).toHaveLength(3);

      // 3. Every emitted turn's concatenated turn_delta is 100% identical to final verified turn_done.turn.content
      for (const item of completedTurns) {
        expect(item.streamedContent).toBe(item.doneTurn.content);
        expect(item.start.speakerType).toBe(item.doneTurn.speakerType);
        expect(item.start.speakerName).toBe(item.doneTurn.speakerName);
      }

      expect(completedTurns[0].doneTurn.speakerType).toBe("host");
      expect(completedTurns[1].doneTurn.speakerType).toBe("seat");
      expect(completedTurns[1].doneTurn.repairedFromDraft).toBe(true);
      expect(completedTurns[1].doneTurn.downgradedToSpeculation).toBe(false);
      expect(completedTurns[1].doneTurn.content).not.toContain("999万");
      expect(completedTurns[2].doneTurn.speakerType).toBe("seat");
      expect(completedTurns[2].doneTurn.downgradedToSpeculation).toBe(false);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) {
        process.env.LLM_API_KEY = prevLlm;
      } else {
        delete process.env.LLM_API_KEY;
      }
    }
  });
});
