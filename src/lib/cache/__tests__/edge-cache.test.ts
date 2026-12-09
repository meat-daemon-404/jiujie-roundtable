import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildEdgeCacheRequest,
  loadWithEdgeCache,
  resetEdgeCacheForTests,
  resolveEdgeCacheOrigin,
} from "../edge-cache";

function createMockEdgeCache() {
  const store = new Map<string, Response>();
  const mockCache = {
    match: vi.fn(async (req: RequestInfo | URL) => {
      const key = typeof req === "string" ? req : req instanceof URL ? req.toString() : req.url;
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    }),
    put: vi.fn(async (req: RequestInfo | URL, resp: Response) => {
      const key = typeof req === "string" ? req : req instanceof URL ? req.toString() : req.url;
      store.set(key, resp.clone());
    }),
    delete: vi.fn(async (req: RequestInfo | URL) => {
      const key = typeof req === "string" ? req : req instanceof URL ? req.toString() : req.url;
      return store.delete(key);
    }),
  };
  return { store, mockCache };
}

describe("edge-cache (L1 + L2 caches.default + Singleflight + SWR + waitUntil)", () => {
  const g = globalThis as unknown as Record<PropertyKey, unknown>;
  const cfSym = Symbol.for("__cloudflare-context__");
  let origCaches: unknown;
  let origCfCtx: unknown;

  beforeEach(() => {
    resetEdgeCacheForTests();
    origCaches = g.caches;
    origCfCtx = g[cfSym];
  });

  afterEach(() => {
    if (origCaches === undefined) delete g.caches;
    else g.caches = origCaches;
    if (origCfCtx === undefined) delete g[cfSym];
    else g[cfSym] = origCfCtx;
    vi.restoreAllMocks();
  });

  it("uses active zone origin rather than .internal synthetic hostnames", () => {
    const req = buildEdgeCacheRequest("hot", "v3", "https://jiujie.scholarmatrix.cc.cd/api/hot");
    expect(req.url.startsWith("https://jiujie.scholarmatrix.cc.cd/__edge_cache/v1/hot/")).toBe(true);
    expect(req.url).not.toContain(".internal");
    expect(resolveEdgeCacheOrigin("http://localhost:3000/api/test")).toBe(
      "https://jiujie.scholarmatrix.cc.cd"
    );
  });

  it("coalesces concurrent misses via Singleflight into 1 upstream call and serves L1/L2 hits across isolate reset", async () => {
    const { store, mockCache } = createMockEdgeCache();
    const waitUntilPromises: Promise<unknown>[] = [];
    g.caches = { default: mockCache };
    g[cfSym] = {
      ctx: {
        waitUntil: vi.fn((p: Promise<unknown>) => {
          waitUntilPromises.push(p);
        }),
      },
    };

    let calls = 0;
    const loader = vi.fn(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { answer: `run-${calls}` };
    });

    // 5x concurrent burst -> 1 loader call
    const burst = await Promise.all(
      Array.from({ length: 5 }, () =>
        loadWithEdgeCache(
          {
            namespace: "analyze_v1",
            key: "same-dilemma",
            freshTtlMs: 60_000,
            staleTtlMs: 120_000,
            origin: "https://jiujie.scholarmatrix.cc.cd",
          },
          loader
        )
      )
    );
    expect(loader).toHaveBeenCalledTimes(1);
    expect(burst.every((r) => r.value.answer === "run-1")).toBe(true);

    await Promise.all(waitUntilPromises);
    expect(store.size).toBe(1);

    // Repeat on same isolate hits L1
    const l1Hit = await loadWithEdgeCache(
      {
        namespace: "analyze_v1",
        key: "same-dilemma",
        freshTtlMs: 60_000,
        origin: "https://jiujie.scholarmatrix.cc.cd",
      },
      loader
    );
    expect(l1Hit.cacheStatus).toBe("HIT_L1");
    expect(loader).toHaveBeenCalledTimes(1);

    // Simulate cold isolate reset (L1 wiped) -> hits L2 caches.default with 0 loader calls
    resetEdgeCacheForTests();
    const l2Hit = await loadWithEdgeCache(
      {
        namespace: "analyze_v1",
        key: "same-dilemma",
        freshTtlMs: 60_000,
        origin: "https://jiujie.scholarmatrix.cc.cd",
      },
      loader
    );
    expect(l2Hit.cacheStatus).toBe("HIT_L2");
    expect(l2Hit.value.answer).toBe("run-1");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("serves stale copy immediately via SWR and triggers background revalidation via waitUntil", async () => {
    vi.useFakeTimers();
    try {
      const { mockCache } = createMockEdgeCache();
      const waitUntilPromises: Promise<unknown>[] = [];
      g.caches = { default: mockCache };
      g[cfSym] = {
        ctx: {
          waitUntil: (p: Promise<unknown>) => {
            waitUntilPromises.push(p);
          },
        },
      };

      let version = 0;
      const loader = vi.fn(async () => ({ v: ++version }));

      const r1 = await loadWithEdgeCache(
        {
          namespace: "swr_test",
          key: "k1",
          freshTtlMs: 1_000,
          staleTtlMs: 10_000,
          origin: "https://jiujie.scholarmatrix.cc.cd",
        },
        loader
      );
      expect(r1.value.v).toBe(1);
      await Promise.all(waitUntilPromises.splice(0));

      // Advance past fresh window (1s) but inside stale window (11s)
      vi.advanceTimersByTime(2_000);
      const r2 = await loadWithEdgeCache(
        {
          namespace: "swr_test",
          key: "k1",
          freshTtlMs: 1_000,
          staleTtlMs: 10_000,
          origin: "https://jiujie.scholarmatrix.cc.cd",
        },
        loader
      );
      expect(r2.cacheStatus).toBe("STALE_L1");
      expect(r2.value.v).toBe(1);

      await Promise.all(waitUntilPromises.splice(0));
      expect(loader).toHaveBeenCalledTimes(2);

      // Next call now sees refreshed v=2 from L1
      const r3 = await loadWithEdgeCache(
        {
          namespace: "swr_test",
          key: "k1",
          freshTtlMs: 1_000,
          staleTtlMs: 10_000,
          origin: "https://jiujie.scholarmatrix.cc.cd",
        },
        loader
      );
      expect(r3.cacheStatus).toBe("HIT_L1");
      expect(r3.value.v).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
