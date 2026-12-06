import { describe, expect, it } from "vitest";
import {
  checkRequestRateLimit,
  checkSlidingWindowLimit,
  extractClientIp,
} from "../rate-limit";

describe("checkSlidingWindowLimit", () => {
  it("allows up to the configured limit and blocks excess until window slides", () => {
    const key = "test_bucket:1.2.3.4";
    expect(checkSlidingWindowLimit(key, 2, 1000, 100).allowed).toBe(true);
    expect(checkSlidingWindowLimit(key, 2, 1000, 200).allowed).toBe(true);

    const blocked = checkSlidingWindowLimit(key, 2, 1000, 300);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(1);

    // After first request expires at 1100, a new request is allowed again
    expect(checkSlidingWindowLimit(key, 2, 1000, 1150).allowed).toBe(true);
  });
});

describe("extractClientIp", () => {
  it("ignores spoofed cf-connecting-ip and x-real-ip by default when TRUSTED_PROXY_IP_HEADER is unset", () => {
    const prev = process.env.TRUSTED_PROXY_IP_HEADER;
    delete process.env.TRUSTED_PROXY_IP_HEADER;
    try {
      const req = new Request("https://example.com/api/test", {
        headers: {
          "cf-connecting-ip": " 198.51.100.9 ",
          "x-real-ip": "203.0.113.7",
          "x-forwarded-for": "10.0.0.1, 203.0.113.8",
        },
      });
      expect(extractClientIp(req)).toBe("203.0.113.8");
    } finally {
      if (prev !== undefined) process.env.TRUSTED_PROXY_IP_HEADER = prev;
    }
  });

  it("auto-reads valid cf-connecting-ip when TRUSTED_PROXY_IP_HEADER is unset and cf-ray is present", () => {
    const prev = process.env.TRUSTED_PROXY_IP_HEADER;
    delete process.env.TRUSTED_PROXY_IP_HEADER;
    try {
      const cfReq = new Request("https://example.com/api/test", {
        headers: {
          "cf-ray": "a6587ee6beafe3b7-NRT",
          "cf-connecting-ip": " 198.51.100.42 ",
          "x-forwarded-for": "10.0.0.1, 203.0.113.8",
        },
      });
      expect(extractClientIp(cfReq)).toBe("198.51.100.42");

      const invalidCfIpReq = new Request("https://example.com/api/test", {
        headers: {
          "cf-ray": "a6587ee6beafe3b7-NRT",
          "cf-connecting-ip": "bad/ip;drop",
          "x-forwarded-for": "203.0.113.8",
        },
      });
      expect(extractClientIp(invalidCfIpReq)).toBe("203.0.113.8");
    } finally {
      if (prev !== undefined) process.env.TRUSTED_PROXY_IP_HEADER = prev;
    }
  });

  it("honors cf-connecting-ip or x-real-ip only when explicitly configured via TRUSTED_PROXY_IP_HEADER", () => {
    const prev = process.env.TRUSTED_PROXY_IP_HEADER;
    try {
      process.env.TRUSTED_PROXY_IP_HEADER = "cf-connecting-ip";
      const req1 = new Request("https://example.com/api/test", {
        headers: {
          "cf-connecting-ip": " 198.51.100.9 ",
          "x-forwarded-for": "10.0.0.1, 203.0.113.8",
        },
      });
      expect(extractClientIp(req1)).toBe("198.51.100.9");

      process.env.TRUSTED_PROXY_IP_HEADER = "x-real-ip";
      const req2 = new Request("https://example.com/api/test", {
        headers: {
          "cf-connecting-ip": "198.51.100.9",
          "x-real-ip": "203.0.113.7",
          "x-forwarded-for": "10.0.0.1, 203.0.113.8",
        },
      });
      expect(extractClientIp(req2)).toBe("203.0.113.7");
    } finally {
      if (prev === undefined) delete process.env.TRUSTED_PROXY_IP_HEADER;
      else process.env.TRUSTED_PROXY_IP_HEADER = prev;
    }
  });

  it("extracts the last non-empty IP from x-forwarded-for instead of spoofed leading IPs", () => {
    const req = new Request("https://example.com/api/test", {
      headers: {
        "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.42,  ",
      },
    });
    expect(extractClientIp(req)).toBe("203.0.113.42");
  });

  it("falls back to local when no proxy headers are present", () => {
    const req = new Request("https://example.com/api/test");
    expect(extractClientIp(req)).toBe("local");
  });

  it("does not fall back to spoofable x-forwarded-for when TRUSTED_PROXY_IP_HEADER is configured but absent or invalid", () => {
    const prev = process.env.TRUSTED_PROXY_IP_HEADER;
    try {
      process.env.TRUSTED_PROXY_IP_HEADER = "cf-connecting-ip";
      const missingHeaderReq = new Request("https://example.com/api/test", {
        headers: {
          "x-forwarded-for": "203.0.113.55",
        },
      });
      expect(extractClientIp(missingHeaderReq)).toBe("local");

      const invalidCharReq = new Request("https://example.com/api/test", {
        headers: {
          "cf-connecting-ip": "1.2.3.4;drop",
          "x-forwarded-for": "203.0.113.55",
        },
      });
      expect(extractClientIp(invalidCharReq)).toBe("local");

      const tooLongReq = new Request("https://example.com/api/test", {
        headers: {
          "cf-connecting-ip": "a".repeat(65),
          "x-forwarded-for": "203.0.113.55",
        },
      });
      expect(extractClientIp(tooLongReq)).toBe("local");
    } finally {
      if (prev === undefined) delete process.env.TRUSTED_PROXY_IP_HEADER;
      else process.env.TRUSTED_PROXY_IP_HEADER = prev;
    }
  });

  it("supports TRUSTED_PROXY_HOPS (1..5) and rejects malformed x-forwarded-for tokens", () => {
    const prevHeader = process.env.TRUSTED_PROXY_IP_HEADER;
    const prevHops = process.env.TRUSTED_PROXY_HOPS;
    delete process.env.TRUSTED_PROXY_IP_HEADER;
    try {
      process.env.TRUSTED_PROXY_HOPS = "2";
      const req = new Request("https://example.com/api/test", {
        headers: {
          "x-forwarded-for": "198.51.100.1, 203.0.113.9, 10.0.0.1",
        },
      });
      expect(extractClientIp(req)).toBe("203.0.113.9");

      process.env.TRUSTED_PROXY_HOPS = "9"; // clamped to 5 -> index 0
      expect(extractClientIp(req)).toBe("198.51.100.1");

      process.env.TRUSTED_PROXY_HOPS = "1";
      const badTokenReq = new Request("https://example.com/api/test", {
        headers: {
          "x-forwarded-for": "203.0.113.9, bad/ip token",
        },
      });
      expect(extractClientIp(badTokenReq)).toBe("local");
    } finally {
      if (prevHeader === undefined) delete process.env.TRUSTED_PROXY_IP_HEADER;
      else process.env.TRUSTED_PROXY_IP_HEADER = prevHeader;
      if (prevHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
      else process.env.TRUSTED_PROXY_HOPS = prevHops;
    }
  });
});

describe("checkRequestRateLimit", () => {
  it("blocks spoofed random X-Forwarded-For IPs once the global circuit breaker limit is reached", () => {
    const bucket = `global_cap_test_${Date.now()}`;

    for (let i = 1; i <= 5; i++) {
      const req = new Request("https://example.com/api/roundtable/analyze", {
        headers: { "x-forwarded-for": `10.10.0.${i}` },
      });
      const res = checkRequestRateLimit(req, bucket, 3, 60_000, 5);
      expect(res.allowed).toBe(true);
    }

    // 6th request with yet another spoofed IP must be blocked by __global__:${bucket}
    const blockedReq = new Request("https://example.com/api/roundtable/analyze", {
      headers: { "x-forwarded-for": "10.10.0.99" },
    });
    const blocked = checkRequestRateLimit(blockedReq, bucket, 3, 60_000, 5);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("rate limits by the trailing reverse-proxy IP even when client spoofs the leading X-Forwarded-For value", () => {
    const bucket = `xff_tail_test_${Date.now()}`;
    const proxyAppendedIp = "198.51.100.77";

    const r1 = checkRequestRateLimit(
      new Request("https://example.com/api/roundtable/convene", {
        headers: { "x-forwarded-for": `1.1.1.1, ${proxyAppendedIp}` },
      }),
      bucket,
      2,
      60_000,
      20
    );
    expect(r1.allowed).toBe(true);

    const r2 = checkRequestRateLimit(
      new Request("https://example.com/api/roundtable/convene", {
        headers: { "x-forwarded-for": `8.8.8.8, ${proxyAppendedIp}` },
      }),
      bucket,
      2,
      60_000,
      20
    );
    expect(r2.allowed).toBe(true);

    // 3rd request spoofs another leading IP, but trailing proxy IP is the same -> blocked by per-IP limit
    const r3 = checkRequestRateLimit(
      new Request("https://example.com/api/roundtable/convene", {
        headers: { "x-forwarded-for": `9.9.9.9, ${proxyAppendedIp}` },
      }),
      bucket,
      2,
      60_000,
      20
    );
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
  });

  it("stays backward compatible with 4-argument calls", () => {
    const bucket = `compat_test_${Date.now()}`;
    const req = new Request("https://example.com/api/roundtable/turn", {
      headers: { "x-real-ip": "203.0.113.10" },
    });
    const r1 = checkRequestRateLimit(req, bucket, 2, 60_000);
    const r2 = checkRequestRateLimit(req, bucket, 2, 60_000);
    const r3 = checkRequestRateLimit(req, bucket, 2, 60_000);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
  });

  it("evicts lowest-hit buckets down to 90% capacity while preserving active high-hit and __global__ buckets", () => {
    const globalForRateLimit = globalThis as unknown as {
      __jiujieRateLimitBuckets?: Map<string, { timestamps: number[]; windowMs: number }>;
    };
    const buckets = globalForRateLimit.__jiujieRateLimitBuckets;
    buckets?.clear();

    const now = Date.now();
    const globalKey = "__global__:evict_test";
    const heavyKey = "evict_test:198.51.100.200";
    const shortExpiringKey = "evict_test:short_ttl";

    // Seed global bucket, an active high-hit bucket, and an early-expiring 1-hit bucket
    expect(checkSlidingWindowLimit(globalKey, 100, 60_000, now).allowed).toBe(true);
    for (let i = 0; i < 5; i++) {
      expect(checkSlidingWindowLimit(heavyKey, 5, 60_000, now + i).allowed).toBe(true);
    }
    expect(checkSlidingWindowLimit(heavyKey, 5, 60_000, now + 6).allowed).toBe(false);
    expect(checkSlidingWindowLimit(shortExpiringKey, 5, 10_000, now + 5).allowed).toBe(true);

    // Fill remaining slots up to MAX_BUCKETS (4000) + 1 more to trigger Pass 2 eviction
    for (let i = 0; i < 3998; i++) {
      checkSlidingWindowLimit(`evict_test:churn_${i}`, 5, 60_000, now + 10);
    }

    // Pass 2 evicts down to 90% (3600) before inserting the triggering key -> 3601 total
    expect(buckets?.size).toBe(3601);
    expect(buckets?.has(globalKey)).toBe(true);
    expect(buckets?.has(heavyKey)).toBe(true);
    expect(buckets?.has(shortExpiringKey)).toBe(false);
    // Heavy abuser must still remain rate-limited
    expect(checkSlidingWindowLimit(heavyKey, 5, 60_000, now + 20).allowed).toBe(false);
  });
});
