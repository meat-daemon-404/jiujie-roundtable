export type LlmContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmMultimodalMessage {
  role: "system" | "user" | "assistant";
  content: string | LlmContentPart[];
}

export interface LlmCompletionOptions {
  tier?: "main" | "fast";
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export class LlmClientError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "LlmClientError";
  }
}

export interface LlmEndpointConfig {
  baseUrl: string;
  apiKey: string;
  mainModel: string;
  fastModel: string;
}

export interface LlmClientOptions {
  primary?: LlmEndpointConfig;
  fallback?: LlmEndpointConfig | null;
  fetchImpl?: typeof fetch;
}

/**
 * Server-only OpenAI-compatible dual-model LLM client (non-streaming + SSE streaming)
 * with automatic primary -> fallback endpoint failover for high-availability demos.
 */
export class LlmClient {
  private readonly primary: LlmEndpointConfig;
  private readonly fallback: LlmEndpointConfig | null;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LlmClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    const primaryMain = (process.env.LLM_MODEL_MAIN || "deepseek-chat").trim();
    this.primary = options.primary ?? {
      baseUrl: (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").replace(/\/+$/, ""),
      apiKey: (process.env.LLM_API_KEY || "").trim(),
      mainModel: primaryMain,
      fastModel: (process.env.LLM_MODEL_FAST || primaryMain).trim(),
    };

    if (options.fallback !== undefined) {
      this.fallback = options.fallback;
    } else {
      const fbKey = (process.env.LLM_FALLBACK_API_KEY || "").trim();
      const fbBase = (process.env.LLM_FALLBACK_BASE_URL || "").replace(/\/+$/, "").trim();
      const fbLegacyModel = (process.env.LLM_FALLBACK_MODEL || "").trim();
      const fbMainModel = (
        process.env.LLM_FALLBACK_MODEL_MAIN ||
        fbLegacyModel ||
        this.primary.mainModel
      ).trim();
      const fbFastModel = (
        process.env.LLM_FALLBACK_MODEL_FAST ||
        fbLegacyModel ||
        fbMainModel
      ).trim();
      this.fallback =
        fbKey && fbBase
          ? { baseUrl: fbBase, apiKey: fbKey, mainModel: fbMainModel, fastModel: fbFastModel }
          : null;
    }
  }

  get isConfigured(): boolean {
    return this.primary.apiKey.length > 0 || Boolean(this.fallback?.apiKey.length);
  }

  get hasFallback(): boolean {
    return Boolean(this.fallback?.apiKey.length);
  }

  get activeModels(): { main: string; fast: string } {
    return { main: this.primary.mainModel, fast: this.primary.fastModel };
  }

  private resolveModel(ep: LlmEndpointConfig, tier: "main" | "fast" = "main"): string {
    return tier === "fast" ? ep.fastModel : ep.mainModel;
  }

  private buildSignal(userSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    return userSignal ? AbortSignal.any([userSignal, timeoutSignal]) : timeoutSignal;
  }

  private getOrderedEndpoints(): LlmEndpointConfig[] {
    const list: LlmEndpointConfig[] = [];
    if (this.primary.apiKey.length > 0) list.push(this.primary);
    if (this.fallback && this.fallback.apiKey.length > 0) list.push(this.fallback);
    return list;
  }

