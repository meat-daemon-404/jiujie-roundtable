import { describe, expect, it, vi } from "vitest";
import { LlmClient } from "@/lib/llm/client";
import { ZhihuApiError, ZhihuClient } from "@/lib/zhihu/client";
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
import { clusterIntoSeatsHeuristic } from "../pipeline/shared";
import { FALLBACK_PRESET } from "./fixtures";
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

  it("recalculates live seat similarity without breaking immutable seatSignature", async () => {
    const sig = await signRoundtableSeats(FALLBACK_PRESET.seats, FALLBACK_PRESET.breakdown);
    const reScored = enrichSeatSimilarity(FALLBACK_PRESET.seats, FALLBACK_PRESET.breakdown, {
      followUpNote: "双非本科应届生，担心秋招和大厂转正压力",
      hasUserBackground: true,
    });
    expect(await verifyRoundtableSeatsSignature(reScored, sig, FALLBACK_PRESET.breakdown)).toBe(true);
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

      const preparingEvents: Array<Extract<RoundtableStreamEvent, { type: "turn_preparing" }>> = [];

      for (const ev of turnEvents) {
        if (ev.type === "turn_preparing") {
          expect(state).toBe("idle");
          expect(ev.seatId).toBeTruthy();
          expect(ev.speakerName).toBeTruthy();
          preparingEvents.push(ev);
        } else if (ev.type === "turn_start") {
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
      expect(preparingEvents).toEqual([
        { type: "turn_preparing", seatId: seats[0].seatId, speakerName: seats[0].label },
        { type: "turn_preparing", seatId: seats[1].seatId, speakerName: seats[1].label },
      ]);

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

  it("allows cross-seat rebuttal of verified peer figures without downgrade, while downgrading invented numbers without breaking seat persona", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const seat0 = {
      ...FALLBACK_PRESET.seats[0],
      seatId: "seat_bigtech",
      label: "二战逆袭大厂",
      experiences: [
        {
          ...FALLBACK_PRESET.seats[0].experiences[0],
          sourceId: "src_bigtech_50w",
          quote: "我二战没上岸，社招跳槽进了大厂，目前总包50万左右。",
        },
      ],
    };
    const seat1 = {
      ...FALLBACK_PRESET.seats[1],
      seatId: "seat_kaogong",
      label: "考公三年未果",
      experiences: [
        {
          ...FALLBACK_PRESET.seats[1].experiences[0],
          sourceId: "src_kaogong_3y",
          quote: "我表妹2024年毕业考公三年未果，应届身份过期后岗位选择变窄。",
        },
      ],
    };

    try {
      // Case A: seat 1 rebuts seat 0's verified 50万 -> passes without false downgrade
      vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementationOnce(async function* () {
        yield "请两位直接交锋。";
      });
      vi.spyOn(LlmClient.prototype, "complete")
        .mockResolvedValueOnce("我二战后靠社招进了大厂，现在总包50万左右 [来源:src_bigtech_50w]。")
        .mockResolvedValueOnce(
          "你那50万总包听着爽，但我表妹考公三年没上岸，应届身份一过才是真痛 [来源:src_kaogong_3y]。"
        );

      const okTurns: Array<Extract<RoundtableStreamEvent, { type: "turn_done" }>["turn"]> = [];
      for await (const ev of streamRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: [seat0, seat1],
        history: [],
        roundIndex: 0,
      })) {
        if (ev.type === "turn_done") okTurns.push(ev.turn);
      }

      expect(okTurns).toHaveLength(3);
      expect(okTurns[2].speakerType).toBe("seat");
      expect(okTurns[2].speakerName).toBe("考公三年未果");
      expect(okTurns[2].downgradedToSpeculation).toBe(false);
      expect(okTurns[2].citedSourceIds).toEqual(["src_kaogong_3y"]);

      // Case B: seat 1 invents 88万 (in neither seat's sources) and repair still leaves 88万 ->
      // downgraded with empty citedSourceIds while preserving real seat speakerName
      vi.restoreAllMocks();
      vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementationOnce(async function* () {
        yield "继续听考公席回应。";
      });
      vi.spyOn(LlmClient.prototype, "complete")
        .mockResolvedValueOnce(
          "我表妹考公三年没上岸，听说别人直接拿88万年薪 [来源:src_kaogong_3y]。"
        )
        .mockResolvedValueOnce(
          "我表妹考公三年确实难熬，88万这种高薪太少见 [来源:src_kaogong_3y]。"
        );

      const fabTurns: Array<Extract<RoundtableStreamEvent, { type: "turn_done" }>["turn"]> = [];
      for await (const ev of streamRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: [seat0, seat1],
        history: [],
        targetSeatId: seat1.seatId,
        roundIndex: 1,
      })) {
        if (ev.type === "turn_done") fabTurns.push(ev.turn);
      }

      expect(fabTurns).toHaveLength(2);
      expect(fabTurns[1].downgradedToSpeculation).toBe(true);
      expect(fabTurns[1].speakerType).toBe("seat");
      expect(fabTurns[1].speakerName).toBe("考公三年未果");
      expect(fabTurns[1].citedSourceIds).toEqual([]);
      expect(fabTurns[1].content).toContain("88万");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) {
        process.env.LLM_API_KEY = prevLlm;
      } else {
        delete process.env.LLM_API_KEY;
      }
    }
  });

  it("falls back to normal seat selection on invalid targetSeatId and injects targetSeats + condensed history into host prompt", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const baseSeats = FALLBACK_PRESET.seats.slice(0, 4);
    const seats =
      baseSeats.length >= 4
        ? baseSeats
        : [
            ...baseSeats,
            {
              ...baseSeats[0],
              seatId: "seat_extra_4",
              label: "冷静折中观望派",
            },
          ];
    const longSeatContent =
      "当年我二战备考压力极大，每天早上六点起床背书到深夜，最消耗人的其实是反复自我怀疑和同龄人已经工作拿高薪带来的巨大心理落差感与家庭催促压力。";
    const history = [
      {
        turnId: "h_1",
        speakerType: "host" as const,
        speakerName: "刘看山（圆桌主持）",
        content: "欢迎入座纠结圆桌，先听听第一轮两位亲历者的真实故事。",
        citedSourceIds: [],
      },
      {
        turnId: "s_1",
        speakerType: "seat" as const,
        seatId: seats[0].seatId,
        speakerName: seats[0].label,
        content: `${longSeatContent} [来源:${seats[0].experiences[0].sourceId}]`,
        citedSourceIds: [seats[0].experiences[0].sourceId],
      },
      {
        turnId: "s_2",
        speakerType: "seat" as const,
        seatId: seats[1].seatId,
        speakerName: seats[1].label,
        content: `先工作再说其实也能留退路，关键看你能不能承受一线高压节奏 [来源:${seats[1].experiences[0].sourceId}]`,
        citedSourceIds: [seats[1].experiences[0].sourceId],
      },
    ];

    let capturedHostPrompt = "";
    vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementation(async function* (messages) {
      capturedHostPrompt = messages.find((m) => m.role === "user")?.content ?? "";
      yield "刚才两位把心理落差和退路聊得很透，下面请新席位继续接招。";
    });

    const seatMap = new Map(seats.map((s) => [s.label, s.experiences[0].sourceId]));
    vi.spyOn(LlmClient.prototype, "complete").mockImplementation(async (messages) => {
      const sys = messages.find((m) => m.role === "system")?.content ?? "";
      const speakingLabel = sys.match(/代表席位「([^」]+)」/)?.[1];
      const sid = (speakingLabel ? seatMap.get(speakingLabel) : undefined) ?? seats[2].experiences[0].sourceId;
      return `结合我自己真实经历来看，这条路前期需要提前留好缓冲期 [来源:${sid}]`;
    });

    try {
      const result = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history,
        targetSeatId: "seat_does_not_exist",
        roundIndex: 1,
      });

      const seatTurns = result.turns.filter((t) => t.speakerType === "seat");
      expect(seatTurns.length).toBeGreaterThanOrEqual(2);
      // Unspoken seats [2] and [3] should be selected in round 1
      expect(seatTurns.map((t) => t.seatId)).toEqual([seats[2].seatId, seats[3].seatId]);

      // Host prompt must contain upcoming targetSeats labels AND condensed history excerpts (<=65 chars)
      expect(capturedHostPrompt).toContain(`「${seats[2].label}」`);
      expect(capturedHostPrompt).toContain(`「${seats[3].label}」`);
      expect(capturedHostPrompt).toContain(seats[0].label);
      expect(capturedHostPrompt).toContain(seats[1].label);
      expect(capturedHostPrompt).toContain("当年我二战备考压力极大");
      expect(capturedHostPrompt).not.toContain(longSeatContent);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("handles aborted signal, zero-delta host stream fallback, stress-test title extraction, and surrogate-safe seat fallback without self-repair", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const seats = FALLBACK_PRESET.seats.slice(0, 2).map((seat, idx) =>
      idx === 0
        ? {
            ...seat,
            experiences: [
              {
                ...seat.experiences[0],
                quote: `${"实".repeat(119)}🔥后面还有更多内容`,
              },
            ],
          }
        : seat
    );

    // 1. Pre-aborted signal returns immediately with zero events
    const ac = new AbortController();
    ac.abort();
    const abortedEvents: RoundtableStreamEvent[] = [];
    for await (const ev of streamRoundtableTurns({
      breakdown: FALLBACK_PRESET.breakdown,
      seats,
      history: [],
      roundIndex: 0,
      signal: ac.signal,
    })) {
      abortedEvents.push(ev);
    }
    expect(abortedEvents).toHaveLength(0);

    // 2. Stress test + 0-delta host stream + seat 0 throws error (fallback skips self-repair)
    let capturedHostPrompt = "";
    vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementation(async function* (messages) {
      capturedHostPrompt = messages.find((m) => m.role === "user")?.content ?? "";
      // Intentionally yield 0 deltas to trigger host fallback
    });

    const completeSpy = vi
      .spyOn(LlmClient.prototype, "complete")
      .mockImplementationOnce(async () => {
        throw new Error("transient seat 0 error");
      })
      .mockImplementationOnce(async () => {
        return `面对这个变数，我当年靠提前准备副业现金流扛过低谷 [来源:${seats[1].experiences[0].sourceId}]`;
      });

    try {
      const res = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history: [],
        roundIndex: 1,
        userMessage:
          "【压力测试】假设遇到「试用期突然裁员」这个现实变数：请仅依据你知乎原帖中的真实经历，说明你当年的抗压退路与止损边界；若原帖未涉及该变数，请坦诚说明经历边界，绝不编造。",
      });

      expect(capturedHostPrompt).toContain("试用期突然裁员");
      expect(capturedHostPrompt).toContain("严禁机械复读");
      expect(capturedHostPrompt).toContain(`「${seats[0].label}」`);

      const hostTurn = res.turns.find((t) => t.speakerType === "host");
      expect(hostTurn?.content.trim().length).toBeGreaterThan(10);
      expect(hostTurn?.content).toContain("试用期突然裁员");
      expect(hostTurn?.content).not.toContain("绝不编造");

      // Only 2 llm.complete calls total (seat 0 threw -> skipped self-repair; seat 1 succeeded)
      expect(completeSpy).toHaveBeenCalledTimes(2);
      const seat0Turn = res.turns.find((t) => t.seatId === seats[0].seatId);
      expect(seat0Turn?.content).toContain("🔥");
      expect(seat0Turn?.content).not.toContain("\uFFFD");
      expect(seat0Turn?.content).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("evaluates all 4 seats in staggered parallel waves during What-If Reality Shock rounds", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const seats = FALLBACK_PRESET.seats.slice(0, 4);
    expect(seats.length).toBeGreaterThanOrEqual(4);

    vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementation(async function* () {
      yield "我们把这个现实变数直接砸上桌，请四位过来人同时接招！";
    });

    const seatMap = new Map(seats.map((s) => [s.label, s.experiences[0].sourceId]));
    const completeSpy = vi.spyOn(LlmClient.prototype, "complete").mockImplementation(async (messages) => {
      const sys = messages.find((m) => m.role === "system")?.content ?? "";
      const speakingLabel = sys.match(/代表席位「([^」]+)」/)?.[1];
      const sid = (speakingLabel ? seatMap.get(speakingLabel) : undefined) ?? seats[0].experiences[0].sourceId;
      return `结合我原帖里的亲历边界，遇到这个变数我会先保住基本盘再调整节奏 [来源:${sid}]`;
    });

    try {
      const res = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history: [],
        roundIndex: 1,
        mode: "shock",
        shockTitle: "行业突发裁员 30%",
        userMessage: "【压力测试】假设遇到「行业突发裁员 30%」这个现实变数，请结合原帖回应。",
      });
      const seatTurns = res.turns.filter((t) => t.speakerType === "seat");
      expect(seatTurns).toHaveLength(4);
      expect(new Set(seatTurns.map((t) => t.seatId)).size).toBe(4);
      expect(completeSpy).toHaveBeenCalledTimes(4);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("does NOT false-trigger shock mode when normal user chat casually mentions 压力测试", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const seats = FALLBACK_PRESET.seats.slice(0, 4);
    let capturedHostPrompt = "";
    vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementation(async function* (messages) {
      capturedHostPrompt = messages.find((m) => m.role === "user")?.content ?? "";
      yield "收到你的追问，请两位过来人结合亲历来聊。";
    });
    const seatMap = new Map(seats.map((s) => [s.label, s.experiences[0].sourceId]));
    const completeSpy = vi.spyOn(LlmClient.prototype, "complete").mockImplementation(async (messages) => {
      const sys = messages.find((m) => m.role === "system")?.content ?? "";
      const speakingLabel = sys.match(/代表席位「([^」]+)」/)?.[1];
      const sid = (speakingLabel ? seatMap.get(speakingLabel) : undefined) ?? seats[0].experiences[0].sourceId;
      return `结合我自己真实经历来看，转岗要提前看清核心门槛 [来源:${sid}]`;
    });

    try {
      const res = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history: [],
        roundIndex: 1,
        mode: "normal",
        userMessage: "我现在在测开岗天天做压力测试，要不要转后端开发？",
      });
      const seatTurns = res.turns.filter((t) => t.speakerType === "seat");
      expect(seatTurns).toHaveLength(2);
      expect(completeSpy).toHaveBeenCalledTimes(2);
      expect(capturedHostPrompt).not.toContain("极端变数");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("grounds 1v1 clash and shock prompts directly to opposing seat names and concrete shockTitle", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "test-llm-key";

    const seats = FALLBACK_PRESET.seats.slice(0, 4);
    const seatMap = new Map(seats.map((s) => [s.label, s.experiences[0].sourceId]));
    const capturedSeatSystems: string[] = [];

    vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementation(async function* () {
      yield "请两位直接交锋亮出各自底牌。";
    });
    vi.spyOn(LlmClient.prototype, "complete").mockImplementation(async (messages) => {
      const sys = messages.find((m) => m.role === "system")?.content ?? "";
      capturedSeatSystems.push(sys);
      const speakingLabel = sys.match(/代表席位「([^」]+)」/)?.[1];
      const sid = (speakingLabel ? seatMap.get(speakingLabel) : undefined) ?? seats[0].experiences[0].sourceId;
      return `结合原帖亲历细节，我正面回应这一核心分歧 [来源:${sid}]`;
    });

    try {
      const clashRes = await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history: [],
        roundIndex: 1,
        mode: "clash",
      });
      const clashTurns = clashRes.turns.filter((t) => t.speakerType === "seat");
      expect(clashTurns).toHaveLength(2);
      expect(capturedSeatSystems[0]).toContain("1v1 锋芒交锋");
      expect(capturedSeatSystems[0]).toContain(`「${clashTurns[1].speakerName}」`);
      expect(capturedSeatSystems[1]).toContain("1v1 锋芒交锋");
      expect(capturedSeatSystems[1]).toContain(`「${clashTurns[0].speakerName}」`);

      capturedSeatSystems.length = 0;
      await generateRoundtableTurns({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: seats.slice(0, 2),
        history: [],
        roundIndex: 2,
        mode: "shock",
        shockTitle: "行业突发裁员 30%",
        userMessage: "【压力测试】假设遇到「行业突发裁员 30%」这个现实变数。",
      });
      expect(capturedSeatSystems).toHaveLength(2);
      expect(capturedSeatSystems.every((s) => s.includes("行业突发裁员 30%"))).toBe(true);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });
});

