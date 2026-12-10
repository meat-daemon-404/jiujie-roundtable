import { getRuntimeEnv, type RuntimeContext } from "@/server/runtime";
import { LruTtlCache } from "./lru";

const DEFAULT_EDGE_ORIGIN = "https://jiujie.scholarmatrix.cc.cd";
const DEFAULT_LOADER_TIMEOUT_MS = 25_000;
const KV_DAILY_WRITE_CAP = 850;
const KV_MIN_TTL_SEC = 60;
const UTF8_ENCODER = new TextEncoder();

interface EdgeCacheStorage {
  default?: Cache;
}

interface EdgeStoreEnvelope<T> {
  v: 2;
  storedAt: number;
  freshUntil: number;
  staleUntil: number;
  errorStaleUntil: number;
  value: T;
}

interface KvWriteBudgetState {
  utcDay: string;
  count: number;
}

interface EdgeStoreGlobalState {
  l1Stores: Map<string, LruTtlCache<EdgeStoreEnvelope<unknown>>>;
  inFlight: Map<string, Promise<unknown>>;
  revalidating: Set<string>;
  kvWriteBudget: KvWriteBudgetState;
}

const globalForEdgeStore = globalThis as unknown as {
  __jiujieEdgeStoreState?: EdgeStoreGlobalState;
};

function currentUtcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function getEdgeStoreState(): EdgeStoreGlobalState {
  if (!globalForEdgeStore.__jiujieEdgeStoreState) {
    globalForEdgeStore.__jiujieEdgeStoreState = {
      l1Stores: new Map(),
      inFlight: new Map(),
      revalidating: new Set(),
      kvWriteBudget: { utcDay: currentUtcDay(), count: 0 },
    };
  }
  return globalForEdgeStore.__jiujieEdgeStoreState;
}

