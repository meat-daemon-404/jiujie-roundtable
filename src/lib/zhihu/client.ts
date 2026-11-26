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

const searchCache = new LruTtlCache<ZhihuSearchData>(200, 30 * 60 * 1000);
const hotListCache = new LruTtlCache<HotListData>(10, 60 * 60 * 1000);
const answersCache = new LruTtlCache<QuestionAnswersData>(100, 30 * 60 * 1000);
const recommendCache = new LruTtlCache<QuestionRecommendationData>(100, 30 * 60 * 1000);

// Global QPS pacer: Zhihu Open Platform enforces strict per-second QPS (~1-2 req/s)
// and returns 30001 on burst concurrency.
let lastZhihuRequestAt = 0;
const MIN_REQUEST_INTERVAL_MS = 650;

async function waitForZhihuSlot(): Promise<void> {
  const now = Date.now();
  const waitMs = Math.max(0, lastZhihuRequestAt + MIN_REQUEST_INTERVAL_MS - now);
  lastZhihuRequestAt = now + waitMs;
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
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
      throw new ZhihuApiError("ZHIHU_ACCESS_SECRET is not configured on the server", 20001, 500, false);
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
    attempt: number = 0
  ): Promise<T> {
    const url = new URL(path, ZHIHU_BASE_URL);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== "") {
          url.searchParams.set(k, String(v));
        }
      }
    }

    await waitForZhihuSlot();

    const resp = await this.fetchImpl(url.toString(), {
      method: "GET",
      headers: this.buildHeaders(),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    if (!resp.ok) {
      throw new ZhihuApiError(`Zhihu HTTP error ${resp.status}`, resp.status, resp.status, resp.status === 429);
    }

    const payload = (await resp.json()) as ZhihuApiResponse<T>;
    if (payload.Code === 30001 && attempt < 1) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return this.getJson<T>(path, params, attempt + 1);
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

  async zhihuSearch(query: string, count: number = 10): Promise<ZhihuSearchData> {
    const normalizedQuery = query.trim();
    const clampedCount = Math.min(Math.max(1, count), 10);
    const cacheKey = `${normalizedQuery}::${clampedCount}`;
    const cached = searchCache.get(cacheKey);
    if (cached) return cached;

    const data = await this.getJson<ZhihuSearchData>("/api/v1/content/zhihu_search", {
      Query: normalizedQuery,
      Count: clampedCount,
    });
    searchCache.set(cacheKey, data);
    return data;
  }

  async getHotList(limit: number = 30): Promise<HotListData> {
    const clampedLimit = Math.min(Math.max(1, limit), 30);
    const cacheKey = `hot::${clampedLimit}`;
    const cached = hotListCache.get(cacheKey);
    if (cached) return cached;

    const data = await this.getJson<HotListData>("/api/v1/content/hot_list", {
      Limit: clampedLimit,
    });
    hotListCache.set(cacheKey, data);
    return data;
  }

  async getQuestionAnswers(
    questionUrl: string,
    offset: number = 0,
    limit: number = 20
  ): Promise<QuestionAnswersData> {
    const clampedLimit = Math.min(Math.max(1, limit), 50);
    const cacheKey = `${questionUrl}::${offset}::${clampedLimit}`;
    const cached = answersCache.get(cacheKey);
    if (cached) return cached;

    const data = await this.getJson<QuestionAnswersData>("/api/v1/content/question_answers", {
      QuestionUrl: questionUrl,
      Offset: Math.max(0, offset),
      Limit: clampedLimit,
    });
    answersCache.set(cacheKey, data);
    return data;
  }

  async recommendQuestions(query?: string, count: number = 5): Promise<QuestionRecommendationData> {
    const clampedCount = Math.min(Math.max(1, count), 20);
    const trimmed = query?.trim();
    const cacheKey = `${trimmed ?? "__profile__"}::${clampedCount}`;
    const cached = recommendCache.get(cacheKey);
    if (cached) return cached;

    const data = await this.getJson<QuestionRecommendationData>("/api/v1/user/question_recommendations", {
      Query: trimmed,
      Count: clampedCount,
    });
    recommendCache.set(cacheKey, data);
    return data;
  }

  async getQuota(apiIds?: QuotaApiId[]): Promise<QuotaItem[]> {
    return this.getJson<QuotaItem[]>("/api/v1/quota", {
      APIIDs: apiIds?.join(","),
    });
  }

  async askZhida(model: ZhidaModel, messages: ZhidaMessage[]): Promise<ZhidaChatResponse> {
    const url = new URL("/v1/chat/completions", ZHIHU_BASE_URL);
    const resp = await this.fetchImpl(url.toString(), {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({ model, messages, stream: false }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });

    if (!resp.ok) {
      throw new ZhihuApiError(`Zhida HTTP error ${resp.status}`, resp.status, resp.status, resp.status === 429);
    }

    return (await resp.json()) as ZhidaChatResponse;
  }
}

export function createZhihuClient(): ZhihuClient {
  return new ZhihuClient();
}

export function getZhihuCacheStats() {
  return {
    searchEntries: searchCache.size,
    hotListEntries: hotListCache.size,
    answersEntries: answersCache.size,
    recommendEntries: recommendCache.size,
  };
}