describe("conveneRoundtable and generateDecisionCard edge hardening", () => {
  it("preserves real Zhihu records when a supplemental search fails and normalizes http URLs to https", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    delete process.env.LLM_API_KEY;

    const searchSpy = vi
      .spyOn(ZhihuClient.prototype, "zhihuSearch")
      .mockResolvedValueOnce({
        HasMore: false,
        Items: [
          {
            ContentID: "1001",
            ContentType: "Answer",
            Title: "大厂加班还是国企养老 - 知乎",
            Url: "http://www.zhihu.com/question/100/answer/1001",
            AuthorName: "亲历答主甲",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "互联网从业者",
            EditTime: 1730000000,
            VoteUpCount: 320,
            CommentCount: 45,
            AuthorityLevel: "2",
            ContentText:
              "我当年在大厂干了三年后来跳去国企，亲身体验是现金流短期少了些但作息稳了很多，整体不后悔这个决定。",
          },
          {
            ContentID: "1002",
            ContentType: "Answer",
            Title: "国企干了五年真实体验 - 知乎",
            Url: "http://zhuanlan.zhihu.com/p/1002",
            AuthorName: "亲历答主乙",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "国企员工",
            EditTime: 1730000100,
            VoteUpCount: 210,
            CommentCount: 30,
            AuthorityLevel: "2",
            ContentText:
              "我自己毕业直接进国企踩坑了，晋升天花板太明显而且杂活太多，后来觉得挺后悔没先去大厂攒几年项目经验。",
          },
        ],
      })
      .mockRejectedValueOnce(new ZhihuApiError("rate limited", 30001, 429, true));

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const res = await conveneRoundtable({
        ...FALLBACK_PRESET.breakdown,
        sourceQuestionUrl: undefined,
        searchQueries: ["大厂 国企 亲历", "大厂 裁员 体验"],
      });

      expect(searchSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(res.degraded).toBe(false);
      expect(res.mode).toBe("live_heuristic");
      expect(res.sources.length).toBeGreaterThanOrEqual(2);
      expect(res.sources.every((s) => s.url.startsWith("https://"))).toBe(true);
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("drops futureLetters with unsupported numbers on single-option breakdowns and uses public_debate leaning wording", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "test-llm-key";
    delete process.env.ZHIHU_ACCESS_SECRET;

    const singleOptionDebateBreakdown = {
      ...FALLBACK_PRESET.breakdown,
      rawInput: "如何评价某行业变革，听说今年裁员 80% 并且年薪 200 万？",
      summary: "如何评价某行业变革（听说年薪 200 万）",
      options: ["行业长期重构"],
      topicKind: "public_debate" as const,
    };

    vi.spyOn(LlmClient.prototype, "completeJson")
      .mockResolvedValueOnce({
        dilemmaTitle: "某行业变革多方复盘",
      })
      .mockResolvedValueOnce({
        futureLetters: [
          {
            option: "行业长期重构",
            title: "「行业长期重构」一线答主 · 核心判断提醒",
            letter:
              "据一线观察，目前年薪 200 万和裁员 80% 的现象已经非常普遍，大家务必重点关注后续走势。",
            groundedSeatLabel: FALLBACK_PRESET.seats[0].label,
            sourceIds: [FALLBACK_PRESET.seats[0].experiences[0].sourceId],
          },
        ],
      });

    try {
      const cardRes = await generateDecisionCard({
        breakdown: singleOptionDebateBreakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
        leaning: {
          initialValue: 50,
          currentValue: 70,
          leftOption: "看好派",
          rightOption: "质疑派",
        },
      });

      // Hearsay numbers in rawInput/summary are sanitized out of whitelist, and because options.length < 2
      // has no fallbackLetters[0], the ungrounded capsule must be dropped rather than leaked through.
      expect(cardRes.card.futureLetters).toEqual([]);
      expect(cardRes.card.leaningShiftSummary).toContain("观点认同倾向");
      expect(cardRes.card.leaningShiftSummary).not.toContain("内心指针");
      expect(cardRes.card.hostNote).toContain("热点讨论");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("deduplicates repeated LLM decision-card arrays so React keys and posters never collide", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "test-llm-key";
    delete process.env.ZHIHU_ACCESS_SECRET;

    vi.spyOn(LlmClient.prototype, "completeJson")
      .mockResolvedValueOnce({
        dilemmaTitle: "去重测试议题",
        topFactors: ["现金流", "现金流", "成长空间"],
        consensusPoints: ["留足备用金", "留足备用金"],
        optionFits: [
          { option: "考研", bestFor: "能接受延迟就业的人" },
          { option: "考研", bestFor: "重复项应被丢弃" },
          { option: "直接工作", bestFor: "想尽快积累现金流的人" },
        ],
        commonPitfalls: ["忽略沉没成本", "忽略沉没成本", "盲目跟风"],
        unverifiedGaps: ["个人家庭兜底能力", "个人家庭兜底能力"],
        hostNote: "把选择权握在手里。",
      })
      .mockResolvedValueOnce({
        nextStepActions: ["列出半年开销", "列出半年开销", "找前辈聊 15 分钟"],
      });

    try {
      const cardRes = await generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
      });

      expect(cardRes.card.topFactors).toEqual(["现金流", "成长空间"]);
      expect(cardRes.card.consensusPoints).toEqual(["留足备用金"]);
      expect(cardRes.card.optionFits).toEqual([
        { option: "考研", bestFor: "能接受延迟就业的人" },
        { option: "直接工作", bestFor: "想尽快积累现金流的人" },
      ]);
      expect(cardRes.card.commonPitfalls).toEqual(["忽略沉没成本", "盲目跟风"]);
      expect(cardRes.card.unverifiedGaps).toEqual(["个人家庭兜底能力"]);
      expect(cardRes.card.nextStepActions).toEqual(["列出半年开销", "找前辈聊 15 分钟"]);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("clusterIntoSeatsHeuristic avoids '0 赞' copy for direct-question zero-vote records", () => {
    const directRec = structuredClone(FALLBACK_PRESET.seats[0].experiences[0]);
    directRec.source.voteUpCount = 0;
    directRec.source.origin = "direct_question";
    directRec.source.authorName = "原问题答主 #1";

    const seats = clusterIntoSeatsHeuristic([directRec], ["考研", "直接工作"]);
    expect(seats).toHaveLength(1);
    expect(seats[0].personaSummary).toContain("原问题直连回答");
    expect(seats[0].personaSummary).not.toContain("0 赞");
  });

  it("generateDecisionCard keeps LLM futureLetters that cite a numeric source authorName", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "test-llm-key";
    delete process.env.ZHIHU_ACCESS_SECRET;

    const customSeats = structuredClone(FALLBACK_PRESET.seats.slice(0, 2));
    customSeats[0].experiences[0].source.authorName = "985上岸学长";
    const srcId0 = customSeats[0].experiences[0].sourceId;

    const expectedLetter =
      "正如「985上岸学长」在知乎原帖里反复强调的那样，做决定前先把底线和缓冲期算清楚，比盲目焦虑更有用。";

    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      dilemmaTitle: "考研还是工作",
      topFactors: ["长期成长"],
      optionFits: [
        { option: "考研", bestFor: "能接受延迟就业的人" },
        { option: "直接工作", bestFor: "看重现金流的人" },
      ],
      commonPitfalls: ["忽略时间成本"],
      futureLetters: [
        {
          option: "考研",
          title: "走过考研的回望提醒",
          letter: expectedLetter,
          groundedSeatLabel: customSeats[0].label,
          sourceIds: [srcId0],
        },
      ],
      hostNote: "把选择权握在自己手里。",
    });

    try {
      const cardRes = await generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: customSeats,
        history: [],
      });

      expect(cardRes.card.futureLetters?.[0]?.letter).toBe(expectedLetter);
      expect(cardRes.card.futureLetters?.[0]?.sourceAuthor).toBe("985上岸学长");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("filters invalid Zhihu URLs/titles, deduplicates hybrid canonical URLs, and enforces LLM seat clustering bounds", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    process.env.LLM_API_KEY = "mock-llm";

    vi.spyOn(ZhihuClient.prototype, "getQuestionAnswers").mockResolvedValueOnce({
      Items: [
        {
          ContentType: "Answer",
          ContentToken: "ans_dup",
          Url: "https://www.zhihu.com/question/555/answer/777?utm_source=test",
          Summary:
            "我当年毕业直接进大厂干了两年多，虽然日常加班强度不小但项目经历帮我后续跳槽涨薪不少，回头看整体觉得非常值得。",
        },
        {
          ContentType: "Answer",
          ContentToken: "ans_bad_url",
          Url: "https://evil.example/question/555/answer/999",
          Summary:
            "我当年选了另一条路结果踩坑后悔了很久，每天都很煎熬内耗，这是一条恶意外部链接回答，应当被系统直接过滤掉。",
        },
      ],
      Paging: { IsEnd: true },
    });

    vi.spyOn(ZhihuClient.prototype, "zhihuSearch")
      .mockResolvedValueOnce({
        HasMore: false,
        Items: [
          {
            // Same canonical URL as ans_dup — must be deduplicated in hybrid mode
            ContentID: "777",
            ContentType: "Answer",
            Title: "大厂还是考研 - 知乎",
            Url: "http://www.zhihu.com/question/555/answer/777/",
            AuthorName: "重复答主",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "大厂工程师",
            EditTime: 1730000000,
            VoteUpCount: 500,
            CommentCount: 40,
            AuthorityLevel: "2",
            ContentText:
              "我当年毕业直接进大厂，前两年成长确实很快，项目经历帮我后续跳槽涨薪，整体觉得非常值得。",
          },
          {
            // Missing title — must be filtered out
            ContentID: "888",
            ContentType: "Answer",
            Title: "   ",
            Url: "https://www.zhihu.com/question/555/answer/888",
            AuthorName: "无标题答主",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "",
            EditTime: 1730000000,
            VoteUpCount: 100,
            CommentCount: 10,
            AuthorityLevel: "1",
            ContentText:
              "我当年读研踩坑了，导师放养导致延期毕业，每天都很焦虑后悔，但标题缺失应该被过滤掉。",
          },
          {
            // Non-Zhihu URL — must be filtered out
            ContentID: "889",
            ContentType: "Answer",
            Title: "外部恶意链接 - 知乎",
            Url: "https://not-zhihu.example/p/889",
            AuthorName: "外部答主",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "",
            EditTime: 1730000000,
            VoteUpCount: 100,
            CommentCount: 10,
            AuthorityLevel: "1",
            ContentText:
              "我当年辞职创业踩坑了，现金流断裂很后悔，但链接不是合法知乎域名，应当被直接过滤掉。",
          },
          {
            ContentID: "901",
            ContentType: "Answer",
            Title: "考研上岸后的真实体验 - 知乎",
            Url: "https://zhuanlan.zhihu.com/p/901",
            AuthorName: "考研答主乙",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "在读硕士",
            EditTime: 1730000100,
            VoteUpCount: 240,
            CommentCount: 25,
            AuthorityLevel: "2",
            ContentText:
              "我自己二战考研上岸后发现实验室节奏很紧，短期经济压力不小但也拿到了更好的校招简历敲门砖，整体成长和学历背书还是带来了新的机会。",
          },
          {
            ContentID: "902",
            ContentType: "Answer",
            Title: "进国企后的踩坑复盘 - 知乎",
            Url: "https://www.zhihu.com/question/555/answer/902",
            AuthorName: "复盘答主丙",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "职场过来人",
            EditTime: 1730000200,
            VoteUpCount: 180,
            CommentCount: 19,
            AuthorityLevel: "2",
            ContentText:
              "我当年为了求稳放弃大厂去了传统单位，后来后悔晋升太慢且技能退化明显，日常杂活消耗很大，提醒大家提前想清自己的底线和长期退路。",
          },
          {
            ContentID: "903",
            ContentType: "Answer",
            Title: "先工作再读研的折中路径 - 知乎",
            Url: "https://www.zhihu.com/question/555/answer/903",
            AuthorName: "折中答主丁",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "在职硕士",
            EditTime: 1730000300,
            VoteUpCount: 150,
            CommentCount: 12,
            AuthorityLevel: "2",
            ContentText:
              "我自己先工作两年攒下安全垫再读研，亲身感受是经济压力小了很多，带着实际职场问题回学校学习也能更清楚自己真正需要什么。",
          },
        ],
      })
      .mockResolvedValueOnce(undefined as never);

    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      seats: [
        {
          label: "超长席位标签".repeat(10),
          stanceTag: "超长立场标签".repeat(6),
          outcomeTag: "超长结局标签".repeat(6),
          personaSummary: "超长人设简介内容".repeat(15),
          matchReason: "超长契合原因说明".repeat(10),
          sourceIds: ["zh_ans_ans_dup", "zh_901", "zh_902", "zh_903"],
        },
        {
          label: "复盘席二",
          stanceTag: "先工作",
          outcomeTag: "提醒避坑",
          personaSummary: "复盘席简介",
          // Overlaps with Seat 1's assigned sources + includes unassigned zh_903
          sourceIds: ["zh_ans_ans_dup", "zh_903"],
        },
      ],
    });

    try {
      const res = await conveneRoundtable({
        ...FALLBACK_PRESET.breakdown,
        sourceQuestionUrl: "https://www.zhihu.com/question/555",
        searchQueries: ["考研 大厂 亲历", "国企 复盘"],
      });

      expect(res.degraded).toBe(false);
      // Duplicate canonical URL zh_777, blank title zh_888, and non-Zhihu URLs must be excluded
      const sourceIds = res.sources.map((s) => s.sourceId);
      expect(sourceIds).toContain("zh_ans_ans_dup");
      expect(sourceIds).not.toContain("zh_777");
      expect(sourceIds).not.toContain("zh_888");
      expect(sourceIds).not.toContain("zh_889");
      expect(sourceIds).not.toContain("zh_ans_ans_bad_url");

      // LLM clustering caps exps to 3, clamps fields, and assigns unassigned zh_903 to Seat 2
      expect(res.seats).toHaveLength(2);
      expect(res.seats[0].experiences).toHaveLength(3);
      expect(res.seats[0].label.length).toBeLessThanOrEqual(24);
      expect(res.seats[0].stanceTag.length).toBeLessThanOrEqual(16);
      expect(res.seats[0].outcomeTag.length).toBeLessThanOrEqual(16);
      expect(res.seats[0].personaSummary.length).toBeLessThanOrEqual(60);
      expect(res.seats[1].experiences.map((e) => e.sourceId)).toEqual(["zh_903"]);
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("falls back to heuristic clustering when LLM seats fail to retain at least 2 unique primary sources", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    process.env.LLM_API_KEY = "mock-llm";

    vi.spyOn(ZhihuClient.prototype, "zhihuSearch").mockResolvedValue({
      HasMore: false,
      Items: [
        {
          ContentID: "951",
          ContentType: "Answer",
          Title: "直接工作三年真实复盘 - 知乎",
          Url: "https://www.zhihu.com/question/666/answer/951",
          AuthorName: "答主一",
          AuthorAvatar: "",
          AuthorBadge: "",
          AuthorBadgeText: "工程师",
          EditTime: 1730000000,
          VoteUpCount: 300,
          CommentCount: 20,
          AuthorityLevel: "2",
          ContentText:
            "我当年毕业直接工作三年攒下了第一桶金和扎实的实战项目经验，虽然加班节奏紧凑但很庆幸当年没有盲目脱产备考，现金流给了我很大底气。",
        },
        {
          ContentID: "952",
          ContentType: "Answer",
          Title: "二战考研踩坑教训 - 知乎",
          Url: "https://www.zhihu.com/question/666/answer/952",
          AuthorName: "答主二",
          AuthorAvatar: "",
          AuthorBadge: "",
          AuthorBadgeText: "应届生",
          EditTime: 1730000100,
          VoteUpCount: 250,
          CommentCount: 15,
          AuthorityLevel: "2",
          ContentText:
            "我自己当年脱产备考压力极大后来落榜踩坑，非常后悔没有提前留好实习和秋招退路，提醒大家备考前一定要把财务和时间止损线想清楚。",
        },
      ],
    });

    // Both LLM seats reuse the exact same single source zh_951 -> < 2 unique primary sources
    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      seats: [
        {
          label: "重复席位一",
          stanceTag: "工作",
          outcomeTag: "值得",
          personaSummary: "复用同一来源",
          sourceIds: ["zh_951"],
        },
        {
          label: "重复席位二",
          stanceTag: "考研",
          outcomeTag: "后悔",
          personaSummary: "还是复用同一来源",
          sourceIds: ["zh_951"],
        },
      ],
    });

    try {
      const res = await conveneRoundtable({
        ...FALLBACK_PRESET.breakdown,
        sourceQuestionUrl: undefined,
        searchQueries: ["考研 工作 复盘"],
      });
      expect(res.mode).toBe("live_heuristic");
      expect(res.seats.length).toBeGreaterThanOrEqual(2);
      expect(res.seats.map((s) => s.label)).not.toContain("重复席位一");
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("sanitizes malformed LLM userProfile and guards non-array constraints in enrichSeatSimilarity", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "mock-llm";

    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      summary: "考研还是工作选择",
      options: ["考研", "直接工作"],
      keyFactors: ["现金流", "长期成长"],
      userProfile: {
        stage: "  应届生阶段  ".repeat(10),
        background: "背景".repeat(150),
        constraints: "不是数组" as unknown as string[],
      },
      searchQueries: ["考研 工作 亲历"],
      followUpQuestions: ["最担心什么？"],
    });

    try {
      const analyzed = await analyzeDilemma("纠结考研还是直接工作");
      expect(analyzed.mode).toBe("llm");
      expect(analyzed.breakdown.userProfile.stage?.length).toBeLessThanOrEqual(40);
      expect(analyzed.breakdown.userProfile.background?.length).toBeLessThanOrEqual(200);
      expect(analyzed.breakdown.userProfile.constraints).toBeUndefined();

      // Even if a caller passes malformed non-array constraints directly, enrichSeatSimilarity must not throw
      const enriched = enrichSeatSimilarity(FALLBACK_PRESET.seats, {
        ...analyzed.breakdown,
        userProfile: {
          stage: "应届生",
          background: "双非本科",
          constraints: "bad-constraints" as unknown as string[],
        },
      });
      expect(enriched.length).toBe(FALLBACK_PRESET.seats.length);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("counts originSeatId in participatingSeatCount, guards non-string card fields, and replaces entire ungrounded futureLetter", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "mock-llm";
    delete process.env.ZHIHU_ACCESS_SECRET;

    const seats = FALLBACK_PRESET.seats.slice(0, 2);
    const opt0 = FALLBACK_PRESET.breakdown.options[0];
    const opt1 = FALLBACK_PRESET.breakdown.options[1];

    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      dilemmaTitle: 12345 as unknown as string,
      coreDivergence: { nested: true } as unknown as string,
      hostNote: ["not-a-string"] as unknown as string,
      futureLetters: [
        {
          option: opt1,
          // Unsupported quantitative figure injected into title must trigger whole-entry replacement
          title: "年薪999万的回望提醒",
          letter:
            "当年走这条路最想提醒你的是，提前评估自己的真实承压能力，不要盲目跟风做决定。",
          groundedSeatLabel: 42 as unknown as string,
          sourceIds: [
            seats[0].experiences[0].sourceId,
            seats[0].experiences[0].sourceId,
            seats[1].experiences[0].sourceId,
            "nonexistent",
          ],
        },
        {
          option: opt0,
          title: 999 as unknown as string,
          letter:
            "当年走这条路最想提醒你的是，提前把最坏情况的兜底线写清楚，心里才能真正稳住。",
          groundedSeatLabel: null as unknown as string,
          sourceIds: [
            seats[0].experiences[0].sourceId,
            seats[0].experiences[0].sourceId,
            seats[1].experiences[0].sourceId,
          ],
        },
      ],
    });

    try {
      const cardRes = await generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats,
        history: [
          {
            turnId: "t_seat_1",
            speakerType: "seat",
            seatId: seats[0].seatId,
            speakerName: seats[0].label,
            content: "正常席位发言",
            citedSourceIds: [seats[0].experiences[0].sourceId],
          },
          {
            turnId: "t_seat_2_downgraded",
            speakerType: "host",
            originSeatId: seats[1].seatId,
            speakerName: "刘看山（补充提示）",
            content: "降级后的席位二发言",
            citedSourceIds: [],
            downgradedToSpeculation: true,
          },
        ],
      });

      expect(cardRes.card.participatingSeatCount).toBe(2);
      expect(cardRes.card.dilemmaTitle).toBe(FALLBACK_PRESET.breakdown.summary);
      expect(typeof cardRes.card.coreDivergence).toBe("string");
      expect(typeof cardRes.card.hostNote).toBe("string");

      // First entry had "999万" in title -> ENTIRE entry replaced by matching option fallback (opt1)
      expect(cardRes.card.futureLetters?.[0]?.option).toBe(opt1);
      expect(cardRes.card.futureLetters?.[0]?.title).not.toContain("999万");
      expect(cardRes.card.futureLetters?.[0]?.title).toContain(opt1);

      // Second entry kept with non-string title/groundedSeatLabel safely defaulted and sourceIds deduped & capped <= 2
      expect(cardRes.card.futureLetters?.[1]?.option).toBe(opt0);
      expect(cardRes.card.futureLetters?.[1]?.title).toContain(opt0);
      expect(cardRes.card.futureLetters?.[1]?.sourceIds).toEqual([
        seats[0].experiences[0].sourceId,
        seats[1].experiences[0].sourceId,
      ]);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("matches Option 1 futureLetters and optionFits to the actual Option 1 seat instead of Option 0 regret seat", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;

    try {
      // FALLBACK_PRESET has seats[0] = Option 0 positive, seats[1] = Option 0 regret ("二战失利"),
      // seats[2] = Option 1 positive ("直接就业·三年跳槽"), seats[3] = Option 2 ("先工作再考公").
      const cardRes = await generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats,
        history: [],
      });

      expect(cardRes.mode).toBe("heuristic");
      const letters = cardRes.card.futureLetters ?? [];
      expect(letters).toHaveLength(2);
      expect(letters[0].option).toBe(FALLBACK_PRESET.breakdown.options[0]);
      expect(letters[0].groundedSeatLabel).toBe(FALLBACK_PRESET.seats[0].label);
      expect(letters[1].option).toBe(FALLBACK_PRESET.breakdown.options[1]);
      expect(letters[1].groundedSeatLabel).toBe(FALLBACK_PRESET.seats[2].label);
      expect(letters[1].groundedSeatLabel).not.toBe(FALLBACK_PRESET.seats[1].label);

      expect(cardRes.card.optionFits[0].bestFor).toBe(FALLBACK_PRESET.seats[0].personaSummary);
      expect(cardRes.card.optionFits[1].bestFor).toBe(FALLBACK_PRESET.seats[2].personaSummary);
      expect(cardRes.card.optionFits[2].bestFor).toBe(FALLBACK_PRESET.seats[3].personaSummary);
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("retries broadened options query on 0 hits and flags fallbackTopicMismatch on unrelated preset fallback", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    delete process.env.LLM_API_KEY;

    const customBreakdown = {
      rawInput: "纠结第一辆车买纯电车还是混动车，平时通勤 40 公里",
      summary: "纯电车 vs 混动车怎么选",
      options: ["买纯电车", "买混动车"],
      keyFactors: ["续航焦虑", "充电条件"],
      userProfile: { stage: "购车决策" },
      searchQueries: ["通勤40公里 纯电 混动 亲历", "第一辆车 新能源 体验"],
      followUpQuestions: ["家里有固定车位吗？"],
    };

    try {
      // 1. Initial 2 queries return 0 items -> 3rd broadened query ("买纯电车 买混动车") recovers live results
      const searchSpy = vi
        .spyOn(ZhihuClient.prototype, "zhihuSearch")
        .mockResolvedValueOnce({ HasMore: false, Items: [] })
        .mockResolvedValueOnce({ HasMore: false, Items: [] })
        .mockResolvedValueOnce({
          HasMore: false,
          Items: [
            {
              ContentID: "ev1",
              ContentType: "Answer",
              Title: "纯电车开三年真实体验 - 知乎",
              Url: "https://www.zhihu.com/question/777/answer/ev1",
              AuthorName: "电车车主甲",
              AuthorAvatar: "",
              AuthorBadge: "",
              AuthorBadgeText: "",
              EditTime: 1730000000,
              VoteUpCount: 180,
              CommentCount: 12,
              AuthorityLevel: "2",
              ContentText:
                "我自己买了纯电车通勤三年，有家充桩的话电费非常省，冬天高速需要提前规划充电，整体不后悔。",
            },
            {
              ContentID: "ev2",
              ContentType: "Answer",
              Title: "混动车踩坑复盘 - 知乎",
              Url: "https://www.zhihu.com/question/777/answer/ev2",
              AuthorName: "混动车主乙",
              AuthorAvatar: "",
              AuthorBadge: "",
              AuthorBadgeText: "",
              EditTime: 1730000100,
              VoteUpCount: 140,
              CommentCount: 9,
              AuthorityLevel: "2",
              ContentText:
                "我当年买了混动车，长途确实没焦虑但保养成本比纯电高，而且电池小天天充电有点烦，提醒大家先看充电条件。",
            },
          ],
        });

      const recovered = await conveneRoundtable(customBreakdown);
      expect(searchSpy).toHaveBeenCalledTimes(3);
      expect(searchSpy).toHaveBeenLastCalledWith("买纯电车 买混动车", 10);
      expect(recovered.degraded).toBe(false);
      expect(recovered.fallbackTopicMismatch).toBeUndefined();

      // 2. When broadened retry also yields 0 hits -> preset_fallback with fallbackTopicMismatch: true
      searchSpy.mockReset();
      searchSpy.mockResolvedValue({ HasMore: false, Items: [] });
      const mismatched = await conveneRoundtable(customBreakdown);
      expect(mismatched.degraded).toBe(true);
      expect(mismatched.mode).toBe("preset_fallback");
      expect(mismatched.fallbackTopicMismatch).toBe(true);
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("returns clean Chinese guidance instead of raw URL when bare Zhihu URL yields 0 readable answers", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    process.env.LLM_API_KEY = "mock-llm";

    vi.spyOn(ZhihuClient.prototype, "getQuestionAnswers").mockResolvedValueOnce({
      Items: [],
      Paging: { IsEnd: true },
    });
    const llmSpy = vi.spyOn(LlmClient.prototype, "completeJson");

    try {
      const res = await analyzeDilemma("https://www.zhihu.com/question/999999999");
      expect(res.mode).toBe("heuristic");
      expect(llmSpy).not.toHaveBeenCalled();
      expect(res.breakdown.summary).not.toContain("https://");
      expect(res.breakdown.summary).toContain("请补充");
      expect(res.breakdown.searchQueries).toEqual([]);
      expect(res.breakdown.sourceQuestionUrl).toBe("https://www.zhihu.com/question/999999999");
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("forwards testedShocks into parallel fast generateDecisionCard prompts and caps slow optional Zhihu enrichments", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "mock-llm";
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";

    vi.useFakeTimers();
    let capturedUserPrompt = "";
    const capturedTiers: Array<string | undefined> = [];
    vi.spyOn(LlmClient.prototype, "completeJson")
      .mockImplementationOnce(async (messages, opts) => {
        capturedUserPrompt = messages.find((m) => m.role === "user")?.content ?? "";
        capturedTiers.push(opts?.tier);
        return {
          dilemmaTitle: "考研还是工作",
          topFactors: ["现金流"],
          optionFits: [{ option: "考研", bestFor: "能承受备考周期的人" }],
          commonPitfalls: ["忽视备考突发变数"],
          hostNote: "连最坏情况都推演过了，把决定权握在手里。",
        };
      })
      .mockImplementationOnce(async (_messages, opts) => {
        capturedTiers.push(opts?.tier);
        return {
          nextStepActions: ["先写下备考失利后的兜底方案"],
        };
      });
    // Simulate hung optional Zhihu calls (never resolve) -> must resolve cleanly via timeout race!
    vi.spyOn(ZhihuClient.prototype, "recommendQuestions").mockReturnValueOnce(new Promise(() => {}));
    vi.spyOn(ZhihuClient.prototype, "askZhida").mockReturnValueOnce(new Promise(() => {}));

    try {
      const cardPromise = generateDecisionCard({
        breakdown: FALLBACK_PRESET.breakdown,
        seats: FALLBACK_PRESET.seats.slice(0, 2),
        history: [],
        includeZhida: true,
        testedShocks: [
          {
            title: "试用期第 5 个月业务裁撤",
            reactions: [
              { seatLabel: FALLBACK_PRESET.seats[0].label, badge: "原帖有缓冲退路", tone: "shield" },
            ],
          },
        ],
      });

      await vi.advanceTimersByTimeAsync(4_600);
      const res = await cardPromise;

      expect(capturedTiers).toEqual(["fast", "fast"]);
      expect(capturedUserPrompt).toContain("试用期第 5 个月业务裁撤");
      expect(res.card.relatedQuestions).toEqual([
        {
          title: "双非计算机考研上岸 985，读完三年回头看值不值得？",
          url: "https://www.zhihu.com/question/272058469",
        },
      ]);
      expect(res.card.zhidaPerspective).toBeUndefined();
      expect(res.card.testedShocks?.[0]?.title).toBe("试用期第 5 个月业务裁撤");
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("filters training-camp/course-spam ads, demotes low-vote zhuanlan posts, and caps inflated authorityLevel in conveneRoundtable", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    delete process.env.LLM_API_KEY;

    const breakdown = {
      rawInput: "28岁外包测试，想转AI应用开发靠谱吗？",
      summary: "28岁外包测试，犹豫留在原岗还是转AI应用开发",
      userProfile: { stage: "28岁", background: "外包测试", constraints: ["28岁", "外包经历"] },
      options: ["转AI应用开发", "留在测试深耕"],
      keyFactors: ["28岁转行年龄门槛", "AI岗位真实学历要求", "外包经历简历认可度"],
      followUpQuestions: [],
      searchQueries: ["外包测试 转AI应用开发 经历"],
    };

    const spamAndRealItems = [
      {
        ContentID: "spam_bdqn",
        ContentType: "Article",
        Title: "28岁转行AI应用开发，我报了北大青鸟AI专项班三个月拿offer",
        Url: "https://zhuanlan.zhihu.com/p/100001",
        AuthorName: "职业规划顾问小王",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000000,
        VoteUpCount: 45,
        CommentCount: 1,
        AuthorityLevel: "4",
        ContentText:
          "我当年也是零基础，后来点链接加一下他们咨询老师报了北大青鸟AI专项班，保就业零基础速成，大家也可以扫码领取试听课。",
      },
      {
        ContentID: "low_zhuanlan",
        ContentType: "Article",
        Title: "我28岁做AI应用的一点随笔感悟",
        Url: "https://zhuanlan.zhihu.com/p/100002",
        AuthorName: "专栏作者甲",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000001,
        VoteUpCount: 2,
        CommentCount: 0,
        AuthorityLevel: "4",
        ContentText:
          "我自己最近在业余学大模型API开发，写了一些RAG小工具，感觉市场还不错，分享一下阶段性的个人心得体会。",
      },
      {
        ContentID: "real_qa_1",
        ContentType: "Answer",
        Title: "外包测试转AI应用开发真实经历 - 知乎",
        Url: "https://www.zhihu.com/question/555001/answer/1",
        AuthorName: "真实答主A",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000010,
        VoteUpCount: 260,
        CommentCount: 30,
        AuthorityLevel: "4",
        ContentText:
          "我29岁从外包测试在职转AI应用开发，花了半年把Python和Agent工程项目补起来，虽然一开始因为双非学历和外包履历被刷了不少简历，但最后还是拿到满意offer，觉得很值得。",
      },
      {
        ContentID: "real_qa_2",
        ContentType: "Answer",
        Title: "为什么不建议28岁盲目裸辞转AI - 知乎",
        Url: "https://www.zhihu.com/question/555002/answer/2",
        AuthorName: "真实答主B",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000020,
        VoteUpCount: 120,
        CommentCount: 18,
        AuthorityLevel: "4",
        ContentText:
          "我当年28岁裸辞转AI开发，存款撑了四个月差点耗光，面试官明确卡硕士学历和大厂背景，非常后悔没在职先试错，提醒大家留好现金流退路。",
      },
      {
        ContentID: "real_qa_3",
        ContentType: "Answer",
        Title: "留在测试做AI测试自动化怎么样 - 知乎",
        Url: "https://www.zhihu.com/question/555003/answer/3",
        AuthorName: "真实答主C",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000030,
        VoteUpCount: 35,
        CommentCount: 6,
        AuthorityLevel: "4",
        ContentText:
          "我选择留在测试深耕，把公司的大模型评测和自动化测试搭起来，工作三年后薪资涨了30%，没有跨行风险也不用从零拼学历。",
      },
      {
        ContentID: "real_qa_4",
        ContentType: "Answer",
        Title: "外包转正还是直接跳AI创业公司 - 知乎",
        Url: "https://www.zhihu.com/question/555004/answer/4",
        AuthorName: "真实答主D",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000040,
        VoteUpCount: 2,
        CommentCount: 1,
        AuthorityLevel: "4",
        ContentText:
          "我自己外包干了两年，先转成正式测试开发再在业务里接AI项目，虽然过程折腾但至少不断粮，目前还在观察中。",
      },
    ];

    vi.spyOn(ZhihuClient.prototype, "zhihuSearch").mockResolvedValue({
      HasMore: false,
      Items: spamAndRealItems,
    });

    try {
      const res = await conveneRoundtable(breakdown);
      expect(res.degraded).toBe(false);
      const sourceIds = res.sources.map((s) => s.sourceId);

      // 1. Course/training-camp soft ads (北大青鸟 / AI专项班 / 点链接) must be dropped completely
      expect(sourceIds).not.toContain("zh_spam_bdqn");
      // 2. Low-vote (<10) zhuanlan post must be excluded when 4 genuine Q&A answers exist
      expect(sourceIds).not.toContain("zh_low_zhuanlan");

      // 3. Authority levels must be capped strictly by voteUpCount
      const s260 = res.sources.find((s) => s.sourceId === "zh_real_qa_1");
      const s120 = res.sources.find((s) => s.sourceId === "zh_real_qa_2");
      const s35 = res.sources.find((s) => s.sourceId === "zh_real_qa_3");
      const s2 = res.sources.find((s) => s.sourceId === "zh_real_qa_4");
      if (s260) expect(s260.authorityLevel).toBe("超高权威");
      if (s120) expect(s120.authorityLevel).toBe("高权威");
      if (s35) expect(s35.authorityLevel).toBe("中权威");
      if (s2) expect(s2.authorityLevel).toBe("社区参考");
      // No <50 vote source may ever show 超高权威 or 高权威
      for (const s of res.sources) {
        if (s.voteUpCount < 50) {
          expect(s.authorityLevel).not.toBe("超高权威");
          expect(s.authorityLevel).not.toBe("高权威");
        }
        if (s.voteUpCount < 200) {
          expect(s.authorityLevel).not.toBe("超高权威");
        }
      }
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("auto-upgrades low-vote search hits via parent question answers and warns honestly when votes stay low", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    delete process.env.LLM_API_KEY;

    const lowVoteItems = [
      {
        ContentID: "low_1",
        ContentType: "Answer",
        Title: "AI 时代初级程序员岗位收紧怎么办 - 知乎",
        Url: "https://www.zhihu.com/question/668899/answer/101",
        AuthorName: "答主甲",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000010,
        VoteUpCount: 5,
        CommentCount: 1,
        AuthorityLevel: "1",
        ContentText:
          "我过去一年基本靠 AI 写代码，确实省劲很多，但感觉初级岗位越来越难进，很多团队都不招纯写增删改查的新人了。",
      },
      {
        ContentID: "low_2",
        ContentType: "Answer",
        Title: "AI 时代初级程序员岗位收紧怎么办 - 知乎",
        Url: "https://www.zhihu.com/question/668899/answer/102",
        AuthorName: "答主乙",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 1735000020,
        VoteUpCount: 2,
        CommentCount: 0,
        AuthorityLevel: "1",
        ContentText:
          "我认为行业不会五年内消失，但靠基础业务代码慢慢熬成资深工程师的路径已经收窄，建议尽早深入系统架构与业务闭环。",
      },
    ];

    vi.spyOn(ZhihuClient.prototype, "zhihuSearch").mockResolvedValue({
      HasMore: false,
      Items: lowVoteItems,
    });
    const qaSpy = vi.spyOn(ZhihuClient.prototype, "getQuestionAnswers").mockResolvedValue({
      Items: [],
      Paging: { IsEnd: true },
    });

    try {
      const res = await conveneRoundtable({
        rawInput: "AI 时代初级程序员岗位收紧，年轻人该如何规划技术路线？",
        summary: "AI 时代初级程序员岗位收紧如何规划",
        topicKind: "public_debate",
        userProfile: {},
        options: ["转向 AI 应用与工具链", "夯实底层与业务深度"],
        keyFactors: ["初级岗位变化", "技术护城河"],
        followUpQuestions: [],
        searchQueries: ["AI 初级程序员 岗位收紧"],
      });

      // Must attempt parent question upgrade when <2 high-vote hits exist (unified limit=20)
      expect(qaSpy).toHaveBeenCalledWith("https://www.zhihu.com/question/668899", 0, 20);
      // When parent upgrade returns empty and seated totalVotes < 30, surface honest low-authority notice
      expect(res.evidenceAudit.totalVotes).toBeLessThan(30);
      expect(res.evidenceAudit.sampleSkewWarning).toContain("参考提示");
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("conserves question_discovery quota when search-first authority boost finds high-vote hits, and supplements card relatedQuestions from seated sources", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    delete process.env.LLM_API_KEY;

    const searchSpy = vi
      .spyOn(ZhihuClient.prototype, "zhihuSearch")
      .mockResolvedValueOnce({
        HasMore: false,
        Items: [
          {
            ContentID: "low_only_1",
            ContentType: "Answer",
            Title: "买房还是租房更划算 - 知乎",
            Url: "https://www.zhihu.com/question/778899/answer/1",
            AuthorName: "答主A",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "",
            EditTime: 1735000010,
            VoteUpCount: 3,
            CommentCount: 0,
            AuthorityLevel: "1",
            ContentText:
              "我自己在一线城市连续租房三年了，每个月留下的现金流确实更松快，通勤也能随时换到公司附近，不过偶尔还是会担心房东涨租或者临时收房。",
          },
        ],
      })
      .mockResolvedValueOnce({
        HasMore: false,
        Items: [
          {
            ContentID: "high_boost_1",
            ContentType: "Answer",
            Title: "现在买房还是继续租房更划算 - 知乎",
            Url: "https://www.zhihu.com/question/889900/answer/2",
            AuthorName: "资深过来人",
            AuthorAvatar: "",
            AuthorBadge: "",
            AuthorBadgeText: "房产行业从业者",
            EditTime: 1735000020,
            VoteUpCount: 420,
            CommentCount: 65,
            AuthorityLevel: "3",
            ContentText:
              "我当年掏空积蓄买了首套，后来发现月供压力远比想象大，如果现金流紧张建议先租房稳住底盘。",
          },
        ],
      });
    const qaSpy = vi.spyOn(ZhihuClient.prototype, "getQuestionAnswers");
    vi.spyOn(ZhihuClient.prototype, "recommendQuestions").mockRejectedValue(new Error("timeout"));

    try {
      const breakdown = {
        rawInput: "现在买房还是租房划算？",
        summary: "现在买房还是租房划算",
        topicKind: "personal_choice" as const,
        userProfile: {},
        options: ["现在买房", "继续租房"],
        keyFactors: ["现金流", "居住稳定"],
        followUpQuestions: [],
        searchQueries: ["买房 租房 划算"],
      };
      const res = await conveneRoundtable(breakdown);
      // Search-first authority boost ran and succeeded -> getQuestionAnswers must NOT burn question_discovery quota
      expect(searchSpy).toHaveBeenCalledTimes(2);
      expect(qaSpy).not.toHaveBeenCalled();
      expect(res.sources.some((s) => s.voteUpCount === 420)).toBe(true);

      // Decision card must still surface real parent Zhihu questions from seated sources even when recommendQuestions fails
      const cardRes = await generateDecisionCard({
        breakdown,
        seats: res.seats,
        history: [],
      });
      expect(cardRes.card.relatedQuestions?.length).toBeGreaterThanOrEqual(1);
      expect(
        cardRes.card.relatedQuestions?.some(
          (q) => q.url === "https://www.zhihu.com/question/889900" && q.title === "现在买房还是继续租房更划算"
        )
      ).toBe(true);
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("auto-corrects bare Zhihu personal-choice URL summaries misclassified as public_debate", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    process.env.LLM_API_KEY = "mock-llm";

    vi.spyOn(ZhihuClient.prototype, "getQuestionAnswers").mockResolvedValueOnce({
      Items: [
        {
          ContentType: "Answer",
          ContentToken: "1001",
          Url: "https://www.zhihu.com/question/272058469/answer/1001",
          Summary:
            "我当年计算机考研二战落榜后犹豫了很久要不要继续三战，最后选择了直接去春招找后端工作，回头看那是最正确的止损决定。",
        },
      ],
      Paging: { IsEnd: true },
    });
    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      topicKind: "public_debate",
      summary: "考研二战失利后，计算机学生该直接就业还是继续三战？",
      options: ["直接求职就业", "继续三战考研"],
      keyFactors: ["时间成本", "应届身份"],
      searchQueries: ["计算机考研二战失利 找工作", "三战考研 后悔"],
      followUpQuestions: ["你目前更担心哪一点？"],
    });

    try {
      const res = await analyzeDilemma("https://www.zhihu.com/question/272058469");
      expect(res.mode).toBe("llm");
      expect(res.breakdown.topicKind).toBe("personal_choice");
      expect(res.breakdown.summary).toContain("该直接就业还是继续三战");
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("supplements opposing Zhihu search views when direct question answers are one-sided (anti-echo-chamber)", async () => {
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const prevLlm = process.env.LLM_API_KEY;
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";
    delete process.env.LLM_API_KEY;

    // 8 direct answers all arguing for "直接就业" (0 mentioning "继续三战")
    const oneSidedDirect = Array.from({ length: 8 }, (_, idx) => ({
      ContentType: "Answer",
      ContentToken: `direct_${idx + 1}`,
      Url: `https://www.zhihu.com/question/272058469/answer/${idx + 1}`,
      Summary: `我二战失利后果断选择直接就业进入互联网公司做后端开发第 ${idx + 1} 年，工作攒下的实战项目经验和现金流比脱产备考划算得多，早日上班整个人心态也稳很多。`,
    }));
    vi.spyOn(ZhihuClient.prototype, "getQuestionAnswers").mockResolvedValueOnce({
      Items: oneSidedDirect,
      Paging: { IsEnd: true },
    });
    const searchSpy = vi.spyOn(ZhihuClient.prototype, "zhihuSearch").mockResolvedValueOnce({
      HasMore: false,
      Items: [
        {
          ContentID: "opposing_1",
          ContentType: "Answer",
          Title: "二战失利后继续三战上岸是什么体验 - 知乎",
          Url: "https://www.zhihu.com/question/999111/answer/77",
          AuthorName: "三战上岸过来人",
          AuthorAvatar: "",
          AuthorBadge: "",
          AuthorBadgeText: "",
          EditTime: 1735000050,
          VoteUpCount: 185,
          CommentCount: 22,
          AuthorityLevel: "3",
          ContentText:
            "我当年咬牙继续三战，换了目标院校和专业课复习节奏，最后成功上岸985研究生，毕业后拿到了比本科高一截的研发岗位。",
        },
      ],
    });

    try {
      const res = await conveneRoundtable({
        rawInput: "https://www.zhihu.com/question/272058469",
        summary: "考研二战失利后，该直接就业还是继续三战？",
        topicKind: "personal_choice",
        sourceQuestionUrl: "https://www.zhihu.com/question/272058469",
        userProfile: {},
        options: ["直接就业", "继续三战"],
        keyFactors: ["时间成本", "学历门槛"],
        followUpQuestions: [],
        searchQueries: ["考研二战失利 直接就业", "继续三战 经历"],
      });
      // Must trigger 1 opposing search even though directRecords.length === 8
      expect(searchSpy).toHaveBeenCalledTimes(1);
      expect(searchSpy.mock.calls[0]?.[0]).toContain("继续三战");
      expect(res.sources.some((s) => s.sourceId === "zh_opposing_1")).toBe(true);
    } finally {
      vi.restoreAllMocks();
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("parses binary 该不该 dilemmas cleanly without treating background clauses as options, and emits distinct fallback futureLetters", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    try {
      const analyzed = await analyzeDilemma(
        "29岁杭州互联网前端年包36万每天加班到10点，拿到苏州国企研发中心22万朝九晚五offer，准备明年结婚要孩子，该不该降薪去苏州国企？"
      );
      expect(analyzed.breakdown.options).toEqual(["留在原岗位观望", "降薪去苏州国企"]);
      expect(analyzed.breakdown.options.join(" ")).not.toContain("准备明年结婚要孩子");

      const convened = await conveneRoundtable(analyzed.breakdown, undefined, {
        preferPresetId: "ky-vs-work",
      });
      const cardRes = await generateDecisionCard({
        breakdown: analyzed.breakdown,
        seats: convened.seats,
        history: [],
      });
      expect(cardRes.card.futureLetters?.length).toBe(2);
      const [first, second] = cardRes.card.futureLetters ?? [];
      expect(first?.letter).toBeTruthy();
      expect(second?.letter).toBeTruthy();
      expect(first?.letter).not.toBe(second?.letter);
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });
});
