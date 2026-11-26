export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

interface BucketRecord {
  timestamps: number[];
}

const MAX_KEYS = 4000;
const globalBuckets = new Map<string, BucketRecord>();

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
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
    globalBuckets.set(key, { timestamps: recent });
    return {
      recent,
      blocked: { allowed: false, remaining: 0, retryAfterSec },
    };
  }

  return { recent };
}

function recordSlidingWindowHit(
  key: string,
  recent: number[],
  limit: number,
  now: number
): RateLimitResult {
  const existing = globalBuckets.has(key);
  recent.push(now);
  if (!existing && globalBuckets.size >= MAX_KEYS) {
    for (const candidateKey of globalBuckets.keys()) {
      if (!candidateKey.startsWith("__global__:")) {
        globalBuckets.delete(candidateKey);
        break;
      }
    }
  }
  globalBuckets.set(key, { timestamps: recent });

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
  return recordSlidingWindowHit(key, peek.recent, limit, now);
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
  const globalResult = recordSlidingWindowHit(globalKey, globalPeek.recent, globalLimit, now);
  const ipResult = recordSlidingWindowHit(ipKey, ipPeek.recent, limit, now);

  return {
    allowed: true,
    remaining: Math.min(ipResult.remaining, globalResult.remaining),
    retryAfterSec: 0,
  };
}
