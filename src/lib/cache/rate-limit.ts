export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

interface BucketRecord {
  timestamps: number[];
  windowMs: number;
}

const MAX_BUCKETS = 4000;
const globalForRateLimit = globalThis as unknown as {
  __jiujieRateLimitBuckets?: Map<string, BucketRecord>;
};
const globalBuckets =
  globalForRateLimit.__jiujieRateLimitBuckets ??
  (globalForRateLimit.__jiujieRateLimitBuckets = new Map<string, BucketRecord>());

const ALLOWED_TRUSTED_IP_HEADERS = new Set(["cf-connecting-ip", "x-real-ip"]);
const VALID_IP_TOKEN_RE = /^[0-9a-fA-F.:_-]{1,64}$/;

function sanitizeIpToken(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64 || !VALID_IP_TOKEN_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function getTrustedProxyHops(): number {
  const raw = process.env.TRUSTED_PROXY_HOPS?.trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return 1;
  return Math.min(5, Math.max(1, parsed));
}

/**
 * Extracts client IP without blindly trusting spoofable single-vendor headers.
 * - Only trusts `cf-connecting-ip` / `x-real-ip` when explicitly opted in via
 *   `TRUSTED_PROXY_IP_HEADER` (never falling back to client-spoofable X-Forwarded-For).
 * - On Cloudflare Workers / proxied zones (where `cf-ray` is injected by Cloudflare),
 *   auto-prefers a valid `cf-connecting-ip` so visitors do not collapse into a shared bucket.
 * - Otherwise selects `parts[Math.max(0, parts.length - hops)]` from `x-forwarded-for`
 *   using `TRUSTED_PROXY_HOPS` (integer 1..5, default 1).
 */
export function extractClientIp(request: Request): string {
  const configuredHeader = process.env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (configuredHeader && ALLOWED_TRUSTED_IP_HEADERS.has(configuredHeader)) {
    return sanitizeIpToken(request.headers.get(configuredHeader)) ?? "local";
  }

  if (request.headers.get("cf-ray")?.trim()) {
    const cfIp = sanitizeIpToken(request.headers.get("cf-connecting-ip"));
    if (cfIp) {
      return cfIp;
    }
  }

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      const hops = getTrustedProxyHops();
      const selected = parts[Math.max(0, parts.length - hops)];
      return sanitizeIpToken(selected) ?? "local";
    }
  }

  return "local";
}

function peekSlidingWindow(
  key: string,
  limit: number,
  windowMs: number,
  now: number
): { recent: number[]; blocked?: RateLimitResult } {
  const cutoff = now - windowMs;
  const existing = globalBuckets.get(key);
  const recent = (existing?.timestamps ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    globalBuckets.delete(key);
    globalBuckets.set(key, { timestamps: recent, windowMs });
    return {
      recent,
      blocked: { allowed: false, remaining: 0, retryAfterSec },
    };
  }

  return { recent };
}

function pruneExpiredOrEvictFifo(now: number): void {
  // Pass 1: sweep expired empty buckets first so spoofed-IP churn cannot evict active limits
  for (const [candidateKey, record] of globalBuckets.entries()) {
    const cutoff = now - record.windowMs;
    const active = record.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      globalBuckets.delete(candidateKey);
    } else if (active.length !== record.timestamps.length) {
      record.timestamps = active;
    }
  }

  // Pass 2: if still at or above MAX_BUCKETS, evict down to 90% preferring lowest-hit / earliest-expiring non-global buckets
  if (globalBuckets.size >= MAX_BUCKETS) {
    const targetSize = Math.floor(MAX_BUCKETS * 0.9);
    const candidates: Array<{ key: string; hits: number; expiresAt: number }> = [];
    for (const [candidateKey, record] of globalBuckets.entries()) {
      if (candidateKey.startsWith("__global__:")) continue;
      const latestTs = record.timestamps[record.timestamps.length - 1] ?? 0;
      candidates.push({
        key: candidateKey,
        hits: record.timestamps.length,
        expiresAt: latestTs + record.windowMs,
      });
    }
    candidates.sort((a, b) => a.hits - b.hits || a.expiresAt - b.expiresAt);
    for (const candidate of candidates) {
      if (globalBuckets.size <= targetSize) break;
      globalBuckets.delete(candidate.key);
    }
  }
}

function recordSlidingWindowHit(
  key: string,
  recent: number[],
  limit: number,
  windowMs: number,
  now: number
): RateLimitResult {
  const existing = globalBuckets.has(key);
  recent.push(now);
  if (!existing && globalBuckets.size >= MAX_BUCKETS) {
    pruneExpiredOrEvictFifo(now);
  }
  if (existing) {
    globalBuckets.delete(key);
  }
  globalBuckets.set(key, { timestamps: recent, windowMs });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSec: 0,
  };
}

export function checkSlidingWindowLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now()
): RateLimitResult {
  const peek = peekSlidingWindow(key, limit, windowMs, now);
  if (peek.blocked) return peek.blocked;
  return recordSlidingWindowHit(key, peek.recent, limit, windowMs, now);
}

export function checkRequestRateLimit(
  request: Request,
  bucket: string,
  limit: number = 30,
  windowMs: number = 10 * 60 * 1000,
  globalLimit: number = Math.max(limit * 6, 180)
): RateLimitResult {
  const now = Date.now();
  const globalKey = `__global__:${bucket}`;

  // Layer 1: global sliding-window circuit breaker (checked first so spoofed-IP storms cannot bypass budget or pollute per-IP map)
  const globalPeek = peekSlidingWindow(globalKey, globalLimit, windowMs, now);
  if (globalPeek.blocked) {
    return globalPeek.blocked;
  }

  // Layer 2: per-IP sliding-window limit
  const ip = extractClientIp(request);
  const ipKey = `${bucket}:${ip}`;
  const ipPeek = peekSlidingWindow(ipKey, limit, windowMs, now);
  if (ipPeek.blocked) {
    return ipPeek.blocked;
  }

  // Commit both counters only when both layers permit the request
  const globalResult = recordSlidingWindowHit(globalKey, globalPeek.recent, globalLimit, windowMs, now);
  const ipResult = recordSlidingWindowHit(ipKey, ipPeek.recent, limit, windowMs, now);

  return {
    allowed: true,
    remaining: Math.min(ipResult.remaining, globalResult.remaining),
    retryAfterSec: 0,
  };
}
