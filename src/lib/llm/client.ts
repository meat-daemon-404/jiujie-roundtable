export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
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
      const fbModel = (process.env.LLM_FALLBACK_MODEL || this.primary.mainModel).trim();
      this.fallback =
        fbKey && fbBase
          ? { baseUrl: fbBase, apiKey: fbKey, mainModel: fbModel, fastModel: fbModel }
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
    messages: LlmMessage[],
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

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new LlmClientError("LLM returned empty content", 502);
    }
    return content;
  }

  async complete(messages: LlmMessage[], options: LlmCompletionOptions = {}): Promise<string> {
    const endpoints = this.getOrderedEndpoints();
    if (endpoints.length === 0) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    let lastErr: unknown;
    for (let i = 0; i < endpoints.length; i++) {
      try {
        return await this.completeWithEndpoint(endpoints[i], messages, options);
      } catch (err) {
        if (options.signal?.aborted) throw err;
        lastErr = err;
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

    let resp: Response | null = null;
    let lastErr: unknown;
    const streamTimeoutMs = options.timeoutMs ?? 28_000;
    for (const ep of endpoints) {
      // Allow 1 fast retry on transient timeout/5xx before failing over
      for (let attempt = 0; attempt < 2; attempt++) {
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
          if (!candidate.ok || !candidate.body) {
            const errText = await candidate.text().catch(() => "");
            throw new LlmClientError(
              `LLM Stream HTTP ${candidate.status}: ${errText.slice(0, 200)}`,
              candidate.status
            );
          }
          resp = candidate;
          break;
        } catch (err) {
          if (options.signal?.aborted) throw err;
          lastErr = err;
          const isClient4xx = err instanceof LlmClientError && err.status >= 400 && err.status < 500;
          if (isClient4xx) break;
        }
      }
      if (resp) break;
    }

    if (!resp || !resp.body) {
      throw lastErr instanceof Error ? lastErr : new LlmClientError("LLM stream failed", 502);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith(":") || !line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string | null } }>;
            };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta.length > 0) {
              yield delta;
            }
          } catch {
            // Ignore malformed keep-alive fragments
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  async completeJson<T>(messages: LlmMessage[], options: LlmCompletionOptions = {}): Promise<T> {
    const raw = await this.complete(messages, { ...options, jsonMode: true });
    return parseLooseJson<T>(raw);
  }
}

export function parseLooseJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
}

export function createLlmClient(): LlmClient {
  return new LlmClient();
}
