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
});
