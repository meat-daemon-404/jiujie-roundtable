import { describe, expect, it } from "vitest";
import { isSameOriginRequest, sanitizeLeaningInput } from "../request-guard";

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
