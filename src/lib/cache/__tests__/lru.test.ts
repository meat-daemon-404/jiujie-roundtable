import { describe, expect, it } from "vitest";
import { LruTtlCache } from "../lru";

describe("LruTtlCache", () => {
  it("stores and retrieves values before expiry", () => {
    const cache = new LruTtlCache<string>(2, 1000);
    cache.set("a", "alpha", 1000, 100);
    expect(cache.get("a", 500)).toBe("alpha");
    expect(cache.get("a", 1100)).toBeUndefined();
  });

  it("evicts least recently used entry when exceeding maxEntries", () => {
    const cache = new LruTtlCache<number>(2, 10_000);
    cache.set("k1", 1, 10_000, 0);
    cache.set("k2", 2, 10_000, 1);
    // Touch k1 so k2 becomes least recently used
    expect(cache.get("k1", 2)).toBe(1);
    cache.set("k3", 3, 10_000, 3);

    expect(cache.get("k2", 4)).toBeUndefined();
    expect(cache.get("k1", 4)).toBe(1);
    expect(cache.get("k3", 4)).toBe(3);
  });

  it("purges expired mixed-TTL entries before evicting an older live entry at capacity", () => {
    const cache = new LruTtlCache<string>(2, 10_000);
    // Older entry with long TTL (expires at 10_000)
    cache.set("live-old", "keep-me", 10_000, 0);
    // Newer entry with short TTL (expires at 110)
    cache.set("expired-new", "drop-me", 100, 10);

    // At t=200, expired-new is stale; inserting fresh should purge expired-new and keep live-old
    cache.set("fresh", "new-value", 10_000, 200);

    expect(cache.size).toBe(2);
    expect(cache.get("expired-new", 200)).toBeUndefined();
    expect(cache.get("live-old", 200)).toBe("keep-me");
    expect(cache.get("fresh", 200)).toBe("new-value");
  });
});
