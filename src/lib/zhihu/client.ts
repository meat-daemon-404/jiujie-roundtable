import {
  getEdgeStoreNamespaceSize,
  loadWithEdgeStore,
  resetEdgeStoreForTest,
} from "@/lib/cache/edge-store";
import { getActiveRuntimeContext, getRuntimeEnv, type RuntimeContext } from "@/server/runtime";
import type {
  HotListData,
  QuestionAnswersData,
  QuestionRecommendationData,
  QuotaApiId,
  QuotaItem,
  ZhidaChatResponse,
  ZhidaMessage,
  ZhidaModel,
  ZhihuApiResponse,
  ZhihuSearchData,
} from "./types";

const ZHIHU_BASE_URL = "https://developer.zhihu.com";

export class ZhihuApiError extends Error {
  constructor(
    message: string,
    public readonly code: number,
    public readonly httpStatus: number,
    public readonly isRateLimited: boolean = code === 30001 || httpStatus === 429
  ) {
    super(message);
    this.name = "ZhihuApiError";
  }
}

export interface ZhihuClientOptions {
  accessSecret?: string;
  fetchImpl?: typeof fetch;
  rt?: RuntimeContext;
}

interface ZhihuGlobalState {
  lastZhihuRequestAt: number;
}

const globalForZhihu = globalThis as unknown as {
  __jiujieZhihuClientState?: ZhihuGlobalState;
};

function getZhihuState(): ZhihuGlobalState {
  if (!globalForZhihu.__jiujieZhihuClientState) {
    globalForZhihu.__jiujieZhihuClientState = {
      lastZhihuRequestAt: 0,
    };
  }
  return globalForZhihu.__jiujieZhihuClientState;
}

const EMPTY_SEARCH_TTL_MS = 2 * 60 * 1000;
const SEARCH_FRESH_TTL_MS = 30 * 60 * 1000;
const HOT_LIST_FRESH_TTL_MS = 60 * 60 * 1000;
const ANSWERS_FRESH_TTL_MS = 30 * 60 * 1000;
const RECOMMEND_FRESH_TTL_MS = 30 * 60 * 1000;
const ZHIDA_FRESH_TTL_MS = 30 * 60 * 1000;
const ERROR_STALE_SHADOW_MS = 24 * 60 * 60 * 1000;

const MIN_REQUEST_INTERVAL_MS = 650;
const MAX_PACER_WAIT_MS = 8_000;

const NS_SEARCH = "zhihu_search";
const NS_HOT_LIST = "zhihu_hot_list";
const NS_ANSWERS = "zhihu_answers";
const NS_RECOMMEND = "zhihu_rec";
const NS_ZHIDA = "zhihu_zhida";

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException("The operation was aborted.", "AbortError");
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return signal?.aborted ? Promise.reject(createAbortError(signal)) : Promise.resolve();
  }
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function jitteredRetryBackoffMs(): number {
  return 800 + Math.floor(Math.random() * 600);
}

function buildZhihuSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

async function waitForZhihuSlot(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw createAbortError(signal);
  }
  const state = getZhihuState();
  const now = Date.now();
  const waitMs = Math.max(0, state.lastZhihuRequestAt + MIN_REQUEST_INTERVAL_MS - now);
  if (waitMs > MAX_PACER_WAIT_MS) {
    throw new ZhihuApiError("Zhihu QPS queue saturated, failing fast to fallback", 30001, 429, true);
  }
  state.lastZhihuRequestAt = now + waitMs;
  if (waitMs > 0) {
    await sleepAbortable(waitMs, signal);
  }
}

function pushBackPacer(backoffMs: number): void {
  const state = getZhihuState();
  const now = Date.now();
  state.lastZhihuRequestAt = Math.min(
    Math.max(state.lastZhihuRequestAt, now + backoffMs),
    now + MAX_PACER_WAIT_MS - MIN_REQUEST_INTERVAL_MS
  );
}

