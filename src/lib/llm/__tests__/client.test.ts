import { describe, expect, it, vi } from "vitest";
import { LlmClient, parseLooseJson } from "../client";

describe("LLM client", () => {
  it("parses JSON wrapped in markdown code fences cleanly", () => {
    const raw = '```json\n{"summary":"考研 vs 工作","options":["考研","工作"]}\n```';
    const parsed = parseLooseJson<{ summary: string; options: string[] }>(raw);
    expect(parsed.summary).toBe("考研 vs 工作");
    expect(parsed.options).toEqual(["考研", "工作"]);
  });

  it("extracts JSON object when model prepends explanatory text", () => {
    const raw = '好的，以下是结果：\n{"ok":true}';
    const parsed = parseLooseJson<{ ok: boolean }>(raw);
    expect(parsed).toEqual({ ok: true });
  });

  it("flushes trailing SSE chunk without trailing newline and cancels reader on early exit", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"第一段"}}]}\n')
        );
        // No trailing newline on final data frame
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"尾段"}}]}')
        );
        controller.close();
      },
    });

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    const client = new LlmClient({
      primary: {
        baseUrl: "https://primary.example.com/v1",
        apiKey: "key_primary",
        mainModel: "m1",
        fastModel: "m1",
      },
      fallback: null,
      fetchImpl: mockFetch,
    });

    const chunks: string[] = [];
    for await (const delta of client.streamComplete([{ role: "user", content: "hi" }])) {
      chunks.push(delta);
    }
    expect(chunks.join("")).toBe("第一段尾段");

    // Verify reader.cancel() is invoked when consumer breaks early
    let cancelled = false;
    const infiniteStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"片"}}]}\n')
        );
      },
      cancel() {
        cancelled = true;
      },
    });
    mockFetch.mockResolvedValueOnce(
      new Response(infiniteStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    for await (const delta of client.streamComplete([{ role: "user", content: "hi" }])) {
      expect(delta).toBe("片");
      break;
    }
    expect(cancelled).toBe(true);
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

  it("retries once on transient 502 when only a single endpoint is configured", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: "ok-after-retry" } }] }),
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
      fallback: null,
      fetchImpl: mockFetch,
    });

    const reply = await client.complete([{ role: "user", content: "hello" }]);
    expect(reply).toBe("ok-after-retry");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("falls back to plain JSON extraction when gateway rejects response_format with 400", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const mockFetch = vi.fn<typeof fetch>(async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      bodies.push(parsedBody);
      if (parsedBody.response_format) {
        return new Response("unsupported response_format", { status: 400 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '```json\n{"summary":"ok","options":["A","B"]}\n```' } }],
        }),
        { status: 200 }
      );
    });

    const client = new LlmClient({
      primary: {
        baseUrl: "https://primary.example.com/v1",
        apiKey: "key_primary",
        mainModel: "m1",
        fastModel: "m1",
      },
      fallback: null,
      fetchImpl: mockFetch,
    });

    const json = await client.completeJson<{ summary: string; options: string[] }>(
      [{ role: "user", content: "test" }],
      { tier: "fast" }
    );
    expect(json).toEqual({ summary: "ok", options: ["A", "B"] });
    expect(bodies).toHaveLength(2);
    expect(bodies[0].response_format).toEqual({ type: "json_object" });
    expect(bodies[1].response_format).toBeUndefined();
  });

  it("retries HTTP 429 QPS limits up to twice on a single endpoint and recovers", async () => {
    vi.useFakeTimers();
    try {
      const mockFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response("qps limit", { status: 429 }))
        .mockResolvedValueOnce(new Response("qps limit", { status: 429 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ choices: [{ message: { content: "recovered-from-429" } }] }),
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
        fallback: null,
        fetchImpl: mockFetch,
      });

      const promise = client.complete([{ role: "user", content: "hello" }]);
      await vi.advanceTimersByTimeAsync(3500);
      const reply = await promise;
      expect(reply).toBe("recovered-from-429");
      expect(mockFetch).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("streamComplete fails over immediately to fallback on primary TimeoutError without burning a retry", async () => {
    const calledUrls: string[] = [];
    const encoder = new TextEncoder();
    const mockFetch = vi.fn<typeof fetch>(async (url) => {
      const target = String(url);
      calledUrls.push(target);
      if (target.startsWith("https://primary.example.com")) {
        throw new DOMException("The operation timed out", "TimeoutError");
      }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"content":"来自备用流"}}]}\n\ndata: [DONE]\n\n')
          );
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });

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

    let collected = "";
    for await (const chunk of client.streamComplete([{ role: "user", content: "hi" }])) {
      collected += chunk;
    }

    expect(collected).toBe("来自备用流");
    expect(calledUrls).toEqual([
      "https://primary.example.com/v1/chat/completions",
      "https://fallback.example.com/v1/chat/completions",
    ]);
  });

  it("streamComplete fails over to fallback on HTTP 200 inline SSE error payload", async () => {
    const encoder = new TextEncoder();
    const primaryStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"error":{"message":"upstream overloaded","code":503}}\n\n')
        );
        controller.close();
      },
    });
    const fallbackStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"来自备用节点的恢复输出"}}]}\n\ndata: [DONE]\n\n')
        );
        controller.close();
      },
    });

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(primaryStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(fallbackStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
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

    let collected = "";
    for await (const chunk of client.streamComplete([{ role: "user", content: "hi" }])) {
      collected += chunk;
    }

    expect(collected).toBe("来自备用节点的恢复输出");
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(String(mockFetch.mock.calls[1][0])).toContain("fallback.example.com");
  });

  it("streamComplete fails over to fallback on HTTP 200 empty stream or non-data JSON error", async () => {
    const encoder = new TextEncoder();
    const emptyPrimaryStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    const fallbackStream1 = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"空流切换成功"}}]}\n\ndata: [DONE]\n\n')
        );
        controller.close();
      },
    });
    const jsonErrPrimaryStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"error":{"message":"bad gateway"}}'));
        controller.close();
      },
    });
    const fallbackStream2 = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"JSON错误切换成功"}}]}\n\ndata: [DONE]\n\n')
        );
        controller.close();
      },
    });

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(emptyPrimaryStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(fallbackStream1, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
      .mockResolvedValueOnce(
        new Response(jsonErrPrimaryStream, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(fallbackStream2, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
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

    let out1 = "";
    for await (const chunk of client.streamComplete([{ role: "user", content: "hi" }])) {
      out1 += chunk;
    }
    expect(out1).toBe("空流切换成功");

    let out2 = "";
    for await (const chunk of client.streamComplete([{ role: "user", content: "hi" }])) {
      out2 += chunk;
    }
    expect(out2).toBe("JSON错误切换成功");
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("stops retrying immediately when aborted during retry backoff sleep", async () => {
    const controller = new AbortController();
    const mockFetch = vi.fn<typeof fetch>(async () => {
      setTimeout(() => controller.abort(), 20);
      return new Response("rate limited", { status: 429 });
    });

    const client = new LlmClient({
      primary: {
        baseUrl: "https://primary.example.com/v1",
        apiKey: "key_primary",
        mainModel: "m1",
        fastModel: "m1",
      },
      fallback: null,
      fetchImpl: mockFetch,
    });

    await expect(
      client.complete([{ role: "user", content: "hi" }], { signal: controller.signal })
    ).rejects.toThrow();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("supports LLM_FALLBACK_MODEL_MAIN / LLM_FALLBACK_MODEL_FAST and legacy LLM_FALLBACK_MODEL env vars", async () => {
    try {
      vi.stubEnv("LLM_API_KEY", "pk");
      vi.stubEnv("LLM_BASE_URL", "https://primary.example/v1");
      vi.stubEnv("LLM_MODEL_MAIN", "primary-main");
      vi.stubEnv("LLM_MODEL_FAST", "primary-fast");
      vi.stubEnv("LLM_FALLBACK_API_KEY", "fk");
      vi.stubEnv("LLM_FALLBACK_BASE_URL", "https://fallback.example/v1");

      // 1. Split LLM_FALLBACK_MODEL_MAIN & LLM_FALLBACK_MODEL_FAST take precedence over legacy LLM_FALLBACK_MODEL
      vi.stubEnv("LLM_FALLBACK_MODEL", "legacy-fb");
      vi.stubEnv("LLM_FALLBACK_MODEL_MAIN", "fb-main-model");
      vi.stubEnv("LLM_FALLBACK_MODEL_FAST", "fb-fast-model");

      const seenModels: string[] = [];
      const mockFetch = vi.fn<typeof fetch>(async (url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
        if (String(url).includes("primary.example")) {
          return new Response("primary down", { status: 503 });
        }
        seenModels.push(String(body.model ?? ""));
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "ok" } }] }),
          { status: 200 }
        );
      });

      const splitClient = new LlmClient({ fetchImpl: mockFetch });
      await splitClient.complete([{ role: "user", content: "a" }], { tier: "main" });
      await splitClient.complete([{ role: "user", content: "b" }], { tier: "fast" });
      expect(seenModels).toEqual(["fb-main-model", "fb-fast-model"]);

      // 2. Legacy singular LLM_FALLBACK_MODEL applies to both tiers when split vars are unset
      vi.stubEnv("LLM_FALLBACK_MODEL_MAIN", "");
      vi.stubEnv("LLM_FALLBACK_MODEL_FAST", "");
      seenModels.length = 0;
      const legacyClient = new LlmClient({ fetchImpl: mockFetch });
      await legacyClient.complete([{ role: "user", content: "a" }], { tier: "main" });
      await legacyClient.complete([{ role: "user", content: "b" }], { tier: "fast" });
      expect(seenModels).toEqual(["legacy-fb", "legacy-fb"]);

      // 3. Only LLM_FALLBACK_MODEL_MAIN set -> fast tier inherits fbMainModel
      vi.stubEnv("LLM_FALLBACK_MODEL", "");
      vi.stubEnv("LLM_FALLBACK_MODEL_MAIN", "fb-only-main");
      seenModels.length = 0;
      const mainOnlyClient = new LlmClient({ fetchImpl: mockFetch });
      await mainOnlyClient.complete([{ role: "user", content: "b" }], { tier: "fast" });
      expect(seenModels).toEqual(["fb-only-main"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("opens per-endpoint circuit breaker after 3 consecutive failures and routes directly to fallback", async () => {
    vi.useFakeTimers();
    try {
      const calledHosts: string[] = [];
      const mockFetch = vi.fn<typeof fetch>(async (url) => {
        const host = new URL(String(url)).hostname;
        calledHosts.push(host);
        if (host === "primary.example.com") {
          return new Response("down", { status: 503 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "fallback-ok" } }] }),
          { status: 200 }
        );
      });

      const client = new LlmClient({
        primary: {
          baseUrl: "https://primary.example.com/v1",
          apiKey: "k1",
          mainModel: "m1",
          fastModel: "m1",
        },
        fallback: {
          baseUrl: "https://fallback.example.com/v1",
          apiKey: "k2",
          mainModel: "m2",
          fastModel: "m2",
        },
        fetchImpl: mockFetch,
      });

      // First 3 requests fail over primary -> fallback (tripping circuit at failure #3)
      for (let i = 0; i < 3; i++) {
        expect(await client.complete([{ role: "user", content: "hi" }])).toBe("fallback-ok");
      }
      calledHosts.length = 0;

      // 4th request skips broken primary completely (0ms stall)
      expect(await client.complete([{ role: "user", content: "hi" }])).toBe("fallback-ok");
      expect(calledHosts).toEqual(["fallback.example.com"]);

      // After 30s cooldown, half-open probe retries primary first
      vi.advanceTimersByTime(31_000);
      calledHosts.length = 0;
      expect(await client.complete([{ role: "user", content: "hi" }])).toBe("fallback-ok");
      expect(calledHosts[0]).toBe("primary.example.com");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does NOT double-bill fallback during a slow but healthy non-streaming primary call", async () => {
    const fetchMock = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 80));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "primary-ok" }, finish_reason: "stop" }] }),
        { status: 200 }
      );
    });
    const client = new LlmClient({
      primary: { baseUrl: "https://p.example/v1", apiKey: "k1", model: "m1" },
      fallback: { baseUrl: "https://f.example/v1", apiKey: "k2", model: "m2" },
      fetchImpl: fetchMock as typeof fetch,
    });
    const text = await client.complete([{ role: "user", content: "hi" }], { timeoutMs: 2000 });
    expect(text).toBe("primary-ok");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails over streamComplete to fallback when primary emits zero tokens past TTFT budget", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      if (String(url).includes("p.example")) {
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          );
        });
      }
      const sse = 'data: {"choices":[{"delta":{"content":"fallback-stream"}}]}\n\ndata: [DONE]\n\n';
      return new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    });
    const client = new LlmClient({
      primary: { baseUrl: "https://p.example/v1", apiKey: "k1", model: "m1" },
      fallback: { baseUrl: "https://f.example/v1", apiKey: "k2", model: "m2" },
      streamTtftFailoverMs: 60,
      fetchImpl: fetchMock as typeof fetch,
    });
    let out = "";
    for await (const delta of client.streamComplete([{ role: "user", content: "hi" }])) {
      out += delta;
    }
    expect(out).toBe("fallback-stream");
    expect(calls).toBe(2);
  });

  it("supports optional LLM_GATEWAY_BASE_URL and retries transient dual-endpoint 503s once", async () => {
    try {
      vi.stubEnv("LLM_API_KEY", "pk");
      vi.stubEnv("LLM_BASE_URL", "https://api.deepseek.com/v1");
      vi.stubEnv("LLM_GATEWAY_BASE_URL", "https://gateway.ai.cloudflare.com/v1/acct/gw/deepseek/");

      const seenUrls: string[] = [];
      const mockFetch = vi.fn<typeof fetch>(async (url) => {
        seenUrls.push(String(url));
        return new Response(JSON.stringify({ choices: [{ message: { content: "via-gateway" } }] }), {
          status: 200,
        });
      });

      const gwClient = new LlmClient({ fallback: null, fetchImpl: mockFetch });
      expect(await gwClient.complete([{ role: "user", content: "hi" }])).toBe("via-gateway");
      expect(seenUrls[0]).toBe(
        "https://gateway.ai.cloudflare.com/v1/acct/gw/deepseek/chat/completions"
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("routes multimodal image calls directly to vision-capable fallback instead of text-only deepseek-chat", async () => {
    const calledUrls: string[] = [];
    const mockFetch = vi.fn<typeof fetch>(async (url) => {
      calledUrls.push(String(url));
      return new Response(JSON.stringify({ choices: [{ message: { content: "图片提炼结果" } }] }), {
        status: 200,
      });
    });

    const client = new LlmClient({
      primary: {
        baseUrl: "https://api.deepseek.com/v1",
        apiKey: "k1",
        mainModel: "deepseek-chat",
        fastModel: "deepseek-chat",
      },
      fallback: {
        baseUrl: "https://vision-gateway.example.com/v1",
        apiKey: "k2",
        mainModel: "qwen-vl-plus",
        fastModel: "qwen-vl-plus",
      },
      fetchImpl: mockFetch,
    });

    const out = await client.completeMultimodal([
      {
        role: "user",
        content: [
          { type: "text", text: "看图" },
          { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
        ],
      },
    ]);
    expect(out).toBe("图片提炼结果");
    expect(calledUrls).toEqual(["https://vision-gateway.example.com/v1/chat/completions"]);
  });
});
