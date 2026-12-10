# Jiujie Roundtable Zero-Server 100× Edge Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the 4.26 MB OpenNext SSR runtime and Wave 48's 8 hidden bugs by migrating Jiujie Roundtable to Next.js Static Export (`./out` served directly from Cloudflare Edge Static Assets) + a ~100 KB Hono Cloudflare Worker backed by free-tier Workers KV, R2, and optional AI Gateway, fused single-stream SSE DAG opening (`POST /api/roundtable/open`), and a lean Stage 1/2 split frontend — while keeping local GitHub `pnpm dev`/`pnpm test`/`pnpm check:submit` 100% compatible and preserving desktop (`>=640px`) and mobile (`<640px`) native Zhihu aesthetics pixel-for-pixel.

**Architecture:** All 11 API endpoints move into pure Web-Standard Fetch handlers (`src/server/handlers/*.ts`, zero `node:*` imports, Web Crypto `crypto.subtle`) consumed both by `src/server/worker.ts` (Hono on Cloudflare Workers) and 3-line local proxies in `src/app/api/**/route.ts`. A unified 3-tier `EdgeStore` (`L1 RAM → L2 JIUJIE_KV → L3 caches.default`) with signal-detached Singleflight/SWR replaces 4 fragmented caches; a fused `POST /api/roundtable/open` SSE DAG overlaps speculative Zhihu search, `analyze`, `convene`, and parallel Host+Seat opening; and the frontend splits Stage 1 from Stage 2/3, converts 761 KB GIFs to ~110 KB animated WebP, decomposes the 4 monoliths, and eliminates all 8 Wave 48 P0/P1 regressions.

**Tech Stack:** Next.js 16.4.6 (Static Export for CF / App Router for local dev), React 19.3, Tailwind CSS 4.3 (`@container` native queries), Hono 4 (`hono`), Cloudflare Workers + Static Assets + Workers KV (`JIUJIE_KV`) + R2 (`jiujie-media`) + optional Cloudflare AI Gateway, Web Crypto API (`crypto.subtle`), Vitest 5.1, Wrangler 4.

## Global Constraints

