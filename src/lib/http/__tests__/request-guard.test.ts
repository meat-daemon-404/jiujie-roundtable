import { describe, expect, it } from "vitest";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizeBreakdownInput,
  sanitizeHistoryInput,
  sanitizeLeaningInput,
} from "../request-guard";

describe("isSameOriginRequest", () => {
  it("allows headerless CLI or smoke requests without Origin/Referer", () => {
    const req = new Request("http://localhost:3000/api/roundtable/analyze", {
      method: "POST",
    });
    expect(isSameOriginRequest(req)).toBe(true);
  });

  it("allows matching same-origin Origin and Referer headers", () => {
    const sameOriginReq = new Request("http://localhost:3000/api/roundtable/turn", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
    });
    expect(isSameOriginRequest(sameOriginReq)).toBe(true);

    const sameRefererReq = new Request("http://localhost:3000/api/roundtable/card", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        referer: "http://localhost:3000/?starter=kaoyan-vs-work",
      },
    });
    expect(isSameOriginRequest(sameRefererReq)).toBe(true);
  });

  it("rejects forged X-Forwarded-Host by default and honors configured public origins or TRUST_PROXY_HEADERS=1 rightmost host", () => {
    const prevTrust = process.env.TRUST_PROXY_HEADERS;
    const prevPublic = process.env.APP_PUBLIC_ORIGIN;
    const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
    const prevRedirect = process.env.ZHIHU_OAUTH_REDIRECT_URI;
    delete process.env.TRUST_PROXY_HEADERS;
    delete process.env.APP_PUBLIC_ORIGIN;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.ZHIHU_OAUTH_REDIRECT_URI;

    try {
      // 1. Forged X-Forwarded-Host without TRUST_PROXY_HEADERS=1 must be rejected
      const forgedReq = new Request("http://127.0.0.1:3000/api/roundtable/convene", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          "x-forwarded-proto": "https",
          "x-forwarded-host": "roundtable.zhihu-demo.example",
          origin: "https://roundtable.zhihu-demo.example",
        },
      });
      expect(isSameOriginRequest(forgedReq)).toBe(false);

      // 2. Configured public origins (APP_PUBLIC_ORIGIN / NEXT_PUBLIC_SITE_URL / ZHIHU_OAUTH_REDIRECT_URI) are allowed
      process.env.ZHIHU_OAUTH_REDIRECT_URI = "https://roundtable.zhihu-demo.example/api/auth/zhihu/callback";
      expect(isSameOriginRequest(forgedReq)).toBe(true);
      delete process.env.ZHIHU_OAUTH_REDIRECT_URI;

      process.env.APP_PUBLIC_ORIGIN = "https://public.zhihu-demo.example";
      const publicOriginReq = new Request("http://127.0.0.1:3000/api/roundtable/convene", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          origin: "https://public.zhihu-demo.example",
        },
      });
      expect(isSameOriginRequest(publicOriginReq)).toBe(true);
      delete process.env.APP_PUBLIC_ORIGIN;

      // 3. With TRUST_PROXY_HEADERS=1, trust only the rightmost proxy-appended X-Forwarded-Host
      process.env.TRUST_PROXY_HEADERS = "1";
      const chainedLegitReq = new Request("http://127.0.0.1:3000/api/roundtable/convene", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          "x-forwarded-proto": "http, https",
          "x-forwarded-host": "evil.example, roundtable.zhihu-demo.example",
          origin: "https://roundtable.zhihu-demo.example",
        },
      });
      expect(isSameOriginRequest(chainedLegitReq)).toBe(true);

      const chainedForgedReq = new Request("http://127.0.0.1:3000/api/roundtable/convene", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          "x-forwarded-proto": "https",
          "x-forwarded-host": "evil.example, roundtable.zhihu-demo.example",
          origin: "https://evil.example",
        },
      });
      expect(isSameOriginRequest(chainedForgedReq)).toBe(false);
    } finally {
      if (prevTrust !== undefined) process.env.TRUST_PROXY_HEADERS = prevTrust;
      else delete process.env.TRUST_PROXY_HEADERS;
      if (prevPublic !== undefined) process.env.APP_PUBLIC_ORIGIN = prevPublic;
      else delete process.env.APP_PUBLIC_ORIGIN;
      if (prevSite !== undefined) process.env.NEXT_PUBLIC_SITE_URL = prevSite;
      else delete process.env.NEXT_PUBLIC_SITE_URL;
      if (prevRedirect !== undefined) process.env.ZHIHU_OAUTH_REDIRECT_URI = prevRedirect;
      else delete process.env.ZHIHU_OAUTH_REDIRECT_URI;
    }
  });

  it("rejects cross-origin Origin, cross-origin Referer, and null Origin", () => {
    const evilOriginReq = new Request("http://localhost:3000/api/roundtable/turn", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
      },
    });
    expect(isSameOriginRequest(evilOriginReq)).toBe(false);

    const evilRefererReq = new Request("http://localhost:3000/api/roundtable/analyze", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        referer: "https://evil.example/embed",
      },
    });
    expect(isSameOriginRequest(evilRefererReq)).toBe(false);

    const nullOriginReq = new Request("http://localhost:3000/api/roundtable/card", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "null",
      },
    });
    expect(isSameOriginRequest(nullOriginReq)).toBe(false);
  });
});