function normalizeZhihuUrl(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.replace(/^http:\/\/((?:[a-z0-9-]+\.)?zhihu\.com(?:\/|\?|#|$))/i, "https://$1");
}

function normalizeItemsUrls<T extends { Items?: Array<{ Url: string }> }>(data: T): T {
  if (!data || !Array.isArray(data.Items)) return data;
  return {
    ...data,
    Items: data.Items.map((item) =>
      item && typeof item.Url === "string"
        ? { ...item, Url: normalizeZhihuUrl(item.Url) }
        : item
    ),
  };
}

async function parseJsonSafely<T>(resp: Response, label: string): Promise<T> {
  const text = await resp.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as T | null;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("empty or non-object payload");
    }
    return parsed;
  } catch {
    throw new ZhihuApiError(
      `${label} returned invalid JSON (HTTP ${resp.status})`,
      resp.status || 502,
      resp.status || 502,
      false
    );
  }
}

export class ZhihuClient {
  private readonly accessSecret: string;
  private readonly fetchImpl: typeof fetch;
  private readonly rt?: RuntimeContext;

  constructor(options: ZhihuClientOptions = {}) {
    this.rt = options.rt ?? getActiveRuntimeContext();
    this.accessSecret =
      options.accessSecret ?? getRuntimeEnv("ZHIHU_ACCESS_SECRET", this.rt) ?? "";
    this.fetchImpl =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  get isConfigured(): boolean {
    return this.accessSecret.trim().length > 0;
  }

  private buildHeaders(): Record<string, string> {
    if (!this.isConfigured) {
      throw new ZhihuApiError("Zhihu Open Platform credentials unavailable", 20001, 500, false);
    }
    return {
      Authorization: `Bearer ${this.accessSecret}`,
      "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
      "Content-Type": "application/json",
    };
  }

  private async getJson<T>(
    path: string,
    params?: Record<string, string | number | undefined>,
    attempt: number = 0,
    signal?: AbortSignal
  ): Promise<T> {
    const url = new URL(path, ZHIHU_BASE_URL);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== "") {
          url.searchParams.set(k, String(v));
        }
      }
    }

    await waitForZhihuSlot(signal);

    const fetchFn = this.fetchImpl;
    const resp = await fetchFn(url.toString(), {
      method: "GET",
      headers: this.buildHeaders(),
      signal: buildZhihuSignal(signal, 10_000),
      cache: "no-store",
    });

    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      if (resp.status === 429 && attempt < 1) {
        const backoff = jitteredRetryBackoffMs();
        pushBackPacer(backoff);
        await sleepAbortable(backoff, signal);
        return this.getJson<T>(path, params, attempt + 1, signal);
      }
      throw new ZhihuApiError(`Zhihu HTTP error ${resp.status}`, resp.status, resp.status, resp.status === 429);
    }

    const payload = await parseJsonSafely<ZhihuApiResponse<T>>(resp, path);
    if (payload.Code === 30001 && attempt < 1) {
      const backoff = jitteredRetryBackoffMs();
      pushBackPacer(backoff);
      await sleepAbortable(backoff, signal);
      return this.getJson<T>(path, params, attempt + 1, signal);
    }

    if (payload.Code !== 0) {
      throw new ZhihuApiError(
        payload.Message || `Zhihu API error code ${payload.Code}`,
        payload.Code,
        resp.status,
        payload.Code === 30001
      );
    }

    return payload.Data;
  }

  async zhihuSearch(query: string, count: number = 10, signal?: AbortSignal): Promise<ZhihuSearchData> {
    const normalizedQuery = query.trim();
    const clampedCount = Math.min(Math.max(1, count), 10);
    const cacheKey = `${normalizedQuery}::${clampedCount}`;

    const { value } = await loadWithEdgeStore<ZhihuSearchData>(
      {
        namespace: NS_SEARCH,
        key: cacheKey,
        freshTtlMs: SEARCH_FRESH_TTL_MS,
        errorStaleTtlMs: ERROR_STALE_SHADOW_MS,
        useKv: true,
        callerSignal: signal,
        rt: this.rt,
        shouldCache: (data) => Boolean(data && typeof data === "object"),
        resolveTtlMs: (data) =>
          Array.isArray(data?.Items) && data.Items.length > 0
            ? SEARCH_FRESH_TTL_MS
            : EMPTY_SEARCH_TTL_MS,
      },
      async (sharedSignal) => {
        const rawData = await this.getJson<ZhihuSearchData>(
          "/api/v1/content/zhihu_search",
          {
            Query: normalizedQuery,
            Count: clampedCount,
          },
          0,
          sharedSignal
        );
        return normalizeItemsUrls(rawData);
      }
    );
    return value;
  }

  async getHotList(limit: number = 30, signal?: AbortSignal): Promise<HotListData> {
    const clampedLimit = Math.min(Math.max(1, limit), 30);
    const cacheKey = `hot::${clampedLimit}`;

    const { value } = await loadWithEdgeStore<HotListData>(
      {
        namespace: NS_HOT_LIST,
        key: cacheKey,
        freshTtlMs: HOT_LIST_FRESH_TTL_MS,
        errorStaleTtlMs: ERROR_STALE_SHADOW_MS,
        useKv: true,
        l1MaxEntries: 10,
        callerSignal: signal,
        rt: this.rt,
        shouldCache: (data) => Array.isArray(data?.Items) && data.Items.length > 0,
      },
      async (sharedSignal) => {
        const rawData = await this.getJson<HotListData>(
          "/api/v1/content/hot_list",
          { Limit: clampedLimit },
          0,
          sharedSignal
        );
        return normalizeItemsUrls(rawData);
      }
    );
    return value;
  }

  async getQuestionAnswers(
    questionUrl: string,
    offset: number = 0,
    limit: number = 20,
    signal?: AbortSignal
  ): Promise<QuestionAnswersData> {
    const clampedOffset = Math.max(0, Math.floor(offset));
    const clampedLimit = Math.min(Math.max(1, limit), 50);
    const cacheKey = `${questionUrl}::${clampedOffset}::${clampedLimit}`;

    const { value } = await loadWithEdgeStore<QuestionAnswersData>(
      {
        namespace: NS_ANSWERS,
        key: cacheKey,
        freshTtlMs: ANSWERS_FRESH_TTL_MS,
        errorStaleTtlMs: ERROR_STALE_SHADOW_MS,
        useKv: true,
        l1MaxEntries: 100,
        callerSignal: signal,
        rt: this.rt,
        shouldCache: (data) => Boolean(data && typeof data === "object"),
        resolveTtlMs: (data) =>
          Array.isArray(data?.Items) && data.Items.length > 0
            ? ANSWERS_FRESH_TTL_MS
            : EMPTY_SEARCH_TTL_MS,
      },
      async (sharedSignal) => {
        const rawData = await this.getJson<QuestionAnswersData>(
          "/api/v1/content/question_answers",
          {
            QuestionUrl: questionUrl,
            Offset: clampedOffset,
            Limit: clampedLimit,
          },
          0,
          sharedSignal
        );
        return normalizeItemsUrls(rawData);
      }
    );
    return value;
  }

  async recommendQuestions(
    query?: string,
    count: number = 5,
    signal?: AbortSignal
  ): Promise<QuestionRecommendationData> {
    const clampedCount = Math.min(Math.max(1, count), 20);
    const trimmed = (query || "").trim();
    const cacheKey = `${trimmed || "__profile__"}::${clampedCount}`;

    const { value } = await loadWithEdgeStore<QuestionRecommendationData>(
      {
        namespace: NS_RECOMMEND,
        key: cacheKey,
        freshTtlMs: RECOMMEND_FRESH_TTL_MS,
        errorStaleTtlMs: ERROR_STALE_SHADOW_MS,
        useKv: true,
        l1MaxEntries: 100,
        callerSignal: signal,
        rt: this.rt,
        shouldCache: (data) => Array.isArray(data?.Items) && data.Items.length > 0,
      },
      async (sharedSignal) => {
        const rawData = await this.getJson<QuestionRecommendationData>(
          "/api/v1/user/question_recommendations",
          {
            Query: trimmed || undefined,
            Count: clampedCount,
          },
          0,
          sharedSignal
        );
        return normalizeItemsUrls(rawData);
      }
    );
    return value;
  }

  async getQuota(apiIds?: QuotaApiId[], signal?: AbortSignal): Promise<QuotaItem[]> {
    return this.getJson<QuotaItem[]>(
      "/api/v1/quota",
      { APIIDs: apiIds?.join(",") },
      0,
      signal
    );
  }

  async askZhida(
    model: ZhidaModel,
    messages: ZhidaMessage[],
    signal?: AbortSignal
  ): Promise<ZhidaChatResponse> {
    const cacheKey = `${model}::${messages.map((m) => `${m.role}:${m.content.trim()}`).join("|")}`;

    const { value } = await loadWithEdgeStore<ZhidaChatResponse>(
      {
        namespace: NS_ZHIDA,
        key: cacheKey,
        freshTtlMs: ZHIDA_FRESH_TTL_MS,
        errorStaleTtlMs: ERROR_STALE_SHADOW_MS,
        useKv: true,
        l1MaxEntries: 80,
        callerSignal: signal,
        rt: this.rt,
        shouldCache: (data) => Boolean(data?.choices?.[0]?.message?.content?.trim()),
      },
      async (sharedSignal) => {
        await waitForZhihuSlot(sharedSignal);
        const url = new URL("/v1/chat/completions", ZHIHU_BASE_URL);
        const fetchFn = this.fetchImpl;
        const resp = await fetchFn(url.toString(), {
          method: "POST",
          headers: this.buildHeaders(),
          body: JSON.stringify({ model, messages, stream: false }),
          signal: buildZhihuSignal(sharedSignal, 15_000),
          cache: "no-store",
        });

        if (!resp.ok) {
          await resp.body?.cancel().catch(() => {});
          if (resp.status === 429) {
            pushBackPacer(jitteredRetryBackoffMs());
          }
          throw new ZhihuApiError(
            `Zhida HTTP error ${resp.status}`,
            resp.status,
            resp.status,
            resp.status === 429
          );
        }

        return parseJsonSafely<ZhidaChatResponse>(resp, "zhida");
      }
    );
    return value;
  }
}

export function createZhihuClient(rt?: RuntimeContext): ZhihuClient {
  return new ZhihuClient({ rt });
}

export function getZhihuCacheStats() {
  return {
    searchEntries: getEdgeStoreNamespaceSize(NS_SEARCH),
    hotListEntries: getEdgeStoreNamespaceSize(NS_HOT_LIST),
    answersEntries: getEdgeStoreNamespaceSize(NS_ANSWERS),
    recommendEntries: getEdgeStoreNamespaceSize(NS_RECOMMEND),
    zhidaEntries: getEdgeStoreNamespaceSize(NS_ZHIDA),
  };
}

export function resetZhihuClientStateForTests(): void {
  resetEdgeStoreForTest();
  const state = getZhihuState();
  state.lastZhihuRequestAt = 0;
}
