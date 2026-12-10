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

type Bindings = {
  ASSETS: { fetch(req: Request): Promise<Response> };
  JIUJIE_KV?: KVNamespaceLike;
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

app.all("/api/*", (c) =>
  applySecurityHeaders(c.json({ error: "API route not found" }, 404))
);

app.all("*", async (c) => {
  const resp = await c.env.ASSETS.fetch(c.req.raw);
  return applySecurityHeaders(resp);
});

export default app;