describe("sanitizeLeaningInput", () => {
  it("clamps scores, truncates labels, caps milestones, and rejects invalid shapes", () => {
    expect(sanitizeLeaningInput(null)).toBeUndefined();
    expect(sanitizeLeaningInput({ leftOption: "", rightOption: "B" })).toBeUndefined();

    const longLeft = "左选项".repeat(20);
    const cleaned = sanitizeLeaningInput({
      initialValue: -15,
      currentValue: 142.6,
      leftOption: longLeft,
      rightOption: " 直接工作 ",
      history: Array.from({ length: 25 }, (_, i) => ({
        label: `第${i + 1}轮`.repeat(10),
        value: i * 10,
      })),
    });

    expect(cleaned).toBeDefined();
    expect(cleaned?.initialValue).toBe(0);
    expect(cleaned?.currentValue).toBe(100);
    expect(cleaned?.leftOption.length).toBe(40);
    expect(cleaned?.rightOption).toBe("直接工作");
    expect(cleaned?.history?.length).toBe(20);
    expect(cleaned?.history?.[0].label.length).toBe(24);
    expect(cleaned?.history?.[19].value).toBe(100);
  });
});

describe("readJsonWithLimit, sanitizeBreakdownInput & sanitizeHistoryInput", () => {
  it("enforces byte limits on both declared Content-Length and actual body streams", async () => {
    const okReq = new Request("http://localhost:3000/api/test", {
      method: "POST",
      body: JSON.stringify({ rawInput: "hello" }),
    });
    const okRes = await readJsonWithLimit<{ rawInput: string }>(okReq, 1024);
    expect(okRes).toEqual({ ok: true, data: { rawInput: "hello" } });

    const arrayReq = new Request("http://localhost:3000/api/test", {
      method: "POST",
      body: JSON.stringify([1, 2, 3]),
    });
    const arrayRes = await readJsonWithLimit(arrayReq, 1024);
    expect(arrayRes.ok).toBe(false);
    if (!arrayRes.ok) expect(arrayRes.status).toBe(400);

    const bigReq = new Request("http://localhost:3000/api/test", {
      method: "POST",
      body: JSON.stringify({ rawInput: "x".repeat(500) }),
    });
    const bigRes = await readJsonWithLimit(bigReq, 128);
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.status).toBe(413);
  });

  it("sanitizes breakdown fields and strips non-Zhihu URLs", () => {
    expect(sanitizeBreakdownInput(null)).toBeNull();
    expect(sanitizeBreakdownInput({ summary: "a", rawInput: "" })).toBeNull();

    const cleaned = sanitizeBreakdownInput({
      rawInput: "考研还是工作",
      summary: "计算机考研还是直接工作",
      options: ["考研", "直接工作", "", 123],
      keyFactors: ["现金流", "学历门槛"],
      sourceQuestionUrl: "https://evil.example/question/123",
      topicKind: "public_debate",
    });
    expect(cleaned?.options).toEqual(["考研", "直接工作"]);
    expect(cleaned?.sourceQuestionUrl).toBeUndefined();
    expect(cleaned?.topicKind).toBe("public_debate");
  });

  it("bounds history to 30 turns and rejects non-arrays", () => {
    expect(sanitizeHistoryInput("not-an-array").ok).toBe(false);
    const many = Array.from({ length: 40 }, (_, i) => ({
      turnId: `t_${i}`,
      speakerType: "seat",
      speakerName: `席位${i}`,
      content: "内容".repeat(600),
      citedSourceIds: ["zh_1"],
    }));
    const res = sanitizeHistoryInput(many);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.history).toHaveLength(30);
    expect(res.history[0].content.length).toBeLessThanOrEqual(1000);
  });

  it("preserves trimmed and bounded originSeatId on downgraded turns in sanitizeHistoryInput", () => {
    const longOriginId = `  seat_${"a".repeat(80)}  `;
    const res = sanitizeHistoryInput([
      {
        turnId: "t_downgraded",
        speakerType: "host",
        originSeatId: longOriginId,
        speakerName: "刘看山（补充提示）",
        content: "降级后的补充提示内容",
        citedSourceIds: ["zh_1"],
        downgradedToSpeculation: true,
      },
      {
        turnId: "t_normal",
        speakerType: "seat",
        seatId: "seat_2",
        originSeatId: "   ",
        speakerName: "过来人二",
        content: "正常席位发言",
        citedSourceIds: ["zh_2"],
      },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.history).toHaveLength(2);
    expect(res.history[0].originSeatId).toBe(`seat_${"a".repeat(59)}`);
    expect(res.history[0].originSeatId?.length).toBe(64);
    expect(res.history[1].originSeatId).toBeUndefined();
  });
});
