import { getActiveRuntimeContext, getRuntimeEnv, type RuntimeContext } from "@/server/runtime";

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
  /** Optional TTFT budget (ms) before aborting primary stream and failing over to fallback. Defaults to client setting (8000ms). Set 0 to disable. */
  streamTtftFailoverMs?: number;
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
  model?: string;
  mainModel?: string;
  fastModel?: string;
  visionModel?: string;
}

interface NormalizedEndpointConfig {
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
  /** Default TTFT budget (ms) for streamComplete primary->fallback failover (default 8000ms). */
  streamTtftFailoverMs?: number;
  /** Optional RuntimeContext for Cloudflare Workers env bindings. */
  rt?: RuntimeContext;
}

interface EndpointCircuitRecord {
  failures: number;
  openUntil: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;
const DEFAULT_STREAM_TTFT_FAILOVER_MS = 8_000;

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

function isLikelyTextOnlyEndpoint(ep: NormalizedEndpointConfig, model: string): boolean {
  if (ep.visionModel && ep.visionModel.trim().length > 0) return false;
  return (
    /(?:^|\/\/)(?:api\.)?deepseek\.com\b/i.test(ep.baseUrl) &&
    /^deepseek-(?:chat|reasoner)$/i.test(model.trim())
  );
}

function normalizeEndpointConfig(ep: LlmEndpointConfig): NormalizedEndpointConfig {
  const mainModel = (ep.mainModel || ep.model || "deepseek-chat").trim();
  const fastModel = (ep.fastModel || ep.model || mainModel).trim();
  const visionModel = ep.visionModel?.trim() || undefined;
  return {
    baseUrl: ep.baseUrl.replace(/\/+$/, "").trim(),
    apiKey: ep.apiKey.trim(),
    mainModel,
    fastModel,
    ...(visionModel ? { visionModel } : {}),
  };
}

function isRetryableTransientError(err: unknown): { retryable: boolean; isRateLimit: boolean } {
  if (err instanceof DOMException && err.name === "TimeoutError") {
    return { retryable: false, isRateLimit: false };
  }
  if (err instanceof LlmClientError) {
    if (err.status === 429) {
      return { retryable: true, isRateLimit: true };
    }
    if (err.status >= 400 && err.status < 500 && err.status !== 408) {
      return { retryable: false, isRateLimit: false };
    }
    return { retryable: true, isRateLimit: false };
  }
  return { retryable: true, isRateLimit: false };
}

interface EndpointCompletionMeta {
  content: string;
  finishReason?: string;
  endpoint: NormalizedEndpointConfig;
}

/**
 * Server-only OpenAI-compatible dual-model LLM client (non-streaming + SSE streaming)
 * with per-endpoint circuit breaking, zero-double-billing sequential primary -> fallback
 * failover, 8s stream TTFT failover, and optional Cloudflare AI Gateway base URL support.
 */
export class LlmClient {
  private readonly primary: NormalizedEndpointConfig;
  private readonly fallback: NormalizedEndpointConfig | null;
  private readonly fetchImpl: typeof fetch;
  private readonly circuitMap: Map<string, EndpointCircuitRecord>;
  private readonly defaultStreamTtftFailoverMs: number;

