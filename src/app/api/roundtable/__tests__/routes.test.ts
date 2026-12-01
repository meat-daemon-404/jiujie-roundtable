import { beforeEach, describe, expect, it, vi } from "vitest";
import { LlmClient } from "@/lib/llm/client";
import { FALLBACK_PRESET } from "@/lib/roundtable/__tests__/fixtures";
import { clearServerRoundtableSessionsForTests } from "@/lib/roundtable/session-store";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

import { POST as analyzePost } from "../analyze/route";
import { POST as cardPost } from "../card/route";
import { POST as convenePost } from "../convene/route";
import { POST as turnPost } from "../turn/route";

describe("Roundtable API Route Handler HTTP boundaries", () => {
  beforeEach(() => {
    clearServerRoundtableSessionsForTests();
  });

  it("rejects cross-origin POST requests with HTTP 403 across all 4 roundtable routes", async () => {
    const handlers = [
      { path: "/api/roundtable/analyze", fn: analyzePost },
      { path: "/api/roundtable/convene", fn: convenePost },
      { path: "/api/roundtable/turn", fn: turnPost },
      { path: "/api/roundtable/card", fn: cardPost },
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
});
