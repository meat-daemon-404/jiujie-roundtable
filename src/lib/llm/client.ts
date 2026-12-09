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
  tier?: "main" | "fast" | "vision";
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Optional override for hedged fallback delay (ms) when dual endpoints are configured. Set 0 to disable hedging. */
  hedgeDelayMs?: number;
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
  visionModel?: string;
}

export interface LlmClientOptions {
  primary?: LlmEndpointConfig;
  fallback?: LlmEndpointConfig | null;
  fetchImpl?: typeof fetch;
  /** Share circuit breaker across instances (defaults to true when using global fetch). */
  sharedCircuitBreaker?: boolean;
}

interface EndpointCircuitRecord {
  failures: number;
  openUntil: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;
const DEFAULT_FAST_HEDGE_DELAY_MS = 4_500;
const DEFAULT_MAIN_HEDGE_DELAY_MS = 6_500;

const globalForLlmCircuit = globalThis as unknown as {
  __jiujieLlmCircuitMap?: Map<string, EndpointCircuitRecord>;
};

function getGlobalCircuitMap(): Map<string, EndpointCircuitRecord> {
  if (!globalForLlmCircuit.__jiujieLlmCircuitMap) {
    globalForLlmCircuit.__jiujieLlmCircuitMap = new Map<string, EndpointCircuitRecord>();
  }
  return globalForLlmCircuit.__jiujieLlmCircuitMap;
}

export function resetLlmCircuitBreakerForTests(): void {
  globalForLlmCircuit.__jiujieLlmCircuitMap?.clear();
}

function hasImageContentParts(messages: LlmMultimodalMessage[]): boolean {
  return messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((part) => part && typeof part === "object" && part.type === "image_url")
  );
}

function isLikelyTextOnlyEndpoint(ep: LlmEndpointConfig, model: string): boolean {
  if (ep.visionModel && ep.visionModel.trim().length > 0) return false;
  return (
    /(?:^|\/\/)(?:api\.)?deepseek\.com\b/i.test(ep.baseUrl) &&
    /^deepseek-(?:chat|reasoner)$/i.test(model.trim())
  );
}

interface EndpointCompletionMeta {
  content: string;
  finishReason?: string;
  endpoint: LlmEndpointConfig;
}

/**
 * Server-only OpenAI-compatible dual-model LLM client (non-streaming + SSE streaming)
 * with per-endpoint circuit breaking, hedged tail-latency fallback racing, and automatic
 * primary -> fallback failover for high-availability edge deployments.
 */
export class LlmClient {
  private readonly primary: LlmEndpointConfig;
  private readonly fallback: LlmEndpointConfig | null;
  private readonly fetchImpl: typeof fetch;
  private readonly circuitMap: Map<string, EndpointCircuitRecord>;