- **Zero new servers**: 100% within Cloudflare free-tier limits (Static Assets, Workers KV 100k reads / 1k writes per day with write-budget guard, R2 10 GB, optional AI Gateway) and existing LLM/Zhihu endpoints.
- **Visual & contract invariance**: Desktop (`>=640px` 1000px 2-col native Zhihu layout) and Mobile (`<640px` full-bleed native Zhihu App white cards + 8px `#F6F6F6` bands) must remain visually identical; `/9f43195e371087d3851dc52bef644346.txt` (`ade501d813462c135958487aa2e4c03ad251c19c`) and all existing `/api/*` response contracts must remain intact.
- **GitHub local compatibility**: Running `pnpm dev`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm check:submit`, and `pnpm build` in `d:/explore/hackathons/jiujie-roundtable` must pass with zero Cloudflare tooling required.
- **Zero-downtime cutover**: Validate on Cloudflare `wrangler versions upload` preview before routing production traffic; retain `f42b341a-2b29-468f-9993-29ddb74e7955` for 5-second rollback.
- **Shell syntax**: All commands below target Windows PowerShell 5.1 (use `;` and `$LASTEXITCODE`, never `&&` or `||`). Never commit `.env.local` or `concepts_brief.md`.

---

## File Structure Map

### Created Files
- `src/server/runtime.ts` — `RuntimeContext`, `KVNamespaceLike`, `createNodeRuntimeContext`, `createWorkerRuntimeContext`, `getActiveRuntimeContext`
- `src/server/worker.ts` — ~100 KB Hono Cloudflare Worker entrypoint routing `/api/*` and falling through to `env.ASSETS`
- `src/server/handlers/{health,hot-dilemmas,auth-zhihu,roundtable-analyze,roundtable-convene,roundtable-turn,roundtable-card,roundtable-extract,roundtable-open}.ts` — Web-Standard `Request -> Response` handlers
- `src/lib/cache/edge-store.ts` — Unified 3-tier `EdgeStore` (`L1 RAM → L2 KV → L3 caches.default`) with signal-detached Singleflight, SWR, `stale-if-error`, and KV daily write guard
- `src/lib/roundtable/pipeline/open.ts` — Fused SSE DAG (`analyze` || speculative Zhihu search → `seats_ready` → parallel Host/Seat0/Seat1)
- `src/app/api/roundtable/open/route.ts` — 3-line Next.js local proxy for `POST /api/roundtable/open`
- `src/components/ToastHost.tsx` — ~50-line zero-dep accessible toast store & host replacing 48.3 KB `sonner`
- `src/components/LandingShell.tsx` — Lightweight Stage 1 entry shell (lazy-loads `RoundtableSessionShell`)
- `src/components/RoundtableSessionShell.tsx` — Lazy-loaded Stage 2/3 client bundle root
- `src/components/landing/{AskComposerCard,FeaturedRoundtableCard,StarterFeedList,LandingRightRail}.tsx` — Decomposed Stage 1 units
- `src/components/stage/{StageHeaderBar,SpatialArena,ShockSandbox,LeaningCommitBar}.tsx` — Decomposed Stage 2 arena units (single 4-chair `@container` grid)
- `src/components/minutes/{MemoizedTurnCard,MinutesComposer,VoiceToolbar}.tsx` — Decomposed Stage 2 transcript units
- `src/lib/roundtable/{useSessionStore,useTurnEngine,useCardActions}.ts` — Decomposed controller hooks
- `src/lib/roundtable/poster-worker.ts` — Optional `OffscreenCanvas` Web Worker renderer for `card-poster.ts`
- `public/assets/kanshan/*.webp` — 5 animated WebP replacements for the 761 KB GIFs
- `wrangler.jsonc` — Single-source root Cloudflare Workers config (`main`, `assets`, `kv_namespaces`, optional `r2_buckets`)
- `scripts/build-cf-static.mjs` — Pure static `./out` builder (isolates `src/app/api`, excludes `demo.mp4`, verifies ownership TXT/manifest/icon/og-cover)
- `src/lib/cache/__tests__/edge-store.test.ts`, `src/lib/roundtable/__tests__/open-dag.test.ts` — New regression test suites

### Deleted Files
- `src/lib/roundtable/session-store.ts` (344L isolate-local RAM store — replaced by v2-only stateless Web Crypto HMAC)
- `src/lib/cache/edge-cache.ts` (replaced by unified `src/lib/cache/edge-store.ts`)
- `public/assets/kanshan/*.gif` (replaced by animated `.webp` after updating all refs)

### Modified Files
- `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`
- `src/lib/roundtable/seat-token.ts`, `src/lib/zhihu/oauth.ts`, `src/lib/zhihu/client.ts`, `src/lib/llm/client.ts`
- `src/lib/roundtable/pipeline/{analyze,convene,turn,card,index}.ts`
- `src/app/api/**` (thinned to 3-line proxies calling `src/server/handlers/*`)
- `src/lib/roundtable/{useRoundtableController,useRoundtableEffects,useRoundtableStream,useRoundtableVoice,card-poster,presets-meta,types}.ts`
- `src/components/{RoundtableWorkspace,LandingView,RoundtableStage,MinutesPanel,DecisionCardView,KanshanHost}.tsx`
- `scripts/{build-presets,smoke-e2e,pre-submit-check}.mjs`

---

### Task 1: Web-Standard Runtime Context & Web Crypto Security Core

**Files:**
- Create: `src/server/runtime.ts`
- Modify: `src/lib/roundtable/seat-token.ts`
- Modify: `src/lib/zhihu/oauth.ts`
- Delete: `src/lib/roundtable/session-store.ts`
- Test: `src/lib/roundtable/__tests__/seat-token.test.ts`, `src/lib/zhihu/__tests__/oauth.test.ts`

**Interfaces:**
- Produces in `src/server/runtime.ts`:
  ```ts
  export interface KVNamespaceLike {
    get(key: string, type?: "text" | "json"): Promise<unknown>;
    put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
    delete?(key: string): Promise<void>;
  }
  export interface RuntimeContext {
    origin: string;
    env: Record<string, string | undefined>;
    kv?: KVNamespaceLike;
    waitUntil: (promise: Promise<unknown>) => void;
  }
  export function createNodeRuntimeContext(request?: Request): RuntimeContext;
  export function createWorkerRuntimeContext(
    request: Request,
    env: Record<string, unknown>,
    ctx?: { waitUntil?: (p: Promise<unknown>) => void }
  ): RuntimeContext;
  export function runWithRuntimeContext<T>(rt: RuntimeContext, fn: () => Promise<T>): Promise<T>;
  export function getRuntimeEnv(key: string, rt?: RuntimeContext): string | undefined;
  ```
- Produces in `src/lib/roundtable/seat-token.ts` (all Web Crypto async — zero `node:crypto`):
  ```ts
  export type BreakdownDigestInput = Pick<
    DilemmaBreakdown,
    "rawInput" | "summary" | "options" | "topicKind" | "keyFactors" | "sourceQuestionUrl"
  >;
  export async function signRoundtableSeats(seats: RoundtableSeat[], breakdown: BreakdownDigestInput, secretOverride?: string): Promise<string>;
  export async function verifyRoundtableSeatsSignature(seats: RoundtableSeat[], signature: string | undefined, breakdown: BreakdownDigestInput, secretOverride?: string): Promise<boolean>;
  export async function resolveVerifiedRoundtableSeats(params: { seats?: RoundtableSeat[]; seatSignature?: string; breakdown: BreakdownDigestInput; presetId?: string }): Promise<{ ok: true; seats: RoundtableSeat[]; source: "preset" | "hmac_v2" } | { ok: false; status: 400 | 403; error: string }>;
  ```
- Produces in `src/lib/zhihu/oauth.ts` (all Web Crypto async — zero `node:crypto`):
  ```ts
  export async function createSession(expiresInSec: number, user: ZhihuUserProfile, rt?: RuntimeContext): Promise<AuthSession>;
  export async function getSessionVerifiedCrossIsolate(sessionId: string | undefined, rt?: RuntimeContext): Promise<AuthSession | null>;
  export async function revokeSessionCrossIsolate(sessionId: string | undefined, rt?: RuntimeContext): Promise<void>;
  ```

- [ ] **Step 1: Write failing tests for v2-only Web Crypto HMAC & cross-isolate KV revocation**

Add to `src/lib/roundtable/__tests__/seat-token.test.ts`:
```ts
it("rejects legacy v1 signatures and detects topicKind/sourceQuestionUrl tampering in v2", async () => {
  const breakdown = {
    rawInput: "要不要辞职去读研？",
    summary: "辞职读研权衡",
    options: ["辞职读研", "继续工作"],
    topicKind: "personal_choice" as const,
    keyFactors: ["存款", "年龄"],
    sourceQuestionUrl: "https://www.zhihu.com/question/272058469",
  };
  const sig = await signRoundtableSeats(sampleSeats, breakdown);
  expect(sig.startsWith("v2.")).toBe(true);
  expect(await verifyRoundtableSeatsSignature(sampleSeats, sig, breakdown)).toBe(true);
  // Flipping topicKind or sourceQuestionUrl must fail
  expect(
    await verifyRoundtableSeatsSignature(sampleSeats, sig, { ...breakdown, topicKind: "public_debate" })
  ).toBe(false);
  expect(
    await verifyRoundtableSeatsSignature(sampleSeats, sig, {
      ...breakdown,
      sourceQuestionUrl: "https://www.zhihu.com/question/999999999",
    })
  ).toBe(false);
  // Legacy v1 prefix-less signature must be rejected
  expect(await verifyRoundtableSeatsSignature(sampleSeats, sig.slice(3), breakdown)).toBe(false);
});
```

Add to `src/lib/zhihu/__tests__/oauth.test.ts`:
```ts
it("revokes stateless sessions across isolates via RuntimeContext KV binding", async () => {
  const kvMap = new Map<string, string>();
  const rt = {
    origin: "https://jiujie.scholarmatrix.cc.cd",
    env: { APP_SESSION_SECRET: "test-isolated-secret-32-bytes-long!" },
    kv: {
      async get(k: string) { return kvMap.get(k) ?? null; },
      async put(k: string, v: string) { kvMap.set(k, v); },
    },
    waitUntil: (p: Promise<unknown>) => { void p; },
  };
  const session = await createSession(3600, sampleUser, rt);
  expect(await getSessionVerifiedCrossIsolate(session.sessionId, rt)).not.toBeNull();
  await revokeSessionCrossIsolate(session.sessionId, rt);
  // Simulate a fresh isolate by clearing RAM revoked map while keeping KV intact
  clearLocalRevokedCacheForTest();
  expect(await getSessionVerifiedCrossIsolate(session.sessionId, rt)).toBeNull();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/roundtable/__tests__/seat-token.test.ts src/lib/zhihu/__tests__/oauth.test.ts`
Expected: FAIL (sync signatures / missing `revokeSessionCrossIsolate` / v1 still accepted).

- [ ] **Step 3: Implement `src/server/runtime.ts`, Web Crypto `seat-token.ts`, Web Crypto `oauth.ts`, and delete `session-store.ts`**

Implement `src/server/runtime.ts` with `RuntimeContext`, `createNodeRuntimeContext`, `createWorkerRuntimeContext`, `getRuntimeEnv`.
Implement `src/lib/roundtable/seat-token.ts` using `globalThis.crypto.subtle` (`SHA-256` + `HMAC` + constant-time byte XOR comparison), preferring `APP_SESSION_SECRET` / `SESSION_SECRET` / `ROUNDTABLE_SIGNING_SECRET` / `ZHIHU_OAUTH_APP_KEY` (never `ZHIHU_ACCESS_SECRET`), requiring `v2.` prefix and binding `rawInput`, `summary`, `options`, `topicKind`, `keyFactors`, `sourceQuestionUrl`, plus `resolveVerifiedRoundtableSeats` (preset fast-path + v2 HMAC path).
Implement `src/lib/zhihu/oauth.ts` using `globalThis.crypto.subtle` + `Uint8Array` base64url helpers (zero `Buffer` / `node:crypto`), writing revocations to `rt.kv` (fallback `caches.default` + RAM) and verifying in `getSessionVerifiedCrossIsolate`.
Delete `src/lib/roundtable/session-store.ts` and its obsolete RAM-store test `src/lib/roundtable/__tests__/session-store.test.ts` (moving any still-relevant preset/HMAC verification assertions into `seat-token.test.ts`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/roundtable/__tests__/seat-token.test.ts src/lib/zhihu/__tests__/oauth.test.ts`
Expected: PASS (0 `node:crypto` imports in `seat-token.ts` or `oauth.ts`).

- [ ] **Step 5: Commit**

Run: `git add -A src/server/runtime.ts src/lib/roundtable/seat-token.ts src/lib/roundtable/session-store.ts src/lib/zhihu/oauth.ts src/lib/roundtable/__tests__/seat-token.test.ts src/lib/roundtable/__tests__/session-store.test.ts src/lib/zhihu/__tests__/oauth.test.ts; git commit -m "feat(security): migrate seat HMAC & OAuth to Web Crypto v2 + KV revocation"`

---

### Task 2: Unified 3-Tier `EdgeStore` (`L1 RAM → L2 KV → L3 caches.default`) & Signal-Detached Singleflight

**Files:**
- Create: `src/lib/cache/edge-store.ts`
- Delete: `src/lib/cache/edge-cache.ts`, `src/lib/cache/__tests__/edge-cache.test.ts`
- Modify: `src/lib/zhihu/client.ts`
- Test: `src/lib/cache/__tests__/edge-store.test.ts`, `src/lib/zhihu/__tests__/client.test.ts`

**Interfaces:**
- Consumes: `RuntimeContext`, `KVNamespaceLike` from `src/server/runtime.ts`
- Produces in `src/lib/cache/edge-store.ts`:
  ```ts
  export type EdgeStoreStatus = "HIT_L1" | "HIT_KV" | "HIT_EDGE" | "STALE_L1" | "STALE_KV" | "STALE_EDGE" | "MISS" | "STALE_ERROR";
  export interface EdgeStoreOptions<T> {
    namespace: string;
    key: string;
    freshTtlMs: number;
    staleTtlMs?: number;
    errorStaleTtlMs?: number;
    useKv?: boolean;
    kvMinTtlSec?: number;
    loaderTimeoutMs?: number;
    callerSignal?: AbortSignal;
    rt?: RuntimeContext;
    shouldCache?: (value: T) => boolean;
  }
  export async function loadWithEdgeStore<T>(
    options: EdgeStoreOptions<T>,
    loader: (sharedSignal: AbortSignal) => Promise<T>
  ): Promise<{ value: T; cacheStatus: EdgeStoreStatus }>;
  export async function putEdgeStoreValue<T>(namespace: string, key: string, value: T, ttlSec: number, rt?: RuntimeContext): Promise<void>;
  export async function getEdgeStoreValue<T>(namespace: string, key: string, rt?: RuntimeContext): Promise<T | null>;
  ```

- [ ] **Step 1: Write failing tests for signal-detached Singleflight, SWR `waitUntil` survival, KV tier & daily write guard**

Create `src/lib/cache/__tests__/edge-store.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { loadWithEdgeStore, resetEdgeStoreForTest } from "../edge-store";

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

    const pA = loadWithEdgeStore({ namespace: "sf_test", key: "k1", freshTtlMs: 5000, callerSignal: ctrlA.signal }, loader);
    const pB = loadWithEdgeStore({ namespace: "sf_test", key: "k1", freshTtlMs: 5000, callerSignal: ctrlB.signal }, loader);
    ctrlA.abort();

    await expect(pA).rejects.toThrow(/abort/i);
    const resB = await pB;
    expect(resB.value).toEqual({ ok: true, n: 1 });
    expect(loaderCalls).toBe(1);
  });

  it("reads from L2 KV cross-isolate and serves STALE_ERROR when upstream throws", async () => {
    resetEdgeStoreForTest();
    const kvBacking = new Map<string, string>();
    const rt = {
      origin: "https://jiujie.scholarmatrix.cc.cd",
      env: {},
      kv: {
        async get(k: string) { return kvBacking.get(k) ?? null; },
        async put(k: string, v: string) { kvBacking.set(k, v); },
      },
      waitUntil: (p: Promise<unknown>) => { void p; },
    };

    const first = await loadWithEdgeStore(
      { namespace: "kv_ns", key: "hot", freshTtlMs: 100, staleTtlMs: 5000, errorStaleTtlMs: 60000, useKv: true, rt },
      async () => ({ items: ["A"] })
    );
    expect(first.cacheStatus).toBe("MISS");

    // Simulate a second isolate (clear L1 only, keep KV)
    resetEdgeStoreForTest({ preserveKv: true });
    const second = await loadWithEdgeStore(
      { namespace: "kv_ns", key: "hot", freshTtlMs: 100, staleTtlMs: 5000, errorStaleTtlMs: 60000, useKv: true, rt },
      async () => { throw new Error("should not call"); }
    );
    expect(second.cacheStatus).toBe("HIT_KV");
    expect(second.value).toEqual({ items: ["A"] });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/cache/__tests__/edge-store.test.ts`
Expected: FAIL (module `../edge-store` not found).

- [ ] **Step 3: Implement `src/lib/cache/edge-store.ts` and wire `src/lib/zhihu/client.ts`**

Implement `edge-store.ts` using Web Crypto `crypto.subtle.digest("SHA-256", ...)` (zero `node:crypto`), 3-tier lookup (`L1 → KV → caches.default`), independent timeout `AbortController` inside Singleflight & `waitUntil` SWR, caller-only `raceWithAbort(sharedPromise, callerSignal)`, and an isolate daily KV write budget guard (caps KV writes at 850/day UTC, gracefully falling back to L1 + `caches.default`).
Update `src/lib/zhihu/client.ts` to replace its 5 separate RAM LRU maps + `edge-cache.ts` calls with `loadWithEdgeStore` passing `rt` (real origin + KV) and `useKv: true` for `zhihuSearch`, `getQuestionAnswers`, `getHotList`, `askZhida`, and `recommendQuestions`.
Delete `src/lib/cache/edge-cache.ts` and `src/lib/cache/__tests__/edge-cache.test.ts`.

- [ ] **Step 4: Run cache & Zhihu tests to verify pass**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/cache src/lib/zhihu`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add -A src/lib/cache src/lib/zhihu/client.ts; git commit -m "feat(cache): unify 3-tier EdgeStore with KV and signal-detached Singleflight"`

---

### Task 3: LLM Zero-Double-Billing Failover, Turn Whitelist Injection & Fast Parallel Card Generation

**Files:**
- Modify: `src/lib/llm/client.ts`
- Modify: `src/lib/roundtable/pipeline/turn.ts`
- Modify: `src/lib/roundtable/pipeline/card.ts`
- Test: `src/lib/llm/__tests__/client.test.ts`, `src/lib/roundtable/__tests__/pipeline.test.ts`

**Interfaces:**
- Produces in `src/lib/llm/client.ts`:
  - Removes fixed-delay non-streaming double-billing hedging (`runHedgedDualEndpoint` replaced by circuit-breaker-aware sequential primary → fallback with 1 retry on transient 5xx/429 per endpoint)
  - Adds `streamTtftFailoverMs` (default `8000`ms) inside `streamComplete`: if primary emits 0 tokens before `streamTtftFailoverMs`, aborts primary and seamlessly streams from fallback
  - Records circuit-breaker success/failure inside `completeJson` retries
  - Supports optional `LLM_GATEWAY_BASE_URL` env var (rewrites base URL cleanly for Cloudflare AI Gateway)

- [ ] **Step 1: Write failing tests proving zero double-billing on slow non-streaming calls & 8s TTFT stream failover**

Add to `src/lib/llm/__tests__/client.test.ts`:
```ts
it("does NOT double-bill fallback during a slow but healthy non-streaming primary call", async () => {
  const fetchMock = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 80));
    return new Response(JSON.stringify({ choices: [{ message: { content: "primary-ok" }, finish_reason: "stop" }] }), { status: 200 });
  });
  const client = new LlmClient({
    primary: { baseUrl: "https://p.example/v1", apiKey: "k1", model: "m1" },
    fallback: { baseUrl: "https://f.example/v1", apiKey: "k2", model: "m2" },
    fetchImpl: fetchMock as typeof fetch,
  });
  const text = await client.complete([{ role: "user", content: "hi" }], { timeoutMs: 2000 });
  expect(text).toBe("primary-ok");
  expect(fetchMock).toHaveBeenCalledTimes(1); // Strictly 1 upstream call!
});

it("fails over streamComplete to fallback when primary emits zero tokens past TTFT budget", async () => {
  let calls = 0;
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    if (String(url).includes("p.example")) {
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    }
    const sse = 'data: {"choices":[{"delta":{"content":"fallback-stream"}}]}\n\ndata: [DONE]\n\n';
    return new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } });
  });
  const client = new LlmClient({
    primary: { baseUrl: "https://p.example/v1", apiKey: "k1", model: "m1" },
    fallback: { baseUrl: "https://f.example/v1", apiKey: "k2", model: "m2" },
    streamTtftFailoverMs: 60,
    fetchImpl: fetchMock as typeof fetch,
  });
  let out = "";
  for await (const delta of client.streamComplete([{ role: "user", content: "hi" }])) {
    out += delta;
  }
  expect(out).toBe("fallback-stream");
  expect(calls).toBe(2);
});
```

- [ ] **Step 2: Run LLM tests to verify they fail**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/llm/__tests__/client.test.ts`
Expected: FAIL (`streamTtftFailoverMs` not supported / old hedging test behavior).

- [ ] **Step 3: Implement LLM client fixes, `turn.ts` numeric whitelist prompt injection, and `card.ts` fast parallel split**

1. In `src/lib/llm/client.ts`: remove `runHedgedDualEndpoint`; implement circuit-breaker-tracked primary → fallback with transient 5xx/429 retry; add `streamTtftFailoverMs` (default `8000`) to `streamComplete`; wire `recordEndpointSuccess`/`recordEndpointFailure` into `completeJson` retry; support `LLM_GATEWAY_BASE_URL` prefixing.
2. In `src/lib/roundtable/pipeline/turn.ts`: extract allowed numeric tokens from seat experiences via `extractQuantitativeTokens` and inject a crisp 1-line `允许引用的原帖数字白名单` constraint into the seat prompt so first-pass outputs match `findUnsupportedQuantitativeClaims` without triggering +2.5s repair.
3. In `src/lib/roundtable/pipeline/card.ts`: trim duplicate quotes already present in `turns`, and split synthesis into 2 parallel `tier: "fast"` JSON calls (`[consensus/disagreements/blindSpots/hostNote, futureLetters/decisionGates/nextStepActions]`) with automatic fallback to single-call synthesis if either half fails.

- [ ] **Step 4: Run LLM & pipeline tests to verify pass**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/llm src/lib/roundtable/__tests__/pipeline.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/lib/llm/client.ts src/lib/llm/__tests__/client.test.ts src/lib/roundtable/pipeline/turn.ts src/lib/roundtable/pipeline/card.ts src/lib/roundtable/__tests__/pipeline.test.ts; git commit -m "perf(llm): eliminate double-billing hedging, add 8s stream TTFT failover & parallel card"`

---

### Task 4: Fused Single-Stream SSE DAG (`POST /api/roundtable/open`) & 11 Web-Standard Handlers + Next.js Thin Proxies

**Files:**
- Create: `src/lib/roundtable/pipeline/open.ts`
- Create: `src/server/handlers/{health,hot-dilemmas,auth-zhihu,roundtable-analyze,roundtable-convene,roundtable-turn,roundtable-card,roundtable-extract,roundtable-open}.ts`
- Create: `src/app/api/roundtable/open/route.ts`
- Modify: `src/app/api/{health,hot-dilemmas}/route.ts`, `src/app/api/auth/zhihu/{login,callback,me,logout}/route.ts`, `src/app/api/roundtable/{analyze,convene,turn,card,extract}/route.ts`
- Test: `src/lib/roundtable/__tests__/open-dag.test.ts`, `src/app/api/__tests__/platform-routes.test.ts`, `src/app/api/roundtable/__tests__/routes.test.ts`

**Interfaces:**
- Consumes: `RuntimeContext` (`src/server/runtime.ts`), `loadWithEdgeStore` (`src/lib/cache/edge-store.ts`), Web Crypto `seat-token.ts` & `oauth.ts`
- Produces in `src/lib/roundtable/pipeline/open.ts`:
  ```ts
  export type OpenStreamEvent =
    | { type: "safety_block"; safety: SafetyCheckResult }
    | { type: "breakdown_ready"; breakdown: DilemmaBreakdown; mode: "llm" | "heuristic" | "preset"; edgeCache: string }
    | { type: "seats_ready"; seats: RoundtableSeat[]; sources: ZhihuSourceRecord[]; seatSignature: string; evidenceAudit: EvidenceAudit; mode: string; degradedReason?: string }
    | TurnStreamEvent
    | { type: "done"; roundIndex: number }
    | { type: "error"; message: string };
  export async function* streamOpenRoundtable(input: {
    rawInput: string;
    questionUrl?: string;
    preferredTopicKind?: TopicKind;
    followUpNote?: string;
    preferPresetId?: string;
    toneMode?: "calm" | "warm_night";
    rt?: RuntimeContext;
    signal?: AbortSignal;
  }): AsyncGenerator<OpenStreamEvent>;
  ```
- Produces in `src/server/handlers/*.ts`: All 11 Web Fetch handlers `(request: Request, rt: RuntimeContext) => Promise<Response>` with:
  - `auth-zhihu.ts`: `handleAuthMe` awaits `getSessionVerifiedCrossIsolate(sid, rt)`; `handleAuthLogout` awaits `revokeSessionCrossIsolate(sid, rt)`.
  - `roundtable-convene.ts`: includes normalized `followUpNote` and `userProfile` in cache key and calls `loadWithEdgeStore` with signal-detached loader.
  - `roundtable-turn.ts`: accepts optional `toneMode: "warm_night"` body field so system cue never enters `userMessage`.

- [ ] **Step 1: Write failing tests for fused `/api/roundtable/open` SSE DAG ordering & `convene` cache key isolation**

Create `src/lib/roundtable/__tests__/open-dag.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { streamOpenRoundtable } from "../pipeline/open";

describe("streamOpenRoundtable fused SSE DAG", () => {
  it("streams breakdown_ready -> seats_ready -> opening turns -> done for preset fast-path", async () => {
    const events: string[] = [];
    for await (const ev of streamOpenRoundtable({
      rawInput: "二战考研还是直接找工作？",
      preferPresetId: "ky-vs-work",
    })) {
      events.push(ev.type);
    }
    expect(events[0]).toBe("breakdown_ready");
    expect(events[1]).toBe("seats_ready");
    expect(events).toContain("turn_done");
    expect(events[events.length - 1]).toBe("done");
  });

  it("emits safety_block immediately without invoking convene or turns on crisis text", async () => {
    const events: string[] = [];
    for await (const ev of streamOpenRoundtable({ rawInput: "我不想活了想自杀" })) {
      events.push(ev.type);
    }
    expect(events).toEqual(["safety_block"]);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/roundtable/__tests__/open-dag.test.ts`
Expected: FAIL (`../pipeline/open` not found).

- [ ] **Step 3: Implement `src/lib/roundtable/pipeline/open.ts`, all 11 `src/server/handlers/*.ts`, and thin `src/app/api/**/route.ts` proxies**

1. Implement `open.ts`: safety check → preset 0ms fast-path OR parallel `[analyzeDilemma, speculative zhihuSearch from heuristicBreakdown]` → emit `breakdown_ready` → convene 4 seats (reusing speculative results) + `signRoundtableSeats(seats, breakdown)` → emit `seats_ready` → launch Host + Seat 0 + Seat 1 concurrently and yield `TurnStreamEvent`s → emit `done`.
2. Implement all 11 Web-Standard handlers in `src/server/handlers/*.ts` using `Response.json(...)` and `new Response(stream, ...)` (zero `next/server` imports!), wiring `EdgeStore` (`useKv: true`), `getSessionVerifiedCrossIsolate`, `revokeSessionCrossIsolate`, `followUpNote`/`userProfile` in `convene` cache key, `toneMode: "warm_night"` in `turn`, and 10s SSE `: keepalive\n\n` heartbeats.
3. Thin every `src/app/api/**/route.ts` (including new `src/app/api/roundtable/open/route.ts`) to 3 lines calling `createNodeRuntimeContext(request)` + the corresponding handler.

- [ ] **Step 4: Run all API & DAG tests to verify pass**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/app/api src/lib/roundtable/__tests__/open-dag.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add -A src/lib/roundtable/pipeline/open.ts src/server/handlers src/app/api src/lib/roundtable/__tests__/open-dag.test.ts; git commit -m "feat(api): add fused /api/roundtable/open SSE DAG & Web-Standard handlers"`