  private async completeWithEndpoint(
    ep: LlmEndpointConfig,
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions
  ): Promise<string> {
    const body: Record<string, unknown> = {
      model: this.resolveModel(ep, options.tier),
      messages,
      temperature: options.temperature ?? 0.6,
      max_tokens: options.maxTokens ?? 1600,
      stream: false,
    };

    if (options.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const resp = await this.fetchImpl(`${ep.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ep.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: this.buildSignal(options.signal, options.timeoutMs ?? 22_000),
      cache: "no-store",
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new LlmClientError(`LLM HTTP ${resp.status}: ${errText.slice(0, 200)}`, resp.status);
    }

    let data: {
      choices?: Array<{ message?: { content?: string } }>;
    };
    try {
      data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
    } catch {
      throw new LlmClientError("LLM returned invalid JSON", 502);
    }
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new LlmClientError("LLM returned empty content", 502);
    }
    return content;
  }

  private sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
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

  private createAbortError(signal?: AbortSignal): Error {
    if (signal?.reason instanceof Error) return signal.reason;
    return new DOMException("The operation was aborted.", "AbortError");
  }

  async complete(messages: LlmMessage[], options: LlmCompletionOptions = {}): Promise<string> {
    return this.completeMultimodal(messages, options);
  }

  async completeMultimodal(
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions = {}
  ): Promise<string> {
    const endpoints = this.getOrderedEndpoints();
    if (endpoints.length === 0) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    let lastErr: unknown;
    const maxAttemptsPerEndpoint = endpoints.length === 1 ? 3 : 1;
    for (let i = 0; i < endpoints.length; i++) {
      // Single-endpoint setups retry transient 429 (clearing 1-QPS window) & 5xx/empty-content;
      // multi-endpoint setups fail over immediately to the fallback endpoint.
      for (let attempt = 0; attempt < maxAttemptsPerEndpoint; attempt++) {
        try {
          return await this.completeWithEndpoint(endpoints[i], messages, options);
        } catch (err) {
          if (options.signal?.aborted) throw err;
          lastErr = err;
          const isRateLimit = err instanceof LlmClientError && err.status === 429;
          const isNonRetryable4xx =
            err instanceof LlmClientError &&
            err.status >= 400 &&
            err.status < 500 &&
            err.status !== 408 &&
            !isRateLimit;
          const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
          // Only retry non-429 transient errors once; allow 2 retries on 429 QPS limits.
          const maxForError = isRateLimit ? maxAttemptsPerEndpoint : Math.min(2, maxAttemptsPerEndpoint);
          if (isNonRetryable4xx || isTimeout || attempt >= maxForError - 1) break;
          const backoffMs = isRateLimit ? 1100 * (attempt + 1) : 320;
          await this.sleepWithAbort(backoffMs, options.signal);
          if (options.signal?.aborted) {
            throw this.createAbortError(options.signal);
          }
        }
      }
    }
    throw lastErr;
  }

  async *streamComplete(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {}
  ): AsyncGenerator<string, void, unknown> {
    const endpoints = this.getOrderedEndpoints();
    if (endpoints.length === 0) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    let lastErr: unknown;
    const streamTimeoutMs = options.timeoutMs ?? 28_000;
    const maxAttemptsPerEndpoint = endpoints.length === 1 ? 2 : 1;

    const extractDelta = (
      rawLine: string
    ): { done: boolean; delta?: string; nonDataLine?: string } => {
      const line = rawLine.trim();
      if (!line || line.startsWith(":")) {
        return { done: false };
      }
      if (!line.startsWith("data:")) {
        if (line.startsWith("{")) {
          try {
            const parsedNonSse = JSON.parse(line) as { error?: unknown };
            if (parsedNonSse && typeof parsedNonSse === "object" && parsedNonSse.error) {
              const errDetail =
                typeof parsedNonSse.error === "string"
                  ? parsedNonSse.error
                  : JSON.stringify(parsedNonSse.error);
              throw new LlmClientError(`LLM stream error payload: ${errDetail.slice(0, 200)}`, 502);
            }
          } catch (err) {
            if (err instanceof LlmClientError) throw err;
          }
        }
        return { done: false, nonDataLine: line };
      }
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") {
        return { done: true };
      }
      let parsed: {
        error?: unknown;
        choices?: Array<{ delta?: { content?: string | null } }>;
      };
      try {
        parsed = JSON.parse(payload) as {
          error?: unknown;
          choices?: Array<{ delta?: { content?: string | null } }>;
        };
      } catch {
        // Ignore malformed keep-alive fragments
        return { done: false };
      }
      if (parsed && typeof parsed === "object" && parsed.error) {
        const errDetail =
          typeof parsed.error === "string" ? parsed.error : JSON.stringify(parsed.error);
        throw new LlmClientError(`LLM stream inline error: ${errDetail.slice(0, 200)}`, 502);
      }
      const delta = parsed?.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length > 0) {
        return { done: false, delta };
      }
      return { done: false };
    };

    for (const ep of endpoints) {
      // Single-endpoint setups allow 1 fast retry on transient 429/5xx/408/empty-stream;
      // multi-endpoint setups fail over immediately to the fallback endpoint.
      for (let attempt = 0; attempt < maxAttemptsPerEndpoint; attempt++) {
        let yieldedAny = false;
        try {
          const candidate = await this.fetchImpl(`${ep.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${ep.apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: this.resolveModel(ep, options.tier),
              messages,
              temperature: options.temperature ?? 0.6,
              max_tokens: options.maxTokens ?? 1000,
              stream: true,
            }),
            signal: this.buildSignal(options.signal, streamTimeoutMs),
            cache: "no-store",
          });
          if (!candidate.ok) {
            const errText = await candidate.text().catch(() => "");
            throw new LlmClientError(
              `LLM Stream HTTP ${candidate.status}: ${errText.slice(0, 200)}`,
              candidate.status
            );
          }
          if (!candidate.body) {
            throw new LlmClientError("LLM Stream returned empty body", 502);
          }

          const reader = candidate.body.getReader();
          const decoder = new TextDecoder("utf-8");
          let buffer = "";
          let nonDataBuffer = "";

          try {
            let sawDone = false;
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                buffer += decoder.decode();
                if (buffer.trim()) {
                  for (const rawLine of buffer.split(/\r?\n/)) {
                    const res = extractDelta(rawLine);
                    if (res.nonDataLine && !yieldedAny && nonDataBuffer.length < 4096) {
                      nonDataBuffer += `${res.nonDataLine}\n`;
                    }
                    if (res.done) {
                      sawDone = true;
                      break;
                    }
                    if (res.delta) {
                      yieldedAny = true;
                      yield res.delta;
                    }
                  }
                }
                break;
              }
              buffer += decoder.decode(value, { stream: true });

              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() ?? "";

              for (const rawLine of lines) {
                const res = extractDelta(rawLine);
                if (res.nonDataLine && !yieldedAny && nonDataBuffer.length < 4096) {
                  nonDataBuffer += `${res.nonDataLine}\n`;
                }
                if (res.done) {
                  sawDone = true;
                  break;
                }
                if (res.delta) {
                  yieldedAny = true;
                  yield res.delta;
                }
              }
              if (sawDone) break;
            }
          } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
          }

          if (!yieldedAny) {
            const trimmedNonData = nonDataBuffer.trim();
            if (trimmedNonData.startsWith("{")) {
              try {
                const parsedErr = JSON.parse(trimmedNonData) as { error?: unknown };
                if (parsedErr && typeof parsedErr === "object" && parsedErr.error) {
                  const errDetail =
                    typeof parsedErr.error === "string"
                      ? parsedErr.error
                      : JSON.stringify(parsedErr.error);
                  throw new LlmClientError(
                    `LLM stream error payload: ${errDetail.slice(0, 200)}`,
                    502
                  );
                }
              } catch (err) {
                if (err instanceof LlmClientError) throw err;
              }
            }
            throw new LlmClientError("LLM stream returned empty content", 502);
          }

          return;
        } catch (err) {
          if (yieldedAny || options.signal?.aborted) throw err;
          lastErr = err;
          const isRateLimit = err instanceof LlmClientError && err.status === 429;
          const isNonRetryable4xx =
            err instanceof LlmClientError &&
            err.status >= 400 &&
            err.status < 500 &&
            err.status !== 408 &&
            !isRateLimit;
          const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
          if (isNonRetryable4xx || isTimeout || attempt >= maxAttemptsPerEndpoint - 1) break;
          const backoffMs = isRateLimit ? 1100 : 320;
          await this.sleepWithAbort(backoffMs, options.signal);
          if (options.signal?.aborted) {
            throw this.createAbortError(options.signal);
          }
        }
      }
    }

    throw lastErr instanceof Error ? lastErr : new LlmClientError("LLM stream failed", 502);
  }

  async completeJson<T>(messages: LlmMessage[], options: LlmCompletionOptions = {}): Promise<T> {
    const requestJson = async (ep?: LlmEndpointConfig): Promise<string> => {
      try {
        return ep
          ? await this.completeWithEndpoint(ep, messages, { ...options, jsonMode: true })
          : await this.complete(messages, { ...options, jsonMode: true });
      } catch (err) {
        if (options.signal?.aborted) throw err;
        // Some OpenAI-compatible gateways reject response_format=json_object with HTTP 400; retry once in plain mode.
        if (err instanceof LlmClientError && err.status === 400) {
          return ep
            ? await this.completeWithEndpoint(ep, messages, { ...options, jsonMode: false })
            : await this.complete(messages, { ...options, jsonMode: false });
        }
        throw err;
      }
    };

    const raw = await requestJson();
    try {
      return parseLooseJson<T>(raw);
    } catch (err) {
      if (options.signal?.aborted || !(err instanceof SyntaxError)) {
        throw err;
      }
      // Malformed JSON from model: fail over to fallback endpoint when configured, else retry once.
      const retryRaw =
        this.hasFallback && this.primary.apiKey.length > 0 && this.fallback
          ? await requestJson(this.fallback)
          : await requestJson();
      return parseLooseJson<T>(retryRaw);
    }
  }
}

export function parseLooseJson<T>(raw: string): T {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Fall through to markdown fence stripping and brace extraction
  }

  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw err;
  }
}

export function createLlmClient(): LlmClient {
  return new LlmClient();
}
