import crypto from "node:crypto";
import { LruTtlCache } from "./lru";

const DEFAULT_EDGE_ORIGIN = "https://jiujie.scholarmatrix.cc.cd";
const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

interface CloudflareExecutionContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

interface CloudflareContextStore {
  ctx?: CloudflareExecutionContext;
}

interface EdgeCacheStorage {
  default?: Cache;
}

interface EdgeEnvelope<T> {
  v: 1;
  storedAt: number;
  freshUntil: number;
  staleUntil: number;
  value: T;
}

interface EdgeCacheGlobalState {
  l1Stores: Map<string, LruTtlCache<EdgeEnvelope<unknown>>>;
  inFlight: Map<string, Promise<unknown>>;
  revalidating: Set<string>;
}

const globalForEdgeCache = globalThis as unknown as {
  __jiujieEdgeCacheState?: EdgeCacheGlobalState;
};

function getEdgeState(): EdgeCacheGlobalState {
  if (!globalForEdgeCache.__jiujieEdgeCacheState) {
    globalForEdgeCache.__jiujieEdgeCacheState = {
      l1Stores: new Map(),
      inFlight: new Map(),
      revalidating: new Set(),
    };
  }
  return globalForEdgeCache.__jiujieEdgeCacheState;
}

function getL1Store(namespace: string, maxEntries = 160): LruTtlCache<EdgeEnvelope<unknown>> {
  const { l1Stores } = getEdgeState();
  let store = l1Stores.get(namespace);
  if (!store) {
    store = new LruTtlCache<EdgeEnvelope<unknown>>(maxEntries, 30 * 60 * 1000);
    l1Stores.set(namespace, store);
  }
  return store;
}

/**
 * Returns Cloudflare Workers' zone-scoped `caches.default` when running on the edge,
 * or `null` in Node.js / Vitest environments.
 */
export function getCloudflareEdgeCache(): Cache | null {
  try {
    const cs = (globalThis as unknown as { caches?: EdgeCacheStorage }).caches;
    return cs?.default ?? null;
  } catch {
    return null;
  }
}

/**
 * Schedules background work via OpenNext Cloudflare's AsyncLocalStorage `ctx.waitUntil`
 * when available, falling back cleanly to fire-and-forget in Node/local runtimes.
 */
export function waitUntilBackground(promise: Promise<unknown>): void {
  const safePromise = promise.catch(() => undefined);
  try {
    const cfCtx = (globalThis as unknown as Record<symbol, CloudflareContextStore | undefined>)[
      CLOUDFLARE_CONTEXT_SYMBOL
    ];
    if (typeof cfCtx?.ctx?.waitUntil === "function") {
      cfCtx.ctx.waitUntil(safePromise);
      return;
    }
  } catch {
    // Ignore context access issues outside Workers
  }
  void safePromise;
}

function parseValidOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname &&
      parsed.origin !== "null"
    ) {
      return parsed.origin.toLowerCase();
    }
  } catch {
    return null;
  }
  return null;
}

function isLocalHostname(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0";
  } catch {
    return true;
  }
}

/**
 * Resolves an active zone origin for Cloudflare `caches.default` synthetic GET keys.
 * Avoids non-zone `.internal` hostnames which can miss or be dropped at Cloudflare PoPs.
 */
export function resolveEdgeCacheOrigin(requestOrOrigin?: Request | string): string {
  if (requestOrOrigin) {
    const raw = typeof requestOrOrigin === "string" ? requestOrOrigin : requestOrOrigin.url;
    const reqOrigin = parseValidOrigin(raw);
    if (reqOrigin && !isLocalHostname(reqOrigin)) {
      return reqOrigin;
    }
  }
  for (const envCandidate of [
    process.env.APP_PUBLIC_ORIGIN,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    const parsed = parseValidOrigin(envCandidate);
    if (parsed && !isLocalHostname(parsed)) {
      return parsed;
    }
  }
  return DEFAULT_EDGE_ORIGIN;
}

export function hashCacheKey(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

export function buildEdgeCacheRequest(
  namespace: string,
  rawKey: string,
  origin?: string
): Request {
  const safeNs = namespace.replace(/[^a-zA-Z0-9_-]/g, "_");
  const digest = hashCacheKey(rawKey);
  const resolvedOrigin = resolveEdgeCacheOrigin(origin);
  return new Request(`${resolvedOrigin}/__edge_cache/v1/${safeNs}/${digest}`, {
    method: "GET",
  });
}

/**
 * In-isolate singleflight coalescer: deduplicates concurrent async work for identical keys.
 */
export function runEdgeSingleflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const { inFlight } = getEdgeState();
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });
  inFlight.set(key, promise);
  return promise;
}