---

### Task 5: ~100 KB Hono Cloudflare Worker, Root `wrangler.jsonc` & Pure Static Export Pipeline

**Files:**
- Modify: `package.json` (add `hono`, `build:cf`, `deploy:cf:preview`, `deploy:cf`)
- Modify: `next.config.ts` (add `STATIC_EXPORT=1` branch with `output: "export"` + `images: { unoptimized: true }`)
- Create: `src/server/worker.ts`
- Create: `wrangler.jsonc`
- Create: `scripts/build-cf-static.mjs`

**Interfaces:**
- Consumes: All 11 handlers from `src/server/handlers/*` + `createWorkerRuntimeContext` from `src/server/runtime.ts`
- Produces:
  - `pnpm build:cf` → outputs pure static `./out/` (with `index.html`, `9f43195e371087d3851dc52bef644346.txt`, `manifest.webmanifest`, `icon.svg`, `og-cover.png`, WebP assets, excluding `demo.mp4`) and verifies Hono Worker bundle via `wrangler deploy --dry-run --outdir=.cf-worker-out` (`< 250 KB` raw!).

- [ ] **Step 1: Install `hono` and add scripts to `package.json`**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; pnpm add hono`
Add scripts to `package.json`:
```json
"build:cf": "node scripts/build-cf-static.mjs",
"deploy:cf:preview": "npx wrangler versions upload",
"deploy:cf": "npx wrangler deploy"
```

- [ ] **Step 2: Create `src/server/worker.ts` & root `wrangler.jsonc`**

`src/server/worker.ts`:
```ts
import { Hono } from "hono";
import { createWorkerRuntimeContext } from "./runtime";
import { handleHealth } from "./handlers/health";
import { handleHotDilemmas } from "./handlers/hot-dilemmas";
import { handleAuthCallback, handleAuthLogin, handleAuthLogout, handleAuthMe } from "./handlers/auth-zhihu";
import { handleAnalyze } from "./handlers/roundtable-analyze";
import { handleConvene } from "./handlers/roundtable-convene";
import { handleTurn } from "./handlers/roundtable-turn";
import { handleCard } from "./handlers/roundtable-card";
import { handleExtract } from "./handlers/roundtable-extract";
import { handleOpen } from "./handlers/roundtable-open";