  constructor(options: LlmClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    const useSharedCircuit = options.sharedCircuitBreaker ?? options.fetchImpl === undefined;
    this.circuitMap = useSharedCircuit
      ? getGlobalCircuitMap()
      : new Map<string, EndpointCircuitRecord>();

    const primaryMain = (process.env.LLM_MODEL_MAIN || "deepseek-chat").trim();
    const primaryVision = (process.env.LLM_MODEL_VISION || "").trim() || undefined;
    this.primary = options.primary ?? {
      baseUrl: (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").replace(/\/+$/, ""),
      apiKey: (process.env.LLM_API_KEY || "").trim(),
      mainModel: primaryMain,
      fastModel: (process.env.LLM_MODEL_FAST || primaryMain).trim(),
      ...(primaryVision ? { visionModel: primaryVision } : {}),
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
      const fbVisionModel = (process.env.LLM_FALLBACK_MODEL_VISION || "").trim() || undefined;
      this.fallback =
        fbKey && fbBase
          ? {
              baseUrl: fbBase,
              apiKey: fbKey,
              mainModel: fbMainModel,
              fastModel: fbFastModel,
              ...(fbVisionModel ? { visionModel: fbVisionModel } : {}),
            }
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

  private resolveModel(
    ep: LlmEndpointConfig,
    tier: "main" | "fast" | "vision" = "main",
    multimodal = false
  ): string {
    if ((tier === "vision" || multimodal) && ep.visionModel) {
      return ep.visionModel;
    }
    return tier === "fast" ? ep.fastModel : ep.mainModel;
  }

  private isCircuitOpen(ep: LlmEndpointConfig, now = Date.now()): boolean {
    const rec = this.circuitMap.get(ep.baseUrl);
    return Boolean(rec && rec.openUntil > now);
  }

  private recordEndpointSuccess(ep: LlmEndpointConfig): void {
    const rec = this.circuitMap.get(ep.baseUrl);
    if (rec && (rec.failures > 0 || rec.openUntil > 0)) {
      this.circuitMap.set(ep.baseUrl, { failures: 0, openUntil: 0 });
    }
  }

  private recordEndpointFailure(ep: LlmEndpointConfig, err: unknown): void {
    // Client-side 400 validation errors shouldn't trip endpoint health circuit breaker
    if (err instanceof LlmClientError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
      return;
    }
    const now = Date.now();
    const prev = this.circuitMap.get(ep.baseUrl) ?? { failures: 0, openUntil: 0 };
    const failures = prev.failures + 1;
    const openUntil = failures >= CIRCUIT_FAILURE_THRESHOLD ? now + CIRCUIT_OPEN_MS : prev.openUntil;
    this.circuitMap.set(ep.baseUrl, { failures, openUntil });
  }

  private buildSignal(
    userSignal: AbortSignal | undefined,
    timeoutMs: number,
    extraSignal?: AbortSignal
  ): AbortSignal {
    const signals: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
    if (userSignal) signals.push(userSignal);
    if (extraSignal) signals.push(extraSignal);
    return signals.length === 1 ? signals[0] : AbortSignal.any(signals);
  }

  private getOrderedEndpoints(options?: {
    multimodal?: boolean;
    tier?: "main" | "fast" | "vision";
  }): LlmEndpointConfig[] {
    const list: LlmEndpointConfig[] = [];
    if (this.primary.apiKey.length > 0) list.push(this.primary);
    if (this.fallback && this.fallback.apiKey.length > 0) list.push(this.fallback);
    if (list.length <= 1) return list;

    const now = Date.now();
    const multimodal = Boolean(options?.multimodal);
    const tier = options?.tier ?? "main";

    return [...list].sort((a, b) => {
      // 1. Prefer vision-capable endpoints on multimodal calls to avoid guaranteed 400 round-trips
      if (multimodal) {
        const aTextOnly = isLikelyTextOnlyEndpoint(a, this.resolveModel(a, tier, true));
        const bTextOnly = isLikelyTextOnlyEndpoint(b, this.resolveModel(b, tier, true));
        if (aTextOnly !== bTextOnly) return aTextOnly ? 1 : -1;
      }
      // 2. Circuit breaker: route around open primary immediately
      const aOpen = this.isCircuitOpen(a, now);
      const bOpen = this.isCircuitOpen(b, now);
      if (aOpen !== bOpen) return aOpen ? 1 : -1;
      return 0;
    });
  }

  private async completeWithEndpointMeta(
    ep: LlmEndpointConfig,
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions,
    extraSignal?: AbortSignal
  ): Promise<EndpointCompletionMeta> {
    const multimodal = hasImageContentParts(messages);
    const body: Record<string, unknown> = {
      model: this.resolveModel(ep, options.tier, multimodal),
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
      signal: this.buildSignal(options.signal, options.timeoutMs ?? 22_000, extraSignal),
      cache: "no-store",
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new LlmClientError(`LLM HTTP ${resp.status}: ${errText.slice(0, 200)}`, resp.status);
    }

    let data: {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    };
    try {
      data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      };
    } catch {
      throw new LlmClientError("LLM returned invalid JSON", 502);
    }
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new LlmClientError("LLM returned empty content", 502);
    }
    return {
      content,
      finishReason: data.choices?.[0]?.finish_reason,
      endpoint: ep,
    };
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

  private async runHedgedDualEndpoint(
    first: LlmEndpointConfig,
    second: LlmEndpointConfig,
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions,
    hedgeDelayMs: number
  ): Promise<EndpointCompletionMeta> {
    const firstCtrl = new AbortController();
    const secondCtrl = new AbortController();

    return new Promise<EndpointCompletionMeta>((resolve, reject) => {
      let settled = false;
      let hedgeStarted = false;
      let firstFailed = false;
      let secondFailed = false;
      let lastErr: unknown;
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (hedgeTimer !== null) {
          clearTimeout(hedgeTimer);
          hedgeTimer = null;
        }
      };

      const finishWin = (winner: EndpointCompletionMeta, loserCtrl: AbortController) => {
        if (settled) return;
        settled = true;
        cleanup();
        this.recordEndpointSuccess(winner.endpoint);
        loserCtrl.abort();
        resolve(winner);
      };

      const startSecond = () => {
        if (settled || hedgeStarted) return;
        if (options.signal?.aborted) {
          settled = true;
          cleanup();
          reject(this.createAbortError(options.signal));
          return;
        }
        hedgeStarted = true;
        this.completeWithEndpointMeta(second, messages, options, secondCtrl.signal).then(
          (res) => finishWin(res, firstCtrl),
          (err) => {
            if (settled) return;
            if (options.signal?.aborted) {
              settled = true;
              cleanup();
              firstCtrl.abort();
              reject(err);
              return;
            }
            this.recordEndpointFailure(second, err);
            secondFailed = true;
            lastErr = err;
            if (firstFailed) {
              settled = true;
              cleanup();
              reject(lastErr);
            }
          }
        );
      };

      if (hedgeDelayMs > 0 && hedgeDelayMs < (options.timeoutMs ?? 22_000)) {
        hedgeTimer = setTimeout(startSecond, hedgeDelayMs);
      }

      this.completeWithEndpointMeta(first, messages, options, firstCtrl.signal).then(
        (res) => finishWin(res, secondCtrl),
        (err) => {
          if (settled) return;
          if (options.signal?.aborted) {
            settled = true;
            cleanup();
            secondCtrl.abort();
            reject(err);
            return;
          }
          this.recordEndpointFailure(first, err);
          firstFailed = true;
          lastErr = err;
          if (hedgeTimer !== null) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
          }
          if (!hedgeStarted) {
            startSecond();
          } else if (secondFailed) {
            settled = true;
            cleanup();
            reject(lastErr);
          }
        }
      );
    });
  }

