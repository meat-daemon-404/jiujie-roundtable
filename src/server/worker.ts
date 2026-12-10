import { Hono } from "hono";
import {
  handleAuthCallback,
  handleAuthLogin,
  handleAuthLogout,
  handleAuthMe,
} from "./handlers/auth-zhihu";
import { handleHealth } from "./handlers/health";
import { handleHotDilemmas } from "./handlers/hot-dilemmas";
import { handleAnalyze } from "./handlers/roundtable-analyze";
import { handleCard } from "./handlers/roundtable-card";
import { handleConvene } from "./handlers/roundtable-convene";
import { handleExtract } from "./handlers/roundtable-extract";
import { handleOpen } from "./handlers/roundtable-open";
import { handleTurn } from "./handlers/roundtable-turn";
import {
  createWorkerRuntimeContext,
  type ExecutionContextLike,
  type KVNamespaceLike,
  type RuntimeContext,
} from "./runtime";

interface R2ObjectBodyLike {
  body: ReadableStream | null;
  size: number;
  etag?: string;
  httpEtag?: string;
  httpMetadata?: { contentType?: string };
}

interface R2BucketLike {
  get(
    key: string,
    options?: { range?: { offset?: number; length?: number; suffix?: number } }
  ): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<{ size: number; httpEtag?: string; httpMetadata?: { contentType?: string } } | null>;
}

type Bindings = {
  ASSETS: { fetch(req: Request): Promise<Response> };
  JIUJIE_KV?: KVNamespaceLike;
  JIUJIE_R2?: R2BucketLike;
  [key: string]: unknown;
};

const SECURITY_HEADERS: ReadonlyArray<[string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ["X-DNS-Prefetch-Control", "on"],
];

function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of SECURITY_HEADERS) {
    if (!headers.has(k)) {
      headers.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const app = new Hono<{ Bindings: Bindings }>();

app.onError((err, c) => {
  console.error("[worker] unhandled error:", err instanceof Error ? err.message : err);
  return applySecurityHeaders(
    c.json({ error: "边缘服务暂时繁忙，请稍后重试。" }, 500)
  );
});

const wrap =
  (fn: (req: Request, rt: RuntimeContext) => Promise<Response>) =>
  async (c: { req: { raw: Request }; env: Bindings; executionCtx?: ExecutionContextLike }) => {
    let execCtx: ExecutionContextLike | undefined;
    try {
      execCtx = c.executionCtx;
    } catch {
      execCtx = undefined;
    }
    const rt = createWorkerRuntimeContext(c.req.raw, c.env, execCtx);
    const resp = await fn(c.req.raw, rt);
    return applySecurityHeaders(resp);
  };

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

app.on(["GET", "HEAD"], "/api/media/demo.mp4", async (c) => {
  const bucket = c.env.JIUJIE_R2;
  if (!bucket) {
    return applySecurityHeaders(c.json({ error: "Demo media storage unavailable" }, 404));
  }
  const head = await bucket.head("demo.mp4");
  if (!head) {
    return applySecurityHeaders(c.json({ error: "Demo video not found" }, 404));
  }
  const totalSize = head.size;
  const baseHeaders = new Headers({
    "Content-Type": head.httpMetadata?.contentType || "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=604800, immutable",
  });
  if (head.httpEtag) {
    baseHeaders.set("ETag", head.httpEtag);
  }
  if (c.req.method === "HEAD") {
    baseHeaders.set("Content-Length", String(totalSize));
    return applySecurityHeaders(new Response(null, { status: 200, headers: baseHeaders }));
  }

  const rangeHeader = c.req.header("range");
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (match) {
      let start = match[1] ? Number.parseInt(match[1], 10) : 0;
      let end = match[2] ? Number.parseInt(match[2], 10) : totalSize - 1;
      if (!match[1] && match[2]) {
        const suffix = Number.parseInt(match[2], 10);
        start = Math.max(0, totalSize - suffix);
        end = totalSize - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= totalSize || start > end) {
        baseHeaders.set("Content-Range", `bytes */${totalSize}`);
        return applySecurityHeaders(new Response(null, { status: 416, headers: baseHeaders }));
      }
      end = Math.min(end, totalSize - 1);
      const length = end - start + 1;
      const obj = await bucket.get("demo.mp4", { range: { offset: start, length } });
      if (!obj || !obj.body) {
        return applySecurityHeaders(c.json({ error: "Demo video range unavailable" }, 404));
      }
      baseHeaders.set("Content-Range", `bytes ${start}-${end}/${totalSize}`);
      baseHeaders.set("Content-Length", String(length));
      return applySecurityHeaders(new Response(obj.body, { status: 206, headers: baseHeaders }));
    }
  }

  const obj = await bucket.get("demo.mp4");
  if (!obj || !obj.body) {
    return applySecurityHeaders(c.json({ error: "Demo video unavailable" }, 404));
  }
  baseHeaders.set("Content-Length", String(totalSize));
  return applySecurityHeaders(new Response(obj.body, { status: 200, headers: baseHeaders }));
});

app.all("/api/*", (c) =>
  applySecurityHeaders(c.json({ error: "API route not found" }, 404))
);

app.all("*", async (c) => {
  const resp = await c.env.ASSETS.fetch(c.req.raw);
  return applySecurityHeaders(resp);
});

export default app;
