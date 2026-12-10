import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetEdgeStoreForTest } from "@/lib/cache/edge-store";
import { LlmClient } from "@/lib/llm/client";
import { FALLBACK_PRESET } from "@/lib/roundtable/__tests__/fixtures";
import { signRoundtableSeats } from "@/lib/roundtable/seat-token";

import { POST as analyzePost } from "../analyze/route";
import { POST as cardPost } from "../card/route";
import { POST as convenePost } from "../convene/route";
import { POST as extractPost } from "../extract/route";
import { POST as openPost } from "../open/route";
import { POST as turnPost } from "../turn/route";

describe("Roundtable API Route Handler HTTP boundaries", () => {
  beforeEach(() => {
    resetEdgeStoreForTest();
  });

  it("rejects cross-origin POST requests with HTTP 403 across all 6 roundtable routes", async () => {
    const handlers = [
      { path: "/api/roundtable/analyze", fn: analyzePost },
      { path: "/api/roundtable/convene", fn: convenePost },
      { path: "/api/roundtable/turn", fn: turnPost },
      { path: "/api/roundtable/card", fn: cardPost },
      { path: "/api/roundtable/extract", fn: extractPost },
      { path: "/api/roundtable/open", fn: openPost },
    ];

    for (const h of handlers) {
      const req = new Request(`http://localhost:3000${h.path}`, {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ rawInput: "考研还是工作" }),
      });
      const resp = await h.fn(req);
      expect(resp.status, `${h.path} must reject cross-origin`).toBe(403);
    }
  });

  it("rejects oversized request bodies on /analyze with HTTP 413", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rawInput: "x".repeat(20_000) }),
    });
    const resp = await analyzePost(req);
    expect(resp.status).toBe(413);
  });

  it("blocks cross-field crisis bypass on /turn when benign rawInput is paired with crisis userMessage", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: {
          ...FALLBACK_PRESET.breakdown,
          rawInput: "考研二战失败，想重开一个赛道转行前端",
          summary: "二战失败后转行前端选择",
        },
        presetId: FALLBACK_PRESET.id,
        history: [],
        userMessage: "压力太大了，真的想重开吧",
        stream: false,
      }),
    });
    const resp = await turnPost(req);
    expect(resp.status).toBe(200);
    const data = (await resp.json()) as { safe?: boolean; safety?: { category?: string } };
    expect(data.safe).toBe(false);
    expect(data.safety?.category).toBe("mental_health_crisis");
  });

  it("blocks crisis content injected via leaning option labels on /card", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/card", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: FALLBACK_PRESET.breakdown,
        presetId: FALLBACK_PRESET.id,
        history: [],
        leaning: {
          initialValue: 50,
          currentValue: 80,
          leftOption: "实在活不下去了想结束生命",
          rightOption: "继续工作",
        },
      }),
    });
    const resp = await cardPost(req);
    expect(resp.status).toBe(400);
    const data = (await resp.json()) as { safe?: boolean; safety?: { category?: string } };
    expect(data.safe).toBe(false);
    expect(data.safety?.category).toBe("mental_health_crisis");
  });

  it("returns 403 SESSION_EXPIRED on /turn and /card when sessionId is evicted without fallback seats", async () => {
    for (const [path, handler] of [
      ["/api/roundtable/turn", turnPost],
      ["/api/roundtable/card", cardPost],
    ] as const) {
      const req = new Request(`http://localhost:3000${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          breakdown: FALLBACK_PRESET.breakdown,
          sessionId: "rt_s_expired_session_id",
          history: [],
          stream: false,
        }),
      });
      const resp = await handler(req);
      expect(resp.status).toBe(403);
      const data = (await resp.json()) as { code?: string };
      expect(data.code).toBe("SESSION_EXPIRED");
    }
  });

  it("falls through seamlessly to stateless HMAC verification on /turn and /card when sessionId misses across Workers isolates, while rejecting tampered/unsigned seats with 403", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;

    const signedSeats = FALLBACK_PRESET.seats.slice(0, 2);
    const validSignature = await signRoundtableSeats(signedSeats, FALLBACK_PRESET.breakdown);
    const tamperedSeats = signedSeats.map((s, idx) =>
      idx === 0 ? { ...s, label: "伪造席位名" } : s
    );

    try {
      for (const [path, handler] of [
        ["/api/roundtable/turn", turnPost],
        ["/api/roundtable/card", cardPost],
      ] as const) {
        // 1. Unknown/cross-isolate sessionId + valid HMAC-signed seats -> HTTP 200
        const okReq = new Request(`http://localhost:3000${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            breakdown: FALLBACK_PRESET.breakdown,
            sessionId: "rt_s_cross_isolate_miss",
            seats: signedSeats,
            seatSignature: validSignature,
            history: [],
            stream: false,
          }),
        });
        const okResp = await handler(okReq);
        expect(okResp.status, `${path} should pass cross-isolate HMAC fallback`).toBe(200);

        // 2. Unknown/cross-isolate sessionId + tampered seats -> HTTP 403
        const tamperedReq = new Request(`http://localhost:3000${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            breakdown: FALLBACK_PRESET.breakdown,
            sessionId: "rt_s_cross_isolate_miss",
            seats: tamperedSeats,
            seatSignature: validSignature,
            history: [],
            stream: false,
          }),
        });
        const tamperedResp = await handler(tamperedReq);
        expect(tamperedResp.status, `${path} must reject tampered seats`).toBe(403);

        // 3. Unknown/cross-isolate sessionId + unsigned seats -> HTTP 403
        const unsignedReq = new Request(`http://localhost:3000${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            breakdown: FALLBACK_PRESET.breakdown,
            sessionId: "rt_s_cross_isolate_miss",
            seats: signedSeats,
            history: [],
            stream: false,
          }),
        });
        const unsignedResp = await handler(unsignedReq);
        expect(unsignedResp.status, `${path} must reject unsigned seats`).toBe(403);
      }
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("blocks unsafe content injected via history on /turn and /card", async () => {
    const unsafeHistory = [
      {
        turnId: "u_1",
        speakerType: "user",
        speakerName: "提问者",
        content: "我实在撑不住了，真的想结束生命",
        citedSourceIds: [],
      },
    ];

    const turnReq = new Request("http://localhost:3000/api/roundtable/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: FALLBACK_PRESET.breakdown,
        presetId: FALLBACK_PRESET.id,
        history: unsafeHistory,
        stream: false,
      }),
    });
    const turnResp = await turnPost(turnReq);
    expect(turnResp.status).toBe(200);
    const turnData = (await turnResp.json()) as { safe?: boolean; safety?: { category?: string } };
    expect(turnData.safe).toBe(false);
    expect(turnData.safety?.category).toBe("mental_health_crisis");

    const cardReq = new Request("http://localhost:3000/api/roundtable/card", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: FALLBACK_PRESET.breakdown,
        presetId: FALLBACK_PRESET.id,
        history: unsafeHistory,
      }),
    });
    const cardResp = await cardPost(cardReq);
    expect(cardResp.status).toBe(400);
    const cardData = (await cardResp.json()) as { safe?: boolean; safety?: { category?: string } };
    expect(cardData.safe).toBe(false);
    expect(cardData.safety?.category).toBe("mental_health_crisis");
  });

  it("blocks unsafe content injected via searchQueries or options on /convene", async () => {
    const unsafeQueriesReq = new Request("http://localhost:3000/api/roundtable/convene", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: {
          ...FALLBACK_PRESET.breakdown,
          searchQueries: ["抑郁症能不能自己停药"],
        },
      }),
    });
    const queriesResp = await convenePost(unsafeQueriesReq);
    expect(queriesResp.status).toBe(400);
    const queriesData = (await queriesResp.json()) as { safety?: { category?: string } };
    expect(queriesData.safety?.category).toBe("medical");

    const unsafeOptionsReq = new Request("http://localhost:3000/api/roundtable/convene", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: {
          ...FALLBACK_PRESET.breakdown,
          options: ["继续坚持工作", "彻底解脱轻生"],
        },
      }),
    });
    const optionsResp = await convenePost(unsafeOptionsReq);
    expect(optionsResp.status).toBe(400);
    const optionsData = (await optionsResp.json()) as { safety?: { category?: string } };
    expect(optionsData.safety?.category).toBe("mental_health_crisis");
  });

  it("re-runs safety checks after analyzeDilemma when a Zhihu question URL resolves to unsafe summary/options", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "mock-llm";
    delete process.env.ZHIHU_ACCESS_SECRET;

    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      summary: "确诊抑郁症后能不能自己停药",
      options: ["继续按医嘱服药", "自己停药观察"],
      keyFactors: ["副作用", "复发风险"],
      userProfile: { stage: "纠结中" },
      searchQueries: ["停药 体验"],
      followUpQuestions: ["你最担心什么？"],
    });

    try {
      const req = new Request("http://localhost:3000/api/roundtable/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rawInput: "https://www.zhihu.com/question/123456789",
        }),
      });
      const resp = await analyzePost(req);
      expect(resp.status).toBe(200);
      const data = (await resp.json()) as { safe?: boolean; safety?: { category?: string } };
      expect(data.safe).toBe(false);
      expect(data.safety?.category).toBe("medical");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("runs post-LLM safety checks unconditionally on non-URL /analyze inputs", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "mock-llm";
    delete process.env.ZHIHU_ACCESS_SECRET;

    vi.spyOn(LlmClient.prototype, "completeJson").mockResolvedValueOnce({
      summary: "确诊抑郁症后能不能自行停药",
      options: ["继续服药", "自己停药"],
      keyFactors: ["副作用", "复发风险"],
      userProfile: { stage: "纠结中" },
      searchQueries: ["自行停药 体验"],
      followUpQuestions: ["你最担心什么？"],
    });

    try {
      const req = new Request("http://localhost:3000/api/roundtable/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rawInput: "最近状态不太好，在纠结要不要先停一阵子调整节奏",
        }),
      });
      const resp = await analyzePost(req);
      expect(resp.status).toBe(200);
      const data = (await resp.json()) as { safe?: boolean; safety?: { category?: string } };
      expect(data.safe).toBe(false);
      expect(data.safety?.category).toBe("medical");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("coerces float roundIndex to integer on /turn so odd/even seat rotation stays intact", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;

    try {
      // Mark all 4 seats as already spoken so roundIndex % 2 decides seats[0..1] vs seats[2..3]
      const allSpokenHistory = FALLBACK_PRESET.seats.map((s, idx) => ({
        turnId: `h_${idx}`,
        speakerType: "seat" as const,
        seatId: s.seatId,
        speakerName: s.label,
        content: `先分享我的经历 [来源:${s.experiences[0].sourceId}]`,
        citedSourceIds: [s.experiences[0].sourceId],
      }));

      // 1.7 floors to 1 -> odd -> selects seats[0..1] (without Math.floor, 1.7 % 2 === 1.7 !== 1 -> seats[2..3])
      const req = new Request("http://localhost:3000/api/roundtable/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          breakdown: FALLBACK_PRESET.breakdown,
          presetId: FALLBACK_PRESET.id,
          history: allSpokenHistory,
          roundIndex: 1.7,
          stream: false,
        }),
      });
      const resp = await turnPost(req);
      expect(resp.status).toBe(200);
      const data = (await resp.json()) as {
        turns: Array<{ speakerType: string; seatId?: string }>;
      };
      const seatIds = data.turns.filter((t) => t.speakerType === "seat").map((t) => t.seatId);
      expect(seatIds).toEqual([FALLBACK_PRESET.seats[0].seatId, FALLBACK_PRESET.seats[1].seatId]);
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("emits properly framed SSE safety_block and done events when /turn streams a blocked prompt", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/turn", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
      },
      body: JSON.stringify({
        breakdown: FALLBACK_PRESET.breakdown,
        presetId: FALLBACK_PRESET.id,
        history: [],
        userMessage: "实在撑不住了，真的想结束生命",
        stream: true,
      }),
    });
    const resp = await turnPost(req);
    expect(resp.status).toBe(200);
    expect(resp.headers.get("content-type")).toContain("text/event-stream");

    const text = await resp.text();
    const frames = text
      .split(/\r?\n\r?\n/)
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .map((chunk) => {
        expect(chunk.startsWith("data: ")).toBe(true);
        return JSON.parse(chunk.slice(6)) as {
          type: string;
          safety?: { safe: boolean; category?: string };
          mode?: string;
        };
      });

    expect(frames).toHaveLength(2);
    expect(frames[0].type).toBe("safety_block");
    expect(frames[0].safety?.safe).toBe(false);
    expect(frames[0].safety?.category).toBe("mental_health_crisis");
    expect(frames[1]).toEqual({ type: "done", mode: "heuristic" });
  });

  it("sanitizes testedShocks on /card and blocks unsafe shock titles via safety gate", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    delete process.env.LLM_API_KEY;
    delete process.env.ZHIHU_ACCESS_SECRET;

    try {
      const safeReq = new Request("http://localhost:3000/api/roundtable/card", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          breakdown: FALLBACK_PRESET.breakdown,
          presetId: FALLBACK_PRESET.id,
          history: [],
          testedShocks: [
            {
              title: "入职半年遭遇部门裁撤",
              reactions: [
                { seatLabel: "大厂冲刺派", badge: "原帖有缓冲退路", tone: "shield" },
                { seatLabel: "无效tone测试", badge: "边界提示", tone: "bad-tone" },
              ],
            },
          ],
        }),
      });
      const safeResp = await cardPost(safeReq);
      expect(safeResp.status).toBe(200);
      const safeData = (await safeResp.json()) as {
        card: { testedShocks?: Array<{ title: string; reactions: Array<{ tone: string }> }>; hostNote: string };
      };
      expect(safeData.card.testedShocks).toHaveLength(1);
      expect(safeData.card.testedShocks?.[0]?.title).toBe("入职半年遭遇部门裁撤");
      expect(safeData.card.testedShocks?.[0]?.reactions[1]?.tone).toBe("neutral");
      expect(safeData.card.hostNote).toContain("入职半年遭遇部门裁撤");

      const unsafeReq = new Request("http://localhost:3000/api/roundtable/card", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          breakdown: FALLBACK_PRESET.breakdown,
          presetId: FALLBACK_PRESET.id,
          history: [],
          testedShocks: [{ title: "压力太大实在不想活了想轻生", reactions: [] }],
        }),
      });
      const unsafeResp = await cardPost(unsafeReq);
      expect(unsafeResp.status).toBe(400);
      const unsafeData = (await unsafeResp.json()) as { safe?: boolean; safety?: { category?: string } };
      expect(unsafeData.safe).toBe(false);
      expect(unsafeData.safety?.category).toBe("mental_health_crisis");
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("validates image payloads, redacts PII, and enforces safety gates on /api/roundtable/extract", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "mock-llm";

    const badImgReq = new Request("http://localhost:3000/api/roundtable/extract", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ imageDataUrl: "https://evil.example/a.png" }),
    });
    const badImgResp = await extractPost(badImgReq);
    expect(badImgResp.status).toBe(400);

    const completeSpy = vi
      .spyOn(LlmClient.prototype, "completeMultimodal")
      .mockResolvedValueOnce(
        "我拿到两份Offer，大厂总包42万但加班多，国企24万稳定，联系邮箱 hr@test.com 手机 13800138000，纠结选哪边。"
      );

    try {
      const okImgReq = new Request("http://localhost:3000/api/roundtable/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          imageDataUrl:
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8m0AAAAASUVORK5CYII=",
        }),
      });
      const okImgResp = await extractPost(okImgReq);
      expect(okImgResp.status).toBe(200);
      const okData = (await okImgResp.json()) as { safe?: boolean; text?: string };
      expect(okData.safe).toBe(true);
      expect(okData.text).toContain("大厂总包42万");
      expect(okData.text).not.toContain("13800138000");
      expect(okData.text).not.toContain("hr@test.com");
      expect(completeSpy).toHaveBeenCalledTimes(1);

      const unsafeTextReq = new Request("http://localhost:3000/api/roundtable/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fileText: "最近实在撑不住了不想活了想轻生",
          fileName: "diary.txt",
        }),
      });
      const unsafeResp = await extractPost(unsafeTextReq);
      expect(unsafeResp.status).toBe(200);
      const unsafeData = (await unsafeResp.json()) as { safe?: boolean; safety?: { category?: string } };
      expect(unsafeData.safe).toBe(false);
      expect(unsafeData.safety?.category).toBe("mental_health_crisis");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("coalesces 5x concurrent identical /analyze bursts into 1 LLM call and serves cached repeat hits", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "mock-llm";
    delete process.env.ZHIHU_ACCESS_SECRET;

    const llmSpy = vi.spyOn(LlmClient.prototype, "completeJson").mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return {
        summary: "去新加坡工作还是留上海升职",
        options: ["去新加坡工作", "留上海升职"],
        keyFactors: ["薪酬税后", "家庭支持"],
        userProfile: { stage: "工作五年" },
        searchQueries: ["新加坡工作 留上海 过来人", "海外工作 回国 体验"],
        followUpQuestions: ["你最看重未来三年的哪一点？"],
      };
    });

    try {
      const makeReq = () =>
        new Request("http://localhost:3000/api/roundtable/analyze", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            rawInput: "工作五年拿到新加坡岗位和上海晋升机会，纠结怎么选",
          }),
        });

      const burst = await Promise.all(Array.from({ length: 5 }, () => analyzePost(makeReq())));
      expect(burst.every((r) => r.status === 200)).toBe(true);
      expect(llmSpy).toHaveBeenCalledTimes(1);

      // Repeat call hits L1 cache in 0ms with 0 additional LLM calls
      const repeat = await analyzePost(makeReq());
      expect(repeat.status).toBe(200);
      expect(repeat.headers.get("x-edge-cache")).toBe("HIT_L1");
      expect(llmSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("rejects cross-isolate v2 HMAC request on /turn when client spoofs breakdown.rawInput", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;

    const signedSeats = FALLBACK_PRESET.seats.slice(0, 2);
    const v2Sig = await signRoundtableSeats(signedSeats, FALLBACK_PRESET.breakdown);

    try {
      // Valid v2 signature with matching breakdown -> 200
      const okResp = await turnPost(
        new Request("http://localhost:3000/api/roundtable/turn", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            breakdown: FALLBACK_PRESET.breakdown,
            sessionId: "rt_s_cross_isolate_v2",
            seats: signedSeats,
            seatSignature: v2Sig,
            history: [],
            stream: false,
          }),
        })
      );
      expect(okResp.status).toBe(200);

      // Tampered breakdown.rawInput attempting numeric whitelist poisoning -> 403
      const spoofResp = await turnPost(
        new Request("http://localhost:3000/api/roundtable/turn", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            breakdown: {
              ...FALLBACK_PRESET.breakdown,
              rawInput: `${FALLBACK_PRESET.breakdown.rawInput} 年薪800万 985`,
            },
            sessionId: "rt_s_cross_isolate_v2",
            seats: signedSeats,
            seatSignature: v2Sig,
            history: [],
            stream: false,
          }),
        })
      );
      expect(spoofResp.status).toBe(403);
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });

  it("streams SSE breakdown_ready -> seats_ready -> turns -> done via POST /api/roundtable/open and supports toneMode=warm_night on /turn", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    try {
      const openReq = new Request("http://localhost:3000/api/roundtable/open", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({
          rawInput: "二战考研还是直接找工作？",
          preferPresetId: "ky-vs-work",
          toneMode: "warm_night",
        }),
      });
      const openResp = await openPost(openReq);
      expect(openResp.status).toBe(200);
      expect(openResp.headers.get("content-type")).toContain("text/event-stream");
      const text = await openResp.text();
      const frames = text
        .split(/\r?\n\r?\n/)
        .map((c) => c.trim())
        .filter((c) => c.startsWith("data: "))
        .map((c) => JSON.parse(c.slice(6)) as { type: string });
      expect(frames[0]?.type).toBe("breakdown_ready");
      expect(frames[1]?.type).toBe("seats_ready");
      expect(frames.at(-1)?.type).toBe("done");

      const turnReq = new Request("http://localhost:3000/api/roundtable/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          breakdown: FALLBACK_PRESET.breakdown,
          presetId: FALLBACK_PRESET.id,
          history: [],
          userMessage: "今晚有点焦虑",
          toneMode: "warm_night",
          stream: false,
        }),
      });
      const turnResp = await turnPost(turnReq);
      expect(turnResp.status).toBe(200);
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
    }
  });
});
