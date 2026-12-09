import { edgeCacheGetValue, edgeCachePutValue } from "@/lib/cache/edge-cache";
import { LruTtlCache } from "@/lib/cache/lru";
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
}

interface ZhihuGlobalState {
  searchCache: LruTtlCache<ZhihuSearchData>;
  hotListCache: LruTtlCache<HotListData>;
  answersCache: LruTtlCache<QuestionAnswersData>;
  recommendCache: LruTtlCache<QuestionRecommendationData>;
  zhidaCache: LruTtlCache<ZhidaChatResponse>;
  inFlightRequests: Map<string, Promise<unknown>>;
  lastZhihuRequestAt: number;
}

const globalForZhihu = globalThis as unknown as {
  __jiujieZhihuClientState?: ZhihuGlobalState;
};

function getZhihuState(): ZhihuGlobalState {
  if (!globalForZhihu.__jiujieZhihuClientState) {
    globalForZhihu.__jiujieZhihuClientState = {
      searchCache: new LruTtlCache<ZhihuSearchData>(200, 30 * 60 * 1000),
      hotListCache: new LruTtlCache<HotListData>(10, 60 * 60 * 1000),
      answersCache: new LruTtlCache<QuestionAnswersData>(100, 30 * 60 * 1000),
      recommendCache: new LruTtlCache<QuestionRecommendationData>(100, 30 * 60 * 1000),
      zhidaCache: new LruTtlCache<ZhidaChatResponse>(80, 30 * 60 * 1000),
      inFlightRequests: new Map<string, Promise<unknown>>(),
      lastZhihuRequestAt: 0,
    };
  }
  return globalForZhihu.__jiujieZhihuClientState;
}

const EMPTY_SEARCH_TTL_MS = 2 * 60 * 1000;
const EDGE_SEARCH_TTL_SEC = 30 * 60;
const EDGE_EMPTY_TTL_SEC = 2 * 60;
const EDGE_HOT_LIST_TTL_SEC = 60 * 60;
const EDGE_ANSWERS_TTL_SEC = 30 * 60;
const EDGE_ZHIDA_TTL_SEC = 30 * 60;
const MIN_REQUEST_INTERVAL_MS = 650;
const MAX_PACER_WAIT_MS = 8_000;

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

function runSingleflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const { inFlightRequests } = getZhihuState();
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = fn().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export class ZhihuClient {
  private readonly accessSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ZhihuClientOptions = {}) {
    this.accessSecret = options.accessSecret ?? process.env.ZHIHU_ACCESS_SECRET ?? "";
    this.fetchImpl = options.fetchImpl ?? fetch;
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

    const resp = await this.fetchImpl(url.toString(), {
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
    const { searchCache } = getZhihuState();
    const normalizedQuery = query.trim();
    const clampedCount = Math.min(Math.max(1, count), 10);
    const cacheKey = `${normalizedQuery}::${clampedCount}`;
    const cached = searchCache.get(cacheKey);
    if (cached) return cached;

    return runSingleflight(`search:${cacheKey}`, async () => {
      const edgeHit = await edgeCacheGetValue<ZhihuSearchData>("zhihu_search", cacheKey);
      if (edgeHit) {
        searchCache.set(cacheKey, edgeHit);
        return edgeHit;
      }

      const rawData = await this.getJson<ZhihuSearchData>(
        "/api/v1/content/zhihu_search",
        {
          Query: normalizedQuery,
          Count: clampedCount,
        },
        0,
        signal
      );
      const data = normalizeItemsUrls(rawData);
      if (Array.isArray(data?.Items) && data.Items.length > 0) {
        searchCache.set(cacheKey, data);
        edgeCachePutValue("zhihu_search", cacheKey, data, EDGE_SEARCH_TTL_SEC);
      } else if (data && typeof data === "object") {
        // Short 2-min negative cache prevents repeated quota burn on genuinely empty queries
        searchCache.set(cacheKey, data, EMPTY_SEARCH_TTL_MS);
        edgeCachePutValue("zhihu_search", cacheKey, data, EDGE_EMPTY_TTL_SEC);
      }
      return data;
    });
  }

  async getHotList(limit: number = 30, signal?: AbortSignal): Promise<HotListData> {
    const { hotListCache } = getZhihuState();
    const clampedLimit = Math.min(Math.max(1, limit), 30);
    const cacheKey = `hot::${clampedLimit}`;
    const cached = hotListCache.get(cacheKey);
    if (cached) return cached;

    return runSingleflight(`hot:${cacheKey}`, async () => {
      const edgeHit = await edgeCacheGetValue<HotListData>("zhihu_hot_list", cacheKey);
      if (edgeHit) {
        hotListCache.set(cacheKey, edgeHit);
        return edgeHit;
      }

      const rawData = await this.getJson<HotListData>(
        "/api/v1/content/hot_list",
        { Limit: clampedLimit },
        0,
        signal
      );
      const data = normalizeItemsUrls(rawData);
      if (Array.isArray(data?.Items) && data.Items.length > 0) {
        hotListCache.set(cacheKey, data);
        edgeCachePutValue("zhihu_hot_list", cacheKey, data, EDGE_HOT_LIST_TTL_SEC);
      }
      return data;
    });
  }

  async getQuestionAnswers(
    questionUrl: string,
    offset: number = 0,
    limit: number = 20,
    signal?: AbortSignal
  ): Promise<QuestionAnswersData> {
    const { answersCache } = getZhihuState();
    const clampedOffset = Math.max(0, Math.floor(offset));
    const clampedLimit = Math.min(Math.max(1, limit), 50);
    const cacheKey = `${questionUrl}::${clampedOffset}::${clampedLimit}`;
    const cached = answersCache.get(cacheKey);
    if (cached) return cached;

    return runSingleflight(`answers:${cacheKey}`, async () => {
      const edgeHit = await edgeCacheGetValue<QuestionAnswersData>("zhihu_answers", cacheKey);
      if (edgeHit) {
        answersCache.set(cacheKey, edgeHit);
        return edgeHit;
      }

      const rawData = await this.getJson<QuestionAnswersData>(
        "/api/v1/content/question_answers",
        {
          QuestionUrl: questionUrl,
          Offset: clampedOffset,
          Limit: clampedLimit,
        },
        0,
        signal
      );
      const data = normalizeItemsUrls(rawData);
      if (Array.isArray(data?.Items) && data.Items.length > 0) {
        answersCache.set(cacheKey, data);
        edgeCachePutValue("zhihu_answers", cacheKey, data, EDGE_ANSWERS_TTL_SEC);
      } else if (data && typeof data === "object") {
        // Short 2-min negative cache prevents /analyze + /convene from double-burning quota on 0-answer questions
        answersCache.set(cacheKey, data, EMPTY_SEARCH_TTL_MS);
        edgeCachePutValue("zhihu_answers", cacheKey, data, EDGE_EMPTY_TTL_SEC);
      }
      return data;
    });
  }

  async recommendQuestions(
    query?: string,
    count: number = 5,
    signal?: AbortSignal
  ): Promise<QuestionRecommendationData> {
    const { recommendCache } = getZhihuState();
    const clampedCount = Math.min(Math.max(1, count), 20);
    const trimmed = (query || "").trim();
    const cacheKey = `${trimmed || "__profile__"}::${clampedCount}`;
    const cached = recommendCache.get(cacheKey);
    if (cached) return cached;

    return runSingleflight(`rec:${cacheKey}`, async () => {
      const edgeHit = await edgeCacheGetValue<QuestionRecommendationData>("zhihu_rec", cacheKey);
      if (edgeHit) {
        recommendCache.set(cacheKey, edgeHit);
        return edgeHit;
      }

      const rawData = await this.getJson<QuestionRecommendationData>(
        "/api/v1/user/question_recommendations",
        {
          Query: trimmed || undefined,
          Count: clampedCount,
        },
        0,
        signal
      );
      const data = normalizeItemsUrls(rawData);
      if (Array.isArray(data?.Items) && data.Items.length > 0) {
        recommendCache.set(cacheKey, data);
        edgeCachePutValue("zhihu_rec", cacheKey, data, EDGE_SEARCH_TTL_SEC);
      }
      return data;
    });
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
    const { zhidaCache } = getZhihuState();
    const cacheKey = `${model}::${messages.map((m) => `${m.role}:${m.content.trim()}`).join("|")}`;
    const cached = zhidaCache.get(cacheKey);
    if (cached) return cached;

    return runSingleflight(`zhida:${cacheKey}`, async () => {
      const edgeHit = await edgeCacheGetValue<ZhidaChatResponse>("zhihu_zhida", cacheKey);
      if (edgeHit) {
        zhidaCache.set(cacheKey, edgeHit);
        return edgeHit;
      }

      await waitForZhihuSlot(signal);
      const url = new URL("/v1/chat/completions", ZHIHU_BASE_URL);
      const resp = await this.fetchImpl(url.toString(), {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify({ model, messages, stream: false }),
        signal: buildZhihuSignal(signal, 15_000),
        cache: "no-store",
      });

      if (!resp.ok) {
        await resp.body?.cancel().catch(() => {});
        if (resp.status === 429) {
          pushBackPacer(jitteredRetryBackoffMs());
        }
        throw new ZhihuApiError(`Zhida HTTP error ${resp.status}`, resp.status, resp.status, resp.status === 429);
      }

      const data = await parseJsonSafely<ZhidaChatResponse>(resp, "zhida");
      if (data?.choices?.[0]?.message?.content?.trim()) {
        zhidaCache.set(cacheKey, data);
        edgeCachePutValue("zhihu_zhida", cacheKey, data, EDGE_ZHIDA_TTL_SEC);
      }
      return data;
    });
  }
}

export function createZhihuClient(): ZhihuClient {
  return new ZhihuClient();
}

export function getZhihuCacheStats() {
  const state = getZhihuState();
  return {
    searchEntries: state.searchCache.size,
    hotListEntries: state.hotListCache.size,
    answersEntries: state.answersCache.size,
    recommendEntries: state.recommendCache.size,
    zhidaEntries: state.zhidaCache.size,
  };
}

export function resetZhihuClientStateForTests(): void {
  const state = getZhihuState();
  state.searchCache.clear();
  state.hotListCache.clear();
  state.answersCache.clear();
  state.recommendCache.clear();
  state.zhidaCache.clear();
  state.inFlightRequests.clear();
  state.lastZhihuRequestAt = 0;
}
