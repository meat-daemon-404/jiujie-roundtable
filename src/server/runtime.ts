export interface KVNamespaceLike {
  get(key: string, type?: "text" | "json"): Promise<unknown>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface ExecutionContextLike {
  waitUntil?: (promise: Promise<unknown>) => void;
}

export interface RuntimeContext {
  origin: string;
  env: Record<string, string | undefined>;
  kv?: KVNamespaceLike;
  waitUntil: (promise: Promise<unknown>) => void;
  isEdge?: boolean;
}

const DEFAULT_PUBLIC_ORIGIN = "https://jiujie.scholarmatrix.cc.cd";
const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

const globalForRuntime = globalThis as unknown as {
  __jiujieActiveRuntimeContext?: RuntimeContext;
};

function parseValidOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname &&
      parsed.origin !== "null"
    ) {
      return parsed.origin.toLowerCase();
    }
  } catch {
    return null;
  }
  return null;
}

function isLocalHostname(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0";
  } catch {
    return true;
  }
}

function resolveOriginFromParts(
  request: Request | undefined,
  env: Record<string, string | undefined>
): string {
  if (request) {
    const parsedReq = parseValidOrigin(request.url);
    if (parsedReq && !isLocalHostname(parsedReq)) {
      return parsedReq;
    }
  }
  for (const candidate of [env.APP_PUBLIC_ORIGIN, env.NEXT_PUBLIC_SITE_URL]) {
    const parsed = parseValidOrigin(candidate);
    if (parsed && !isLocalHostname(parsed)) {
      return parsed;
    }
  }
  if (request) {
    const parsedReq = parseValidOrigin(request.url);
    if (parsedReq) {
      return parsedReq;
    }
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

function extractStringEnv(rawEnv: Record<string, unknown> | undefined): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (typeof process !== "undefined" && process.env) {
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === "string") {
        out[k] = v;
      }
    }
  }
  if (rawEnv) {
    for (const [k, v] of Object.entries(rawEnv)) {
      if (typeof v === "string") {
        out[k] = v;
      }
    }
  }
  return out;
}

function extractKvBinding(rawEnv: Record<string, unknown> | undefined): KVNamespaceLike | undefined {
  const candidate = rawEnv?.JIUJIE_KV;
  if (
    candidate &&
    typeof candidate === "object" &&
    typeof (candidate as KVNamespaceLike).get === "function" &&
    typeof (candidate as KVNamespaceLike).put === "function"
  ) {
    return candidate as KVNamespaceLike;
  }
  return undefined;
}

export function createNodeRuntimeContext(request?: Request): RuntimeContext {
  const env = extractStringEnv(undefined);
  const origin = resolveOriginFromParts(request, env);
  return {
    origin,
    env,
    isEdge: false,
    waitUntil: (promise: Promise<unknown>) => {
      const safe = promise.catch(() => undefined);
      try {
        const cfCtx = (
          globalThis as unknown as Record<symbol, { ctx?: ExecutionContextLike } | undefined>
        )[CLOUDFLARE_CONTEXT_SYMBOL];
        if (typeof cfCtx?.ctx?.waitUntil === "function") {
          cfCtx.ctx.waitUntil(safe);
          return;
        }
      } catch {
        // Ignore outside Workers
      }
      void safe;
    },
  };
}

export function createWorkerRuntimeContext(
  request: Request,
  rawEnv: Record<string, unknown>,
  ctx?: ExecutionContextLike
): RuntimeContext {
  const env = extractStringEnv(rawEnv);
  const origin = resolveOriginFromParts(request, env);
  const kv = extractKvBinding(rawEnv);
  return {
    origin,
    env,
    ...(kv ? { kv } : {}),
    isEdge: true,
    waitUntil: (promise: Promise<unknown>) => {
      const safe = promise.catch(() => undefined);
      if (typeof ctx?.waitUntil === "function") {
        try {
          ctx.waitUntil(safe);
          return;
        } catch {
          // Ignore if executionCtx is unavailable in test mocks
        }
      }
      void safe;
    },
  };
}

export function getActiveRuntimeContext(): RuntimeContext | undefined {
  return globalForRuntime.__jiujieActiveRuntimeContext;
}

export async function runWithRuntimeContext<T>(
  rt: RuntimeContext,
  fn: () => Promise<T>
): Promise<T> {
  const prev = globalForRuntime.__jiujieActiveRuntimeContext;
  globalForRuntime.__jiujieActiveRuntimeContext = rt;
  try {
    return await fn();
  } finally {
    globalForRuntime.__jiujieActiveRuntimeContext = prev;
  }
}

export function getRuntimeEnv(key: string, rt?: RuntimeContext): string | undefined {
  if (rt && key in rt.env) {
    return rt.env[key];
  }
  const active = globalForRuntime.__jiujieActiveRuntimeContext;
  if (active && key in active.env) {
    return active.env[key];
  }
  if (typeof process !== "undefined" && process.env && key in process.env) {
    return process.env[key];
  }
  return undefined;
}