export async function edgeCacheReadEnvelope<T>(
  namespace: string,
  rawKey: string,
  origin?: string
): Promise<EdgeEnvelope<T> | null> {
  const cache = getCloudflareEdgeCache();
  if (!cache) return null;
  try {
    const req = buildEdgeCacheRequest(namespace, rawKey, origin);
    const resp = await cache.match(req);
    if (!resp) return null;
    const parsed = (await resp.json()) as Partial<EdgeEnvelope<T>> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.v !== 1 ||
      typeof parsed.freshUntil !== "number" ||
      typeof parsed.staleUntil !== "number" ||
      !("value" in parsed)
    ) {
      return null;
    }
    return parsed as EdgeEnvelope<T>;
  } catch {
    return null;
  }
}

export function edgeCacheWriteEnvelope<T>(
  namespace: string,
  rawKey: string,
  envelope: EdgeEnvelope<T>,
  totalTtlSec: number,
  options?: { origin?: string; awaitWrite?: boolean }
): Promise<void> | void {
  const cache = getCloudflareEdgeCache();
  if (!cache || totalTtlSec <= 0) return;
  const req = buildEdgeCacheRequest(namespace, rawKey, options?.origin);
  const clampedSec = Math.max(1, Math.floor(totalTtlSec));
  const resp = new Response(JSON.stringify(envelope), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${clampedSec}, s-maxage=${clampedSec}`,
    },
  });
  const writePromise = cache.put(req, resp).catch(() => undefined);
  if (options?.awaitWrite) {
    return writePromise;
  }
  waitUntilBackground(writePromise);
}

export async function edgeCacheGetValue<T>(
  namespace: string,
  rawKey: string,
  origin?: string
): Promise<T | null> {
  const env = await edgeCacheReadEnvelope<T>(namespace, rawKey, origin);
  if (!env) return null;
  if (env.freshUntil <= Date.now()) return null;
  return env.value;
}

export function edgeCachePutValue<T>(
  namespace: string,
  rawKey: string,
  value: T,
  ttlSec: number,
  options?: { origin?: string; awaitWrite?: boolean }
): Promise<void> | void {
  const now = Date.now();
  const ttlMs = Math.max(1, Math.floor(ttlSec)) * 1000;
  return edgeCacheWriteEnvelope(
    namespace,
    rawKey,
    {
      v: 1,
      storedAt: now,
      freshUntil: now + ttlMs,
      staleUntil: now + ttlMs,
      value,
    },
    ttlSec,
    options
  );
}

export interface EdgeCachedLoadOptions<T> {
  namespace: string;
  key: string;
  freshTtlMs: number;
  staleTtlMs?: number;
  origin?: string;
  /** Set false when caller manages its own L1 cache (e.g., ZhihuClient or Vitest mocks). Default true. */
  useL1?: boolean;
  l1MaxEntries?: number;
  /** Return false to skip storing degraded/fallback/empty results. */
  shouldCache?: (value: T) => boolean;
  /** Optional override TTL (ms) per computed value (e.g., short negative cache). */
  resolveTtlMs?: (value: T) => number;
  /** Serve stale L1/L2 value if loader throws. Default true. */
  staleIfError?: boolean;
}

export interface EdgeCachedLoadResult<T> {
  value: T;
  cacheStatus: "HIT_L1" | "HIT_L2" | "STALE_L1" | "STALE_L2" | "STALE_ERROR" | "MISS";
}

/**
 * Unified L1 (isolate LRU) + L2 (Cloudflare `caches.default`) + Singleflight + SWR + stale-if-error loader.
 */
export async function loadWithEdgeCache<T>(
  options: EdgeCachedLoadOptions<T>,
  loader: () => Promise<T>
): Promise<EdgeCachedLoadResult<T>> {
  const {
    namespace,
    key,
    freshTtlMs,
    staleTtlMs = 0,
    origin,
    useL1 = true,
    l1MaxEntries = 160,
    shouldCache = () => true,
    resolveTtlMs,
    staleIfError = true,
  } = options;

  const now = Date.now();
  const l1 = useL1 ? getL1Store(namespace, l1MaxEntries) : null;
  const sfKey = `${namespace}::${key}`;

  const persist = (value: T): void => {
    if (!shouldCache(value)) return;
    const effectiveFreshMs = Math.max(1_000, resolveTtlMs ? resolveTtlMs(value) : freshTtlMs);
    const effectiveStaleMs = Math.max(0, staleTtlMs);
    const ts = Date.now();
    const totalMs = effectiveFreshMs + effectiveStaleMs;
    const envelope: EdgeEnvelope<T> = {
      v: 1,
      storedAt: ts,
      freshUntil: ts + effectiveFreshMs,
      staleUntil: ts + totalMs,
      value,
    };
    if (l1) {
      l1.set(key, envelope, totalMs, ts);
    }
    edgeCacheWriteEnvelope(namespace, key, envelope, Math.ceil(totalMs / 1000), { origin });
  };

  const triggerBackgroundRevalidate = (): void => {
    const { revalidating } = getEdgeState();
    if (revalidating.has(sfKey)) return;
    revalidating.add(sfKey);
    waitUntilBackground(
      runEdgeSingleflight(sfKey, async () => {
        const fresh = await loader();
        persist(fresh);
        return fresh;
      }).finally(() => {
        revalidating.delete(sfKey);
      })
    );
  };

  let staleFallback: EdgeEnvelope<T> | null = null;

  // 1. L1 RAM lookup
  if (l1) {
    const hit = l1.get(key, now) as EdgeEnvelope<T> | undefined;
    if (hit) {
      if (hit.freshUntil > now) {
        return { value: hit.value, cacheStatus: "HIT_L1" };
      }
      if (hit.staleUntil > now) {
        triggerBackgroundRevalidate();
        return { value: hit.value, cacheStatus: "STALE_L1" };
      }
    }
  }

  // 2. L2 Cloudflare caches.default lookup
  const l2Hit = await edgeCacheReadEnvelope<T>(namespace, key, origin);
  if (l2Hit) {
    if (l2Hit.freshUntil > now) {
      if (l1) {
        const remainingMs = Math.max(1_000, l2Hit.staleUntil - now);
        l1.set(key, l2Hit, remainingMs, now);
      }
      return { value: l2Hit.value, cacheStatus: "HIT_L2" };
    }
    if (l2Hit.staleUntil > now) {
      if (l1) {
        const remainingMs = Math.max(1_000, l2Hit.staleUntil - now);
        l1.set(key, l2Hit, remainingMs, now);
      }
      staleFallback = l2Hit;
      triggerBackgroundRevalidate();
      return { value: l2Hit.value, cacheStatus: "STALE_L2" };
    }
    if (staleIfError) {
      staleFallback = l2Hit;
    }
  }

  // 3. Singleflight miss load
  try {
    const value = await runEdgeSingleflight(sfKey, async () => {
      const fresh = await loader();
      persist(fresh);
      return fresh;
    });
    return { value, cacheStatus: "MISS" };
  } catch (err) {
    if (staleIfError && staleFallback) {
      return { value: staleFallback.value, cacheStatus: "STALE_ERROR" };
    }
    throw err;
  }
}

export function resetEdgeCacheForTests(): void {
  const state = getEdgeState();
  state.l1Stores.clear();
  state.inFlight.clear();
  state.revalidating.clear();
}
