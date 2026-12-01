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

  it("allows matching reverse-proxied HTTPS origin via X-Forwarded headers", () => {
    const proxiedReq = new Request("http://127.0.0.1:3000/api/roundtable/convene", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3000",
        "x-forwarded-proto": "https",
        "x-forwarded-host": "roundtable.zhihu-demo.example",
        origin: "https://roundtable.zhihu-demo.example",
      },
    });
    expect(isSameOriginRequest(proxiedReq)).toBe(true);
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
});
