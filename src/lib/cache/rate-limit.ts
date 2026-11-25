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

function extractClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export function checkSlidingWindowLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now()
): RateLimitResult {
  const cutoff = now - windowMs;
  const existing = globalBuckets.get(key);
  const recent = (existing?.timestamps ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    globalBuckets.set(key, { timestamps: recent });
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  recent.push(now);
  if (!existing && globalBuckets.size >= MAX_KEYS) {
    const firstKey = globalBuckets.keys().next().value;
    if (firstKey !== undefined) globalBuckets.delete(firstKey);
  }
  globalBuckets.set(key, { timestamps: recent });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSec: 0,
  };
}

export function checkRequestRateLimit(
  request: Request,
  bucket: string,
  limit: number = 30,
  windowMs: number = 10 * 60 * 1000
): RateLimitResult {
  const ip = extractClientIp(request);
  return checkSlidingWindowLimit(`${bucket}:${ip}`, limit, windowMs);
}