  constructor(options: LlmClientOptions = {}) {
    const rt = options.rt ?? getActiveRuntimeContext();
    this.fetchImpl =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    const useSharedCircuit = options.sharedCircuitBreaker ?? options.fetchImpl === undefined;
    this.circuitMap = useSharedCircuit
      ? getGlobalCircuitMap()
      : new Map<string, EndpointCircuitRecord>();
    this.defaultStreamTtftFailoverMs =
      options.streamTtftFailoverMs ?? DEFAULT_STREAM_TTFT_FAILOVER_MS;

    const gatewayBase = (getRuntimeEnv("LLM_GATEWAY_BASE_URL", rt) || "").replace(/\/+$/, "").trim();
    const rawPrimaryBase = (
      gatewayBase ||
      getRuntimeEnv("LLM_BASE_URL", rt) ||
      "https://api.deepseek.com/v1"
    )
      .replace(/\/+$/, "")
      .trim();

    const primaryMain = (getRuntimeEnv("LLM_MODEL_MAIN", rt) || "deepseek-chat").trim();
    const primaryVision = (getRuntimeEnv("LLM_MODEL_VISION", rt) || "").trim() || undefined;
    this.primary = options.primary
      ? normalizeEndpointConfig(options.primary)
      : {
          baseUrl: rawPrimaryBase,
          apiKey: (getRuntimeEnv("LLM_API_KEY", rt) || "").trim(),
          mainModel: primaryMain,
          fastModel: (getRuntimeEnv("LLM_MODEL_FAST", rt) || primaryMain).trim(),
          ...(primaryVision ? { visionModel: primaryVision } : {}),
        };

    if (options.fallback !== undefined) {
      this.fallback = options.fallback ? normalizeEndpointConfig(options.fallback) : null;
    } else {
      const fbKey = (getRuntimeEnv("LLM_FALLBACK_API_KEY", rt) || "").trim();
      const fbBase = (getRuntimeEnv("LLM_FALLBACK_BASE_URL", rt) || "").replace(/\/+$/, "").trim();
      const fbLegacyModel = (getRuntimeEnv("LLM_FALLBACK_MODEL", rt) || "").trim();
      const fbMainModel = (
        getRuntimeEnv("LLM_FALLBACK_MODEL_MAIN", rt) ||
        fbLegacyModel ||
        this.primary.mainModel
      ).trim();
      const fbFastModel = (
        getRuntimeEnv("LLM_FALLBACK_MODEL_FAST", rt) ||
        fbLegacyModel ||
        fbMainModel
      ).trim();
      const fbVisionModel = (getRuntimeEnv("LLM_FALLBACK_MODEL_VISION", rt) || "").trim() || undefined;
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
    ep: NormalizedEndpointConfig,
    tier: "main" | "fast" | "vision" = "main",
    multimodal = false
  ): string {
    if ((tier === "vision" || multimodal) && ep.visionModel) {
      return ep.visionModel;
    }
    return tier === "fast" ? ep.fastModel : ep.mainModel;
  }

  private isCircuitOpen(ep: NormalizedEndpointConfig, now = Date.now()): boolean {
    const rec = this.circuitMap.get(ep.baseUrl);
    return Boolean(rec && rec.openUntil > now);
  }

  private recordEndpointSuccess(ep: NormalizedEndpointConfig): void {
    const rec = this.circuitMap.get(ep.baseUrl);
    if (rec && (rec.failures > 0 || rec.openUntil > 0)) {
      this.circuitMap.set(ep.baseUrl, { failures: 0, openUntil: 0 });
    }
  }

  private recordEndpointFailure(ep: NormalizedEndpointConfig, err: unknown): void {
    // Client-side 400 validation errors shouldn't trip endpoint health circuit breaker
    if (
      err instanceof LlmClientError &&
      err.status >= 400 &&
      err.status < 500 &&
      err.status !== 408 &&
      err.status !== 429
    ) {
      return;
    }
    const now = Date.now();
    const prev = this.circuitMap.get(ep.baseUrl) ?? { failures: 0, openUntil: 0 };
    const failures = prev.failures + 1;
    const openUntil =
      failures >= CIRCUIT_FAILURE_THRESHOLD ? now + CIRCUIT_OPEN_MS : prev.openUntil;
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
  }): NormalizedEndpointConfig[] {
    const list: NormalizedEndpointConfig[] = [];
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
    ep: NormalizedEndpointConfig,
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

    const fetchFn = this.fetchImpl;
    const resp = await fetchFn(`${ep.baseUrl}/chat/completions`, {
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

  /**
   * Zero-double-billing sequential endpoint execution with circuit breaker:
   * - Single endpoint: up to 1 retry on transient 5xx, up to 2 retries on 429.
   * - Dual endpoints: Pass 1 tries primary -> immediate failover to fallback on error (strictly 1 call when primary succeeds).
   *   If all endpoints failed with transient 5xx/429 in Pass 1, executes 1 retry per transient endpoint in Pass 2.
   */
  private async completeMultimodalMeta(
    messages: LlmMultimodalMessage[],
    options: LlmCompletionOptions = {}
  ): Promise<EndpointCompletionMeta> {
    const multimodal = hasImageContentParts(messages);
    const endpoints = this.getOrderedEndpoints({ multimodal, tier: options.tier });
    if (endpoints.length === 0) {
      throw new LlmClientError("LLM_API_KEY is not configured", 503);
    }

    if (endpoints.length === 1) {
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
          const { retryable, isRateLimit } = isRetryableTransientError(err);
          const maxForError = isRateLimit ? maxAttemptsPerEndpoint : 2;
          if (!retryable || attempt >= maxForError - 1) break;
          const backoffMs = isRateLimit ? 1100 * (attempt + 1) : 320;
          await this.sleepWithAbort(backoffMs, options.signal);
          if (options.signal?.aborted) {
            throw this.createAbortError(options.signal);
          }
        }
      }
      throw lastErr;
    }

    // Dual-endpoint path: Pass 1 tries each endpoint once (fast failover, zero double-billing);
    // Pass 2 retries endpoints that hit transient 5xx/429 once if Pass 1 failed across all endpoints.
    let lastErr: unknown;
    const retryCandidates: Array<{ ep: NormalizedEndpointConfig; isRateLimit: boolean }> = [];

    for (const ep of endpoints) {
      try {
        const res = await this.completeWithEndpointMeta(ep, messages, options);
        this.recordEndpointSuccess(ep);
        return res;
      } catch (err) {
        if (options.signal?.aborted) throw err;
        this.recordEndpointFailure(ep, err);
        lastErr = err;
        const { retryable, isRateLimit } = isRetryableTransientError(err);
        if (retryable) {
          retryCandidates.push({ ep, isRateLimit });
        }
      }
    }

    for (const candidate of retryCandidates) {
      const backoffMs = candidate.isRateLimit ? 1100 : 320;
      await this.sleepWithAbort(backoffMs, options.signal);
      if (options.signal?.aborted) {
        throw this.createAbortError(options.signal);
      }
      try {
        const res = await this.completeWithEndpointMeta(candidate.ep, messages, options);
        this.recordEndpointSuccess(candidate.ep);
        return res;
      } catch (err) {
        if (options.signal?.aborted) throw err;
        this.recordEndpointFailure(candidate.ep, err);
        lastErr = err;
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
    const ttftBudgetMs = options.streamTtftFailoverMs ?? this.defaultStreamTtftFailoverMs;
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

    for (let epIndex = 0; epIndex < endpoints.length; epIndex += 1) {
      const ep = endpoints[epIndex];
      const hasNextEndpoint = epIndex < endpoints.length - 1;
      const enableTtftFailover =
        hasNextEndpoint && ttftBudgetMs > 0 && ttftBudgetMs < streamTimeoutMs;

      for (let attempt = 0; attempt < maxAttemptsPerEndpoint; attempt++) {
        let yieldedAny = false;
        const ttftCtrl = enableTtftFailover ? new AbortController() : null;
        let ttftTimer: ReturnType<typeof setTimeout> | null = null;
        const clearTtftTimer = () => {
          if (ttftTimer !== null) {
            clearTimeout(ttftTimer);
            ttftTimer = null;
          }
        };

        try {
          if (ttftCtrl) {
            ttftTimer = setTimeout(() => {
              if (!yieldedAny) {
                ttftCtrl.abort(
                  new DOMException(
                    `LLM stream TTFT exceeded ${ttftBudgetMs}ms`,
                    "TimeoutError"
                  )
                );
              }
            }, ttftBudgetMs);
          }

          const fetchSignal = this.buildSignal(
            options.signal,
            streamTimeoutMs,
            ttftCtrl?.signal
          );

          const fetchFn = this.fetchImpl;
          const candidate = await fetchFn(`${ep.baseUrl}/chat/completions`, {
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
            signal: fetchSignal,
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

          const readNextChunk = (): Promise<ReadableStreamReadResult<Uint8Array>> => {
            if (!ttftCtrl || yieldedAny) {
              return reader.read();
            }
            if (ttftCtrl.signal.aborted) {
              return Promise.reject(this.createAbortError(ttftCtrl.signal));
            }
            return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
              const onAbort = () => {
                void reader.cancel().catch(() => {});
                reject(this.createAbortError(ttftCtrl.signal));
              };
              ttftCtrl.signal.addEventListener("abort", onAbort, { once: true });
              reader.read().then(
                (result) => {
                  ttftCtrl.signal.removeEventListener("abort", onAbort);
                  resolve(result);
                },
                (readErr) => {
                  ttftCtrl.signal.removeEventListener("abort", onAbort);
                  reject(readErr);
                }
              );
            });
          };

          try {
            let sawDone = false;
            while (true) {
              const { done, value } = await readNextChunk();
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
                      if (!yieldedAny) {
                        yieldedAny = true;
                        clearTtftTimer();
                      }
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
                  if (!yieldedAny) {
                    yieldedAny = true;
                    clearTtftTimer();
                  }
                  yield res.delta;
                }
              }
              if (sawDone) break;
            }
          } finally {
            clearTtftTimer();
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
          clearTtftTimer();
          if (yieldedAny || options.signal?.aborted) throw err;
          this.recordEndpointFailure(ep, err);
          lastErr = err;
          const { retryable, isRateLimit } = isRetryableTransientError(err);
          if (!retryable || attempt >= maxAttemptsPerEndpoint - 1) break;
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
    const invokeEndpointTracked = async (
      ep: NormalizedEndpointConfig,
      effectiveOptions: LlmCompletionOptions
    ): Promise<EndpointCompletionMeta> => {
      try {
        const res = await this.completeWithEndpointMeta(ep, messages, effectiveOptions);
        this.recordEndpointSuccess(ep);
        return res;
      } catch (err) {
        if (!effectiveOptions.signal?.aborted) {
          this.recordEndpointFailure(ep, err);
        }
        throw err;
      }
    };

    const requestJson = async (
      ep?: NormalizedEndpointConfig,
      overrideOptions?: LlmCompletionOptions
    ): Promise<EndpointCompletionMeta> => {
      const effectiveOptions = overrideOptions ? { ...options, ...overrideOptions } : options;
      try {
        return ep
          ? await invokeEndpointTracked(ep, { ...effectiveOptions, jsonMode: true })
          : await this.completeMultimodalMeta(messages, { ...effectiveOptions, jsonMode: true });
      } catch (err) {
        if (effectiveOptions.signal?.aborted) throw err;
        // Some OpenAI-compatible gateways reject response_format=json_object with HTTP 400; retry once in plain mode.
        if (err instanceof LlmClientError && err.status === 400) {
          return ep
            ? await invokeEndpointTracked(ep, { ...effectiveOptions, jsonMode: false })
            : await this.completeMultimodalMeta(messages, { ...effectiveOptions, jsonMode: false });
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
      const retryOverrides: LlmCompletionOptions =
        first.finishReason === "length"
          ? {
              maxTokens: Math.min(2400, Math.round((options.maxTokens ?? 1600) * 1.35)),
            }
          : {};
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

export function createLlmClient(rt?: RuntimeContext): LlmClient {
  return new LlmClient({ rt });
}
