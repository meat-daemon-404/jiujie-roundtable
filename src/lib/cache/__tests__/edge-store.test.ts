import { describe, expect, it, vi } from "vitest";
import {
  getEdgeStoreKvWriteCount,
  getEdgeStoreValue,
  loadWithEdgeStore,
  putEdgeStoreValue,
  resetEdgeStoreForTest,
} from "../edge-store";

describe("EdgeStore 3-tier cache & signal-detached Singleflight", () => {
  it("does not abort Caller B when Caller A disconnects mid-Singleflight", async () => {
    resetEdgeStoreForTest();
    const ctrlA = new AbortController();
    const ctrlB = new AbortController();
    let loaderCalls = 0;

    const loader = vi.fn(async (sharedSignal: AbortSignal) => {
      loaderCalls += 1;
      await new Promise((r) => setTimeout(r, 40));
      expect(sharedSignal.aborted).toBe(false);
      return { ok: true, n: loaderCalls };
    });

    const pA = loadWithEdgeStore(
      { namespace: "sf_test", key: "k1", freshTtlMs: 5000, callerSignal: ctrlA.signal },
      loader
    );
    const pB = loadWithEdgeStore(
      { namespace: "sf_test", key: "k1", freshTtlMs: 5000, callerSignal: ctrlB.signal },
      loader
    );
    ctrlA.abort();

    await expect(pA).rejects.toThrow(/abort/i);
    const resB = await pB;
    expect(resB.value).toEqual({ ok: true, n: 1 });
    expect(loaderCalls).toBe(1);
  });

  it("reads from L2 KV cross-isolate and serves STALE_ERROR when upstream throws past stale window", async () => {
    vi.useFakeTimers();
    try {
      resetEdgeStoreForTest();
      const kvBacking = new Map<string, string>();
      const rt = {
        origin: "https://jiujie.scholarmatrix.cc.cd",
        env: {},
        kv: {
          async get(k: string) {
            return kvBacking.get(k) ?? null;
          },
          async put(k: string, v: string) {
            kvBacking.set(k, v);
          },
        },
        waitUntil: (p: Promise<unknown>) => {
          void p;
        },
      };

      const first = await loadWithEdgeStore(
        {
          namespace: "kv_ns",
          key: "hot",
          freshTtlMs: 100,
          staleTtlMs: 200,
          errorStaleTtlMs: 60_000,
          useKv: true,
          rt,
        },
        async () => ({ items: ["A"] })
      );
      expect(first.cacheStatus).toBe("MISS");

      // Simulate a second isolate (clear L1 only, keep KV)
      resetEdgeStoreForTest({ preserveKv: true });
      const second = await loadWithEdgeStore(
        {
          namespace: "kv_ns",
          key: "hot",
          freshTtlMs: 100,
          staleTtlMs: 200,
          errorStaleTtlMs: 60_000,
          useKv: true,
          rt,
        },
        async () => {
          throw new Error("should not call");
        }
      );
      expect(second.cacheStatus).toBe("HIT_KV");
      expect(second.value).toEqual({ items: ["A"] });

      // Advance past fresh + stale window, but still within 60s errorStaleTtlMs
      vi.advanceTimersByTime(400);
      const staleErr = await loadWithEdgeStore(
        {
          namespace: "kv_ns",
          key: "hot",
          freshTtlMs: 100,
          staleTtlMs: 200,
          errorStaleTtlMs: 60_000,
          useKv: true,
          rt,
        },
        async () => {
          throw new Error("upstream 30002 quota exhausted");
        }
      );
      expect(staleErr.cacheStatus).toBe("STALE_ERROR");
      expect(staleErr.value).toEqual({ items: ["A"] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("triggers waitUntil SWR background refresh with detached signal when serving STALE_L1", async () => {
    vi.useFakeTimers();
    try {
      resetEdgeStoreForTest();
      const bgTasks: Promise<unknown>[] = [];
      const rt = {
        origin: "https://jiujie.scholarmatrix.cc.cd",
        env: {},
        waitUntil: (p: Promise<unknown>) => {
          bgTasks.push(p);
        },
      };

      let callNum = 0;
      const first = await loadWithEdgeStore(
        { namespace: "swr_ns", key: "k", freshTtlMs: 100, staleTtlMs: 5_000, rt },
        async () => ({ v: ++callNum })
      );
      expect(first.value).toEqual({ v: 1 });

      vi.advanceTimersByTime(150);
      const callerCtrl = new AbortController();
      const stale = await loadWithEdgeStore(
        {
          namespace: "swr_ns",
          key: "k",
          freshTtlMs: 100,
          staleTtlMs: 5_000,
          callerSignal: callerCtrl.signal,
          rt,
        },
        async (sharedSignal) => {
          expect(sharedSignal.aborted).toBe(false);
          return { v: ++callNum };
        }
      );
      callerCtrl.abort();
      expect(stale.cacheStatus).toBe("STALE_L1");
      expect(stale.value).toEqual({ v: 1 });
      expect(bgTasks.length).toBeGreaterThanOrEqual(1);

      await Promise.allSettled(bgTasks);

      const refreshed = await loadWithEdgeStore(
        { namespace: "swr_ns", key: "k", freshTtlMs: 100, staleTtlMs: 5_000, rt },
        async () => ({ v: 999 })
      );
      expect(refreshed.cacheStatus).toBe("HIT_L1");
      expect(refreshed.value).toEqual({ v: 2 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("enforces daily 850 KV write cap while keeping L1 and put/get helpers functional", async () => {
    resetEdgeStoreForTest();
    let kvPuts = 0;
    const kvBacking = new Map<string, string>();
    const rt = {
      origin: "https://jiujie.scholarmatrix.cc.cd",
      env: {},
      kv: {
        async get(k: string) {
          return kvBacking.get(k) ?? null;
        },
        async put(k: string, v: string) {
          kvPuts += 1;
          kvBacking.set(k, v);
        },
      },
      waitUntil: (p: Promise<unknown>) => {
        void p;
      },
    };

    for (let i = 0; i < 860; i += 1) {
      await putEdgeStoreValue("cap_ns", `key_${i}`, { i }, 120, rt);
    }

    expect(kvPuts).toBe(850);
    expect(getEdgeStoreKvWriteCount()).toBe(850);
    // Still readable from L1 even for write #859
    expect(await getEdgeStoreValue<{ i: number }>("cap_ns", "key_859", rt)).toEqual({ i: 859 });
  });
});