  private async completeMultimodalMeta(
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions = {}
  ): Promise<EndpointCompletionMeta> {
    const multimodal = hasImageContentParts(messages);
    const endpoints = this.getOrderedEndpoints({ multimodal, tier: options.tier });
    if (endpoints.length === 0) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    // Dual-endpoint hedged racing: protects against primary tail stalls while failing over
    // immediately on primary error and cancelling the losing request cleanly.
    if (endpoints.length >= 2) {
      const defaultHedge =
        options.tier === "fast" ? DEFAULT_FAST_HEDGE_DELAY_MS : DEFAULT_MAIN_HEDGE_DELAY_MS;
      const hedgeDelayMs = options.hedgeDelayMs ?? defaultHedge;
      return this.runHedgedDualEndpoint(endpoints[0], endpoints[1], messages, options, hedgeDelayMs);
    }

    let lastErr: unknown;
    const ep = endpoints[0];
    const maxAttemptsPerEndpoint = 3;
    for (let attempt = 0; attempt < maxAttemptsPerEndpoint; attempt++) {
      try {
        const res = await this.completeWithEndpointMeta(ep, messages, options);
        this.recordEndpointSuccess(ep);
        return res;
      } catch (err) {
        if (options.signal?.aborted) throw err;
        this.recordEndpointFailure(ep, err);
        lastErr = err;
        const isRateLimit = err instanceof LlmClientError && err.status === 429;
        const isNonRetryable4xx =
          err instanceof LlmClientError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 408 &&
          !isRateLimit;
        const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
        const maxForError = isRateLimit ? maxAttemptsPerEndpoint : Math.min(2, maxAttemptsPerEndpoint);
        if (isNonRetryable4xx || isTimeout || attempt >= maxForError - 1) break;
        const backoffMs = isRateLimit ? 1100 * (attempt + 1) : 320;
        await this.sleepWithAbort(backoffMs, options.signal);
        if (options.signal?.aborted) {
          throw this.createAbortError(options.signal);
        }
      }
    }
    throw lastErr;
  }

  async complete(messages: LlmMessage[], options: LlmCompletionOptions = {}): Promise<string> {
    return this.completeMultimodal(messages, options);
  }

  async completeMultimodal(
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions = {}
  ): Promise<string> {
    const res = await this.completeMultimodalMeta(messages, options);
    return res.content;
  }

  async *streamComplete(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {}
  ): AsyncGenerator<string, void, unknown> {
    const endpoints = this.getOrderedEndpoints({ tier: options.tier });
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

          this.recordEndpointSuccess(ep);
          return;
        } catch (err) {
          if (yieldedAny || options.signal?.aborted) throw err;
          this.recordEndpointFailure(ep, err);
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
    const requestJson = async (
      ep?: LlmEndpointConfig,
      overrideOptions?: LlmCompletionOptions
    ): Promise<EndpointCompletionMeta> => {
      const effectiveOptions = overrideOptions ? { ...options, ...overrideOptions } : options;
      try {
        return ep
          ? await this.completeWithEndpointMeta(ep, messages, { ...effectiveOptions, jsonMode: true })
          : await this.completeMultimodalMeta(messages, { ...effectiveOptions, jsonMode: true });
      } catch (err) {
        if (effectiveOptions.signal?.aborted) throw err;
        // Some OpenAI-compatible gateways reject response_format=json_object with HTTP 400; retry once in plain mode.
        if (err instanceof LlmClientError && err.status === 400) {
          return ep
            ? await this.completeWithEndpointMeta(ep, messages, {
                ...effectiveOptions,
                jsonMode: false,
              })
            : await this.completeMultimodalMeta(messages, {
                ...effectiveOptions,
                jsonMode: false,
              });
        }
        throw err;
      }
    };

    const first = await requestJson();
    try {
      return parseLooseJson<T>(first.content);
    } catch (err) {
      if (options.signal?.aborted || !(err instanceof SyntaxError)) {
        throw err;
      }
      // If truncated due to max_tokens, expand token budget slightly on retry so JSON closes cleanly
      const retryOverrides: LlmCompletionOptions =
        first.finishReason === "length"
          ? {
              maxTokens: Math.min(2400, Math.round((options.maxTokens ?? 1600) * 1.35)),
            }
          : {};
      // Never retry the exact same endpoint that just failed when a distinct second endpoint exists
      const otherEndpoint = this.getOrderedEndpoints({ tier: options.tier }).find(
        (candidate) => candidate !== first.endpoint
      );
      const retryRes = otherEndpoint
        ? await requestJson(otherEndpoint, retryOverrides)
        : await requestJson(first.endpoint, retryOverrides);
      return parseLooseJson<T>(retryRes.content);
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