function getL1Store(namespace: string, maxEntries = 200): LruTtlCache<EdgeStoreEnvelope<unknown>> {
  const { l1Stores } = getEdgeStoreState();
  let store = l1Stores.get(namespace);
  if (!store) {
    store = new LruTtlCache<EdgeStoreEnvelope<unknown>>(maxEntries, 30 * 60 * 1000);
    l1Stores.set(namespace, store);
  }
  return store;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function sha256Hex(raw: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", UTF8_ENCODER.encode(raw));
  return bytesToHex(new Uint8Array(digest));
}

export function getCloudflareEdgeCache(): Cache | null {
  try {
    const cs = (globalThis as unknown as { caches?: EdgeCacheStorage }).caches;
    return cs?.default ?? null;
  } catch {
    return null;
  }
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

export function resolveEdgeStoreOrigin(requestOrOrigin?: Request | string, rt?: RuntimeContext): string {
  if (requestOrOrigin) {
    const raw = typeof requestOrOrigin === "string" ? requestOrOrigin : requestOrOrigin.url;
    const parsed = parseValidOrigin(raw);
    if (parsed && !isLocalHostname(parsed)) {
      return parsed;
    }
  }
  if (rt?.origin) {
    const parsed = parseValidOrigin(rt.origin);
    if (parsed && !isLocalHostname(parsed)) {
      return parsed;
    }
  }
  for (const candidate of [
    getRuntimeEnv("APP_PUBLIC_ORIGIN", rt),
    getRuntimeEnv("NEXT_PUBLIC_SITE_URL", rt),
  ]) {
    const parsed = parseValidOrigin(candidate);
    if (parsed && !isLocalHostname(parsed)) {
      return parsed;
    }
  }
  return DEFAULT_EDGE_ORIGIN;
}

function sanitizeNamespace(namespace: string): string {
  return namespace.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function buildKvKey(safeNs: string, digest: string): string {
  return `es:v2:${safeNs}:${digest}`;
}

function buildEdgeCacheRequest(safeNs: string, digest: string, rt?: RuntimeContext): Request {
  const origin = resolveEdgeStoreOrigin(rt?.origin, rt);
  return new Request(`${origin}/__edge_store/v2/${safeNs}/${digest}`, { method: "GET" });
}

function tryConsumeKvWriteBudget(bypassGuard = false): boolean {
  if (bypassGuard) return true;
  const state = getEdgeStoreState();
  const today = currentUtcDay();
  if (state.kvWriteBudget.utcDay !== today) {
    state.kvWriteBudget = { utcDay: today, count: 0 };
  }
  if (state.kvWriteBudget.count >= KV_DAILY_WRITE_CAP) {
    return false;
  }
  state.kvWriteBudget.count += 1;
  return true;
}

function isValidEnvelope<T>(parsed: unknown): parsed is EdgeStoreEnvelope<T> {
  if (!parsed || typeof parsed !== "object") return false;
  const candidate = parsed as Partial<EdgeStoreEnvelope<T>>;
  return (
    candidate.v === 2 &&
    typeof candidate.freshUntil === "number" &&
    typeof candidate.staleUntil === "number" &&
    typeof candidate.errorStaleUntil === "number" &&
    "value" in candidate
  );
}

async function readKvEnvelope<T>(
  safeNs: string,
  digest: string,
  rt?: RuntimeContext
): Promise<EdgeStoreEnvelope<T> | null> {
  if (!rt?.kv) return null;
  try {
    const raw = await rt.kv.get(buildKvKey(safeNs, digest), "text");
    if (typeof raw !== "string" || !raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidEnvelope<T>(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeKvEnvelope<T>(
  safeNs: string,
  digest: string,
  envelope: EdgeStoreEnvelope<T>,
  ttlSec: number,
  rt?: RuntimeContext,
  bypassGuard = false
): Promise<void> {
  if (!rt?.kv || ttlSec <= 0) return;
  if (!tryConsumeKvWriteBudget(bypassGuard)) return;
  const clampedSec = Math.max(KV_MIN_TTL_SEC, Math.floor(ttlSec));
  try {
    await rt.kv.put(buildKvKey(safeNs, digest), JSON.stringify(envelope), {
      expirationTtl: clampedSec,
    });
  } catch {
    // Graceful degradation: L1 + L3 caches.default still protect hot path
  }
}

async function readEdgeCacheEnvelope<T>(
  safeNs: string,
  digest: string,
  rt?: RuntimeContext
): Promise<EdgeStoreEnvelope<T> | null> {
  const cache = getCloudflareEdgeCache();
  if (!cache) return null;
  try {
    const req = buildEdgeCacheRequest(safeNs, digest, rt);
    const resp = await cache.match(req);
    if (!resp) return null;
    const parsed = (await resp.json()) as unknown;
    return isValidEnvelope<T>(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeEdgeCacheEnvelope<T>(
  safeNs: string,
  digest: string,
  envelope: EdgeStoreEnvelope<T>,
  ttlSec: number,
  rt?: RuntimeContext
): Promise<void> {
  const cache = getCloudflareEdgeCache();
  if (!cache || ttlSec <= 0) return;
  const clampedSec = Math.max(1, Math.floor(ttlSec));
  try {
    const req = buildEdgeCacheRequest(safeNs, digest, rt);
    const resp = new Response(JSON.stringify(envelope), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${clampedSec}, s-maxage=${clampedSec}`,
      },
    });
    await cache.put(req, resp);
  } catch {
    // Ignore edge cache put errors
  }
}

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException("The operation was aborted.", "AbortError");
}

function raceWithCallerAbort<T>(promise: Promise<T>, callerSignal?: AbortSignal): Promise<T> {
  if (!callerSignal) return promise;
  if (callerSignal.aborted) {
    return Promise.reject(createAbortError(callerSignal));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError(callerSignal));
    };
    callerSignal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        callerSignal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        callerSignal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

function scheduleBackground(promise: Promise<unknown>, rt?: RuntimeContext): void {
  const safe = promise.catch(() => undefined);
  if (rt?.waitUntil) {
    rt.waitUntil(safe);
    return;
  }
  void safe;
}

export type EdgeStoreStatus =
  | "HIT_L1"
  | "HIT_KV"
  | "HIT_EDGE"
  | "STALE_L1"
  | "STALE_KV"
  | "STALE_EDGE"
  | "MISS"
  | "STALE_ERROR";

export interface EdgeStoreOptions<T> {
  namespace: string;
  key: string;
  freshTtlMs: number;
  staleTtlMs?: number;
  errorStaleTtlMs?: number;
  useL1?: boolean;
  l1MaxEntries?: number;
  useKv?: boolean;
  kvMinTtlSec?: number;
  loaderTimeoutMs?: number;
  callerSignal?: AbortSignal;
  rt?: RuntimeContext;
  shouldCache?: (value: NoInfer<T>) => boolean;
  resolveTtlMs?: (value: NoInfer<T>) => number;
}

export interface EdgeStoreResult<T> {
  value: T;
  cacheStatus: EdgeStoreStatus;
}

/**
 * Unified 3-tier EdgeStore (`L1 RAM → L2 JIUJIE_KV → L3 caches.default`) with:
 * - Signal-detached Singleflight: Caller A disconnecting NEVER aborts Caller B's shared load.
 * - Signal-detached `waitUntil` SWR: Background refreshes run on an independent timeout signal.
 * - `stale-if-error` shadow fallback: Serves stale cached value when upstream throws.
 * - Daily KV write cap guard (850/day UTC): Gracefully stays within Cloudflare KV free-tier writes.
 */
export async function loadWithEdgeStore<T>(
  options: EdgeStoreOptions<T>,
  loader: (sharedSignal: AbortSignal) => Promise<T>
): Promise<EdgeStoreResult<T>> {
  const {
    namespace,
    key,
    freshTtlMs,
    staleTtlMs = 0,
    errorStaleTtlMs = 0,
    useL1 = true,
    l1MaxEntries = 200,
    useKv = false,
    kvMinTtlSec = KV_MIN_TTL_SEC,
    loaderTimeoutMs = DEFAULT_LOADER_TIMEOUT_MS,
    callerSignal,
    rt,
    shouldCache = () => true,
    resolveTtlMs,
  } = options;

  if (callerSignal?.aborted) {
    throw createAbortError(callerSignal);
  }

  const now = Date.now();
  const safeNs = sanitizeNamespace(namespace);
  const sfKey = `${safeNs}::${key}`;
  const l1 = useL1 ? getL1Store(safeNs, l1MaxEntries) : null;
  let digestPromise: Promise<string> | null = null;
  const getDigest = (): Promise<string> => {
    if (!digestPromise) {
      digestPromise = sha256Hex(key);
    }
    return digestPromise;
  };

  let staleFallback: EdgeStoreEnvelope<T> | null = null;

  const persist = async (value: T): Promise<void> => {
    if (!shouldCache(value)) return;
    const effectiveFreshMs = Math.max(100, resolveTtlMs ? resolveTtlMs(value) : freshTtlMs);
    const effectiveStaleMs = Math.max(0, staleTtlMs);
    const effectiveErrorStaleMs = Math.max(effectiveStaleMs, Math.max(0, errorStaleTtlMs));
    const ts = Date.now();
    const totalMs = effectiveFreshMs + effectiveErrorStaleMs;
    const envelope: EdgeStoreEnvelope<T> = {
      v: 2,
      storedAt: ts,
      freshUntil: ts + effectiveFreshMs,
      staleUntil: ts + effectiveFreshMs + effectiveStaleMs,
      errorStaleUntil: ts + totalMs,
      value,
    };

    if (l1) {
      l1.set(key, envelope, totalMs, ts);
    }

    const totalSec = Math.ceil(totalMs / 1000);
    const needsRemoteWrite = Boolean((useKv && rt?.kv) || getCloudflareEdgeCache());
    if (!needsRemoteWrite) return;

    const digest = await getDigest();
    const tasks: Promise<void>[] = [];
    if (useKv && rt?.kv) {
      const kvTtlSec = Math.max(kvMinTtlSec, totalSec);
      tasks.push(writeKvEnvelope(safeNs, digest, envelope, kvTtlSec, rt));
    }
    if (getCloudflareEdgeCache()) {
      tasks.push(writeEdgeCacheEnvelope(safeNs, digest, envelope, totalSec, rt));
    }
    if (tasks.length > 0) {
      scheduleBackground(Promise.allSettled(tasks), rt);
    }
  };

  const runDetachedSingleflight = (): Promise<T> => {
    const { inFlight } = getEdgeStoreState();
    const existing = inFlight.get(sfKey) as Promise<T> | undefined;
    if (existing) return existing;

    const sharedCtrl = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    if (loaderTimeoutMs > 0 && Number.isFinite(loaderTimeoutMs)) {
      timeoutId = setTimeout(() => {
        sharedCtrl.abort(new DOMException("EdgeStore loader timed out", "TimeoutError"));
      }, loaderTimeoutMs);
    }

    // Pre-warm key digest in parallel with loader so KV/Edge put starts synchronously upon completion
    if ((useKv && rt?.kv) || getCloudflareEdgeCache()) {
      void getDigest();
    }

    const promise = Promise.resolve()
      .then(() => loader(sharedCtrl.signal))
      .then(async (fresh) => {
        if (shouldCache(fresh)) {
          await persist(fresh);
        }
        return fresh;
      })
      .finally(() => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (inFlight.get(sfKey) === promise) {
          inFlight.delete(sfKey);
        }
      });

    inFlight.set(sfKey, promise);
    return promise;
  };

  const triggerBackgroundRevalidate = (): void => {
    const { revalidating } = getEdgeStoreState();
    if (revalidating.has(sfKey)) return;
    revalidating.add(sfKey);
    const task = runDetachedSingleflight().finally(() => {
      revalidating.delete(sfKey);
    });
    scheduleBackground(task, rt);
  };

  // 1. L1 Isolate RAM lookup
  if (l1) {
    const hit = l1.get(key, now) as EdgeStoreEnvelope<T> | undefined;
    if (hit) {
      if (hit.freshUntil > now) {
        return { value: hit.value, cacheStatus: "HIT_L1" };
      }
      if (hit.staleUntil > now) {
        triggerBackgroundRevalidate();
        return { value: hit.value, cacheStatus: "STALE_L1" };
      }
      if (hit.errorStaleUntil > now) {
        staleFallback = hit;
      }
    }
  }

  // 2. L2 Cloudflare Workers KV lookup (300+ PoP global)
  if (useKv && rt?.kv) {
    const digest = await getDigest();
    const kvHit = await readKvEnvelope<T>(safeNs, digest, rt);
    if (kvHit) {
      const remainingMs = Math.max(1_000, kvHit.errorStaleUntil - now);
      if (kvHit.freshUntil > now) {
        if (l1) l1.set(key, kvHit, remainingMs, now);
        return { value: kvHit.value, cacheStatus: "HIT_KV" };
      }
      if (kvHit.staleUntil > now) {
        if (l1) l1.set(key, kvHit, remainingMs, now);
        triggerBackgroundRevalidate();
        return { value: kvHit.value, cacheStatus: "STALE_KV" };
      }
      if (kvHit.errorStaleUntil > now) {
        staleFallback = staleFallback ?? kvHit;
      }
    }
  }

  // 3. L3 Cloudflare caches.default lookup (PoP-local fallback)
  if (getCloudflareEdgeCache()) {
    const digest = await getDigest();
    const edgeHit = await readEdgeCacheEnvelope<T>(safeNs, digest, rt);
    if (edgeHit) {
      const remainingMs = Math.max(1_000, edgeHit.errorStaleUntil - now);
      if (edgeHit.freshUntil > now) {
        if (l1) l1.set(key, edgeHit, remainingMs, now);
        return { value: edgeHit.value, cacheStatus: "HIT_EDGE" };
      }
      if (edgeHit.staleUntil > now) {
        if (l1) l1.set(key, edgeHit, remainingMs, now);
        triggerBackgroundRevalidate();
        return { value: edgeHit.value, cacheStatus: "STALE_EDGE" };
      }
      if (edgeHit.errorStaleUntil > now) {
        staleFallback = staleFallback ?? edgeHit;
      }
    }
  }

  // 4. Signal-detached Singleflight MISS load
  const sharedPromise = runDetachedSingleflight();
  try {
    const value = await raceWithCallerAbort(sharedPromise, callerSignal);
    return { value, cacheStatus: "MISS" };
  } catch (err) {
    if (callerSignal?.aborted) {
      throw err;
    }
    if (staleFallback) {
      return { value: staleFallback.value, cacheStatus: "STALE_ERROR" };
    }
    throw err;
  }
}

export async function putEdgeStoreValue<T>(
  namespace: string,
  key: string,
  value: T,
  ttlSec: number,
  rt?: RuntimeContext,
  options?: { useKv?: boolean; bypassWriteGuard?: boolean }
): Promise<void> {
  if (ttlSec <= 0) return;
  const safeNs = sanitizeNamespace(namespace);
  const clampedSec = Math.max(1, Math.floor(ttlSec));
  const ttlMs = clampedSec * 1000;
  const now = Date.now();
  const envelope: EdgeStoreEnvelope<T> = {
    v: 2,
    storedAt: now,
    freshUntil: now + ttlMs,
    staleUntil: now + ttlMs,
    errorStaleUntil: now + ttlMs,
    value,
  };

  getL1Store(safeNs).set(key, envelope, ttlMs, now);

  const shouldWriteKv = Boolean(rt?.kv && options?.useKv !== false);
  const shouldWriteEdge = Boolean(getCloudflareEdgeCache());
  if (!shouldWriteKv && !shouldWriteEdge) return;

  const digest = await sha256Hex(key);
  const tasks: Promise<void>[] = [];
  if (shouldWriteKv) {
    tasks.push(
      writeKvEnvelope(
        safeNs,
        digest,
        envelope,
        Math.max(KV_MIN_TTL_SEC, clampedSec),
        rt,
        Boolean(options?.bypassWriteGuard)
      )
    );
  }
  if (shouldWriteEdge) {
    tasks.push(writeEdgeCacheEnvelope(safeNs, digest, envelope, clampedSec, rt));
  }
  await Promise.allSettled(tasks);
}

export async function getEdgeStoreValue<T>(
  namespace: string,
  key: string,
  rt?: RuntimeContext,
  options?: { useKv?: boolean }
): Promise<T | null> {
  const safeNs = sanitizeNamespace(namespace);
  const now = Date.now();

  const l1 = getL1Store(safeNs);
  const l1Hit = l1.get(key, now) as EdgeStoreEnvelope<T> | undefined;
  if (l1Hit && l1Hit.freshUntil > now) {
    return l1Hit.value;
  }

  const checkKv = Boolean(rt?.kv && options?.useKv !== false);
  const checkEdge = Boolean(getCloudflareEdgeCache());
  if (!checkKv && !checkEdge) return null;

  const digest = await sha256Hex(key);
  if (checkKv) {
    const kvHit = await readKvEnvelope<T>(safeNs, digest, rt);
    if (kvHit && kvHit.freshUntil > now) {
      l1.set(key, kvHit, Math.max(1_000, kvHit.freshUntil - now), now);
      return kvHit.value;
    }
  }
  if (checkEdge) {
    const edgeHit = await readEdgeCacheEnvelope<T>(safeNs, digest, rt);
    if (edgeHit && edgeHit.freshUntil > now) {
      l1.set(key, edgeHit, Math.max(1_000, edgeHit.freshUntil - now), now);
      return edgeHit.value;
    }
  }
  return null;
}

export function getEdgeStoreNamespaceSize(namespace: string): number {
  const safeNs = sanitizeNamespace(namespace);
  return getEdgeStoreState().l1Stores.get(safeNs)?.size ?? 0;
}

export function getEdgeStoreKvWriteCount(): number {
  const state = getEdgeStoreState();
  return state.kvWriteBudget.utcDay === currentUtcDay() ? state.kvWriteBudget.count : 0;
}

export function resetEdgeStoreForTest(options?: {
  preserveKv?: boolean;
  preserveWriteCount?: boolean;
}): void {
  const state = getEdgeStoreState();
  state.l1Stores.clear();
  state.inFlight.clear();
  state.revalidating.clear();
  if (!options?.preserveWriteCount) {
    state.kvWriteBudget = { utcDay: currentUtcDay(), count: 0 };
  }
  // Note: KV backing is owned by the caller's RuntimeContext mock, so preserveKv is naturally respected.
  void options?.preserveKv;
}