type Bindings = {
  ASSETS: { fetch(req: Request): Promise<Response> };
  JIUJIE_KV?: KVNamespace;
  [key: string]: unknown;
};

const app = new Hono<{ Bindings: Bindings }>();

const wrap =
  (fn: (req: Request, rt: ReturnType<typeof createWorkerRuntimeContext>) => Promise<Response>) =>
  (c: { req: { raw: Request }; env: Bindings; executionCtx?: ExecutionContext }) =>
    fn(c.req.raw, createWorkerRuntimeContext(c.req.raw, c.env, c.executionCtx));

app.get("/api/health", wrap(handleHealth));
app.get("/api/hot-dilemmas", wrap(handleHotDilemmas));
app.get("/api/auth/zhihu/login", wrap(handleAuthLogin));
app.get("/api/auth/zhihu/callback", wrap(handleAuthCallback));
app.get("/api/auth/zhihu/me", wrap(handleAuthMe));
app.post("/api/auth/zhihu/logout", wrap(handleAuthLogout));
app.post("/api/roundtable/analyze", wrap(handleAnalyze));
app.post("/api/roundtable/convene", wrap(handleConvene));
app.post("/api/roundtable/turn", wrap(handleTurn));
app.post("/api/roundtable/card", wrap(handleCard));
app.post("/api/roundtable/extract", wrap(handleExtract));
app.post("/api/roundtable/open", wrap(handleOpen));

