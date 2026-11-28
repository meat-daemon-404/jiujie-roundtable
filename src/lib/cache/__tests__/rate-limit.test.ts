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
});
