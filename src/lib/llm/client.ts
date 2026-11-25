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

/**
 * Server-only OpenAI-compatible dual-model LLM client (non-streaming + SSE streaming).
 * Works with DeepSeek, chatapi.weixin.qq.com (Deepseek-v4-flash), Aliyun DashScope, Zhipu, OpenAI, etc.
 */
export class LlmClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly mainModel: string;
  private readonly fastModel: string;

  constructor() {
    this.baseUrl = (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").replace(/\/+$/, "");
    this.apiKey = (process.env.LLM_API_KEY || "").trim();
    this.mainModel = (process.env.LLM_MODEL_MAIN || "deepseek-chat").trim();
    this.fastModel = (process.env.LLM_MODEL_FAST || this.mainModel).trim();
  }

  get isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  get activeModels(): { main: string; fast: string } {
    return { main: this.mainModel, fast: this.fastModel };
  }

  private resolveModel(tier: "main" | "fast" = "main"): string {
    return tier === "fast" ? this.fastModel : this.mainModel;
  }

  private buildSignal(userSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    return userSignal ? AbortSignal.any([userSignal, timeoutSignal]) : timeoutSignal;
  }

  async complete(messages: LlmMessage[], options: LlmCompletionOptions = {}): Promise<string> {
    if (!this.isConfigured) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    const body: Record<string, unknown> = {
      model: this.resolveModel(options.tier),
      messages,
      temperature: options.temperature ?? 0.6,
      max_tokens: options.maxTokens ?? 1600,
      stream: false,
    };

    if (options.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const resp = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: this.buildSignal(options.signal, 20_000),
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

  async *streamComplete(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {}
  ): AsyncGenerator<string, void, unknown> {
    if (!this.isConfigured) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    const resp = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.resolveModel(options.tier),
        messages,
        temperature: options.temperature ?? 0.6,
        max_tokens: options.maxTokens ?? 1000,
        stream: true,
      }),
      signal: this.buildSignal(options.signal, 35_000),
      cache: "no-store",
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => "");
      throw new LlmClientError(`LLM Stream HTTP ${resp.status}: ${errText.slice(0, 200)}`, resp.status);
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