app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
```

Root `wrangler.jsonc` (with `assets.directory = "./out"`, `assets.run_worker_first = ["/api/*"]`, `compatibility_flags = ["nodejs_compat"]`, plus `kv_namespaces` binding `JIUJIE_KV` populated in Task 9). Also add `out/` and `.cf-worker-out/` to `.gitignore`.

- [ ] **Step 3: Implement `STATIC_EXPORT=1` in `next.config.ts` and `scripts/build-cf-static.mjs`**

`scripts/build-cf-static.mjs` runs `STATIC_EXPORT=1 next build` cleanly (temporarily isolating `src/app/api` into a sibling temp path outside `src/app` inside a `try/finally` with guaranteed restore, or using `pageExtensions: ["tsx"]` if verified clean with `manifest.ts`!), deletes `out/demo.mp4` if copied from `public/`, writes `out/_headers` with Cloudflare Static Assets cache headers (`/` `max-age=120, s-maxage=3600`, `/_next/static/*` `immutable`, security headers), and asserts `out/index.html` + `out/9f43195e371087d3851dc52bef644346.txt` exist.

- [ ] **Step 4: Run `pnpm build` (local) AND `pnpm build:cf` + `wrangler deploy --dry-run`**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; pnpm build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build:cf; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx wrangler deploy --dry-run --outdir=.cf-worker-out; exit $LASTEXITCODE`
Expected: Both PASS; `.cf-worker-out/worker.js` raw size `< 250 KB` (vs 4.26 MB OpenNext!).

- [ ] **Step 5: Commit**

Run: `git add package.json pnpm-lock.yaml next.config.ts .gitignore src/server/worker.ts wrangler.jsonc scripts/build-cf-static.mjs; git commit -m "feat(edge): add ~100KB Hono Cloudflare Worker & pure static export build"`

---

### Task 6: Frontend Wave 48 Bug Sweeps, `@container` Single-Tree Arena & Web Worker Poster

**Files:**
- Create: `src/components/minutes/{MemoizedTurnCard,MinutesComposer,VoiceToolbar}.tsx`
- Create: `src/components/stage/{StageHeaderBar,SpatialArena,ShockSandbox,LeaningCommitBar}.tsx`
- Create: `src/lib/roundtable/poster-worker.ts`
- Modify: `src/components/{MinutesPanel,RoundtableStage,DecisionCardView}.tsx`
- Modify: `src/lib/roundtable/{useRoundtableEffects,useRoundtableStream,card-poster}.ts`
- Test: `src/lib/roundtable/__tests__/session.test.ts`, `src/lib/roundtable/__tests__/card-export.test.ts`, `src/lib/roundtable/__tests__/client-helpers.test.ts`

**Interfaces:**
- Produces in `MinutesComposer.tsx`: props `{ disabled, targetSeatLabel, placeholder, draftRestore?: { seq: number; text: string }, onSubmitDraft: (text: string) => void, onClearTarget: () => void }`; IME-safe `onKeyDown` (`!e.nativeEvent.isComposing && e.keyCode !== 229`).
- Produces in `card-poster.ts`: `isInlinePosterPreviewPreferred(ua?: string)` detecting `MicroMessenger|ZhihuHybrid|osee2unifiedRelease|Lark|BytedanceWebview|xhs|CriOS|EdgiOS|FxiOS` + Safari iOS; `renderCardPosterDataUrl()` using `poster-worker.ts` `OffscreenCanvas` when available with main-thread fallback.

- [ ] **Step 1: Write failing tests for Zhihu Android WebView detection & `clearVersion` anti-resurrection**

Add to `src/lib/roundtable/__tests__/card-export.test.ts`:
```ts
it("detects Zhihu Android WebView, WeChat, Lark, and iOS Chrome for inline long-press poster modal", () => {
  expect(isInlinePosterPreviewPreferred("Mozilla/5.0 (Linux; Android 14) ZhihuHybrid osee2unifiedRelease/10.5")).toBe(true);
  expect(isInlinePosterPreviewPreferred("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) CriOS/124.0 Mobile/15E148 Safari/604.1")).toBe(true);
  expect(isInlinePosterPreviewPreferred("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36")).toBe(false);
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/roundtable/__tests__/card-export.test.ts`
Expected: FAIL (`ZhihuHybrid` returns `false`).

- [ ] **Step 3: Implement all 5 frontend bug fixes & Stage 2/Minutes decomposition**

1. Extract `MinutesComposer.tsx`, `MemoizedTurnCard.tsx` (`content-visibility: auto; contain-intrinsic-size: 160px`), `VoiceToolbar.tsx`; wire `draftRestore` on error/safety_block, IME `isComposing` guard, ref-stabilized submit callback, and pass `toneMode: "warm_night"` cleanly without mutating user bubble text.
2. Fix `useRoundtableEffects.ts`: pure trailing 500ms `setTimeout` debounce (effect cleanup only `clearTimeout`, NEVER `flushNow()`), flush on `pagehide` / `visibilitychange(hidden)`, guard with monotonic `clearVersionRef` incremented by `clearActiveSession`.
3. Fix `useRoundtableStream.ts`: add `visibilitychange` listener converting queued RAF to 32ms `setTimeout` when hidden; call `flushPendingDeltas()` before returning on `AbortError`/timeout.
4. Decompose `RoundtableStage.tsx` into `StageHeaderBar`, `SpatialArena`, `ShockSandbox`, `LeaningCommitBar`; delete JS `ResizeObserver` (`620px`/`700px`) and use a single 4-chair DOM tree rearranged by Tailwind v4 `@container` + `@[580px]:` CSS Grid (desktop outer grid `min-[1200px]:grid-cols-12` so Windows 1140px never collapses).
5. Expand `isInlinePosterPreviewPreferred(ua)` in `card-poster.ts`, add `poster-worker.ts` `OffscreenCanvas` path with sync fallback, and add `Escape` / focus-trap / body scroll-lock to the preview modal in `DecisionCardView.tsx`.

- [ ] **Step 4: Run frontend unit tests & typecheck**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx vitest run src/lib/roundtable/__tests__; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm typecheck; exit $LASTEXITCODE`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add -A src/components/minutes src/components/stage src/components/MinutesPanel.tsx src/components/RoundtableStage.tsx src/components/DecisionCardView.tsx src/lib/roundtable/useRoundtableEffects.ts src/lib/roundtable/useRoundtableStream.ts src/lib/roundtable/card-poster.ts src/lib/roundtable/poster-worker.ts src/lib/roundtable/__tests__; git commit -m "fix(frontend): resolve Wave 48 regressions, @container 4-chair arena & Zhihu WebView poster"`

---

### Task 7: Stage 1/2 Physical Bundle Split, Zero-Dep `<ToastHost />`, GIF→WebP (-85%) & Controller Decomposition

**Files:**
- Create: `src/components/ToastHost.tsx`, `src/components/LandingShell.tsx`, `src/components/RoundtableSessionShell.tsx`
- Create: `src/components/landing/{AskComposerCard,FeaturedRoundtableCard,StarterFeedList,LandingRightRail}.tsx`
- Create: `src/lib/roundtable/{useSessionStore,useTurnEngine,useCardActions}.ts`
- Create: `public/assets/kanshan/*.webp` (converted from `.gif`) & delete `public/assets/kanshan/*.gif`
- Modify: `src/app/layout.tsx`, `src/app/page.tsx`, `src/components/{RoundtableWorkspace,LandingView,KanshanHost}.tsx`, `src/lib/roundtable/useRoundtableController.ts`, `scripts/build-presets.mjs`, `package.json` (remove `sonner`)

**Interfaces:**
- Produces in `src/components/ToastHost.tsx`: drop-in `toast(msg, opts?)`, `toast.success(msg, opts?)`, `toast.error(msg, opts?)` compatible with all existing call sites, ~50 LOC zero external deps.
- Produces in `src/components/LandingShell.tsx`: lightweight Stage 1 client root that dynamically imports `RoundtableSessionShell` on first roundtable entry, active session resume, or `?starter=`/`?q=`/`#card=` deep link (idle-prefetched after first paint).

- [ ] **Step 1: Convert 5 Kanshan GIFs (761 KB) to animated WebP (~110 KB) and update references**

Run a short Node/ffmpeg conversion script (using available `ffmpeg` or `sharp`/`gif2webp` — verify tool availability first) to generate `public/assets/kanshan/{think,welcome,wave,cheer,shock}.webp`, verify each plays smoothly and total size `<= 150 KB`, update `KanshanHost.tsx` & `LandingView.tsx` paths to `.webp`, and remove the old `.gif` files.

- [ ] **Step 2: Replace 48.3 KB `sonner` with zero-dep `ToastHost.tsx` & decompose `LandingView` + `useRoundtableController`**

1. Implement `src/components/ToastHost.tsx` (matching Zhihu card toast look, action button support, `aria-live="polite"`) and switch all `import { toast } from "sonner"` imports across `src/` to `@/components/ToastHost`; remove `sonner` from `package.json`.
2. Split `LandingView.tsx` into `AskComposerCard`, `FeaturedRoundtableCard`, `StarterFeedList`, `LandingRightRail`.
3. Split `useRoundtableController.ts` (1,798L) into `useSessionStore`, `useTurnEngine`, `useCardActions`, and make `useRoundtableVoice` lazy-loaded on first audio click.
4. Wire `src/app/page.tsx` → `<LandingShell />` with `next/dynamic(() => import("./RoundtableSessionShell"), { ssr: false })` so `/` ships **zero** Stage 2/3 orchestration JS (`useRoundtableController`, `bias-mirror`, `useRoundtableVoice`, `roundtable-reducer`, `reverse-question`, `similarity`) on first load!
5. Update `scripts/build-presets.mjs` to auto-verify/sync `presets-meta.ts` against `data/presets/starters.json`.

- [ ] **Step 3: Verify homepage first-load JS dropped by ~150+ KB and all tests pass**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build; exit $LASTEXITCODE`
Expected: PASS; `/` first-load client JS `<= 640 KB` raw (down from 789 KB); Kanshan media `<= 150 KB` (down from 761 KB).

- [ ] **Step 4: Commit**

Run: `git add -A; git reset -- .env.local concepts_brief.md; git commit -m "perf(frontend): Stage 1/2 split, zero-dep toast, GIF->WebP -85% & monolith cleanup"`

---

### Task 8: Wire Frontend to Fused `POST /api/roundtable/open` Single-Stream DAG & Full Local Gate

**Files:**
- Modify: `src/lib/roundtable/useTurnEngine.ts` (and `useRoundtableStream.ts` SSE parser to handle `breakdown_ready` & `seats_ready`)
- Modify: `scripts/smoke-e2e.mjs` (add Check #10 verifying fused `POST /api/roundtable/open` SSE DAG)
- Modify: `scripts/pre-submit-check.mjs` (verify `wrangler.jsonc` & no leaked secrets)

- [ ] **Step 1: Wire `useTurnEngine.ts` cold-start submission to `POST /api/roundtable/open`**

When user submits a new custom dilemma (or clicks a hot-list item without cached breakdown+seats), call `POST /api/roundtable/open` in a single SSE stream:
- On `breakdown_ready`: dispatch `ANALYZE_DONE` immediately (shows Stage 2 warmup lobby at ~1.2s!)
- On `seats_ready`: dispatch `CONVENE_DONE` immediately (renders 4 seats at ~2.0s!)
- On `turn_preparing`/`turn_start`/`turn_delta`/`turn_done`: feed directly into the existing RAF-batched stream state!
- On network/404 fallback: cleanly falls back to legacy `/analyze → /convene → /turn`.

- [ ] **Step 2: Add Check #10 to `scripts/smoke-e2e.mjs` for `POST /api/roundtable/open`**

Verify `POST /api/roundtable/open` emits `breakdown_ready`, `seats_ready`, at least 1 `turn_done`, and `done` over SSE.

- [ ] **Step 3: Run ALL local quality & dual-build gates**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm check:submit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build:cf; exit $LASTEXITCODE`
Expected: 100% PASS (all 280+ tests green, both Next.js build & CF Static Export + Hono Worker dry-run green).

- [ ] **Step 4: Commit & push to `origin/main`**

Run: `git add -A; git reset -- .env.local concepts_brief.md; git commit -m "feat(dag): wire frontend to fused /api/roundtable/open SSE stream & add E2E check"; git push origin master:main`

---

### Task 9: Provision Free Cloudflare KV & R2, Zero-Downtime Preview Verify, Cutover & Empirical Benchmark

**Files:**
- Modify: `wrangler.jsonc` (insert real `JIUJIE_KV` namespace ID)

- [ ] **Step 1: Provision dedicated `JIUJIE_KV` namespace and `jiujie-media` R2 bucket (0 cost)**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx wrangler kv namespace create JIUJIE_KV; npx wrangler r2 bucket create jiujie-media; npx wrangler r2 object put jiujie-media/demo.mp4 --file=public/demo.mp4 --content-type=video/mp4 --remote`
Record the returned `JIUJIE_KV` `id` into root `wrangler.jsonc`, and commit `wrangler.jsonc` (contains only non-secret public namespace ID).

- [ ] **Step 2: Upload preview version (zero downtime!) and verify preview URL**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; pnpm build:cf; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx wrangler versions upload --preview-alias=vnext`
Verify against preview URL:
1. `GET /9f43195e371087d3851dc52bef644346.txt` → HTTP 200 & exact body `ade501d813462c135958487aa2e4c03ad251c19c`.
2. `node scripts/smoke-e2e.mjs --base-url=<preview-url>` → **10/10 PASS**.

- [ ] **Step 3: Promote to production (`jiujie.scholarmatrix.cc.cd`) and run empirical BEFORE (`f880db5`) vs AFTER benchmark**

Run: `Set-Location 'd:\explore\hackathons\jiujie-roundtable'; npx wrangler deploy`
Verify live against `https://jiujie.scholarmatrix.cc.cd`:
1. `GET /9f43195e371087d3851dc52bef644346.txt` → HTTP 200.
2. `node scripts/smoke-e2e.mjs --base-url=https://jiujie.scholarmatrix.cc.cd` → **10/10 PASS**.
3. Measure & report exact BEFORE (`f880db5`) vs AFTER table:
   - `GET /` cold & warm TTFB (Static Assets vs OpenNext 860–2256ms)
   - Worker bundle size (`~100–200 KB` vs `4.26 MB`) & cold start ms
   - Live `/` first-load JS bytes (vs `789 KB raw / 250 KB gz`) & Kanshan media bytes (vs `761 KB`)
   - Cross-isolate `HIT_KV` on repeat `/analyze` & `/convene` + `GET /api/hot-dilemmas`
   - Cold `POST /api/roundtable/open` TTFT & total opening latency (vs 16.4s legacy 3-hop)
4. Visually inspect `https://jiujie.scholarmatrix.cc.cd` at `360×780` (mobile) and `1440×900` (desktop) via browser subagent to prove 0 visual regressions, 0 horizontal overflow, and 0 console errors!
