import { describe, expect, it, vi } from "vitest";
import { LlmClient, parseLooseJson } from "../client";

describe("LLM client", () => {
  it("parses JSON wrapped in markdown code fences cleanly", () => {
    const raw = '```json\n{"summary":"考研 vs 工作","options":["考研","工作"]}\n```';
    const parsed = parseLooseJson<{ summary: string; options: string[] }>(raw);
    expect(parsed.summary).toBe("考研 vs 工作");
    expect(parsed.options).toEqual(["考研", "工作"]);
  });

  it("automatically fails over to the fallback endpoint when primary returns 503", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("service unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "来自备用端点的稳定回复" } }],
          }),
          { status: 200 }
        )
      );

    const client = new LlmClient({
      primary: {
        baseUrl: "https://primary.example.com/v1",
        apiKey: "key_primary",
        mainModel: "m1",
        fastModel: "m1",
      },
      fallback: {
        baseUrl: "https://fallback.example.com/v1",
        apiKey: "key_fallback",
        mainModel: "m2",
        fastModel: "m2",
      },
      fetchImpl: mockFetch,
    });

    expect(client.hasFallback).toBe(true);
    const reply = await client.complete([{ role: "user", content: "hello" }]);
    expect(reply).toBe("来自备用端点的稳定回复");
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(String(mockFetch.mock.calls[1][0])).toContain("fallback.example.com");
  });
});
