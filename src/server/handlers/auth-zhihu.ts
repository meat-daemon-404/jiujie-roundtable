import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { isSameOriginRequest, NO_STORE_HEADERS } from "@/lib/http/request-guard";
import {
  buildZhihuAuthorizeUrl,
  constantTimeStringEqual,
  createSession,
  exchangeAuthorizationCode,
  fetchZhihuUserProfile,
  generateRandomToken,
  getSessionVerifiedCrossIsolate,
  getZhihuOAuthConfig,
  OAUTH_STATE_COOKIE_NAME,
  resolvePublicOrigin,
  revokeSessionCrossIsolate,
  SESSION_COOKIE_NAME,
} from "@/lib/zhihu/oauth";
import type { RuntimeContext } from "../runtime";

function parseRequestCookies(request: Request): Map<string, string> {
  const jar = new Map<string, string>();
  const raw = request.headers.get("cookie");
  if (!raw) return jar;
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!name) continue;
    try {
      jar.set(name, decodeURIComponent(val));
    } catch {
      jar.set(name, val);
    }
  }
  return jar;
}

function serializeCookie(
  name: string,
  value: string,
  options: {
    httpOnly?: boolean;
    sameSite?: "Lax" | "Strict" | "None";
    secure?: boolean;
    path?: string;
    maxAge?: number;
  }
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? "/"}`);
  if (typeof options.maxAge === "number") {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

function redirectNoStore(targetUrl: string, setCookies: string[] = []): Response {
  const headers = new Headers(NO_STORE_HEADERS);
  headers.set("Location", targetUrl);
  for (const cookie of setCookies) {
    headers.append("Set-Cookie", cookie);
  }
  return new Response(null, { status: 307, headers });
}

export async function handleAuthLogin(request: Request, rt: RuntimeContext): Promise<Response> {
  const rl = checkRequestRateLimit(request, "oauth-login", 30, 60_000);
  const config = getZhihuOAuthConfig(rt);
  const origin = resolvePublicOrigin(request, config, rt);

  if (!rl.allowed) {
    return redirectNoStore(`${origin}/?auth_error=rate_limited`);
  }

  if (!config) {
    return redirectNoStore(`${origin}/?auth_error=unconfigured`);
  }

  const isHttps = origin.startsWith("https://");
  const state = generateRandomToken();
  const stateCookie = serializeCookie(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttps,
    path: "/",
    maxAge: 600,
  });

  const authorizeUrl = buildZhihuAuthorizeUrl(config, state);
  return redirectNoStore(authorizeUrl, [stateCookie]);
}

export async function handleAuthCallback(request: Request, rt: RuntimeContext): Promise<Response> {
  const rl = checkRequestRateLimit(request, "oauth-callback", 20, 60_000);
  const config = getZhihuOAuthConfig(rt);
  const origin = resolvePublicOrigin(request, config, rt);
  const isHttps = origin.startsWith("https://");

  if (!rl.allowed) {
    return redirectNoStore(`${origin}/?auth_error=rate_limited`);
  }

  if (!config) {
    return redirectNoStore(`${origin}/?auth_error=unconfigured`);
  }

  const cookies = parseRequestCookies(request);
  const storedState = cookies.get(OAUTH_STATE_COOKIE_NAME);
  const clearStateCookie = serializeCookie(OAUTH_STATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });

  const url = new URL(request.url);
  const rawState = url.searchParams.get("state");
  if (!storedState || (rawState !== null && !constantTimeStringEqual(rawState, storedState))) {
    return redirectNoStore(`${origin}/?auth_error=invalid_state`, [clearStateCookie]);
  }

  const code =
    url.searchParams.get("authorization_code")?.trim() ||
    url.searchParams.get("code")?.trim() ||
    "";

  if (!code) {
    return redirectNoStore(`${origin}/?auth_error=missing_code`, [clearStateCookie]);
  }

  try {
    const { accessToken, expiresInSec } = await exchangeAuthorizationCode(config, code);
    const profile = await fetchZhihuUserProfile(accessToken);
    const session = await createSession(expiresInSec, profile, rt);

    const sessionCookie = serializeCookie(SESSION_COOKIE_NAME, session.sessionId, {
      httpOnly: true,
      sameSite: "Lax",
      secure: isHttps,
      path: "/",
      maxAge: expiresInSec,
    });

    return redirectNoStore(`${origin}/?auth=ok`, [clearStateCookie, sessionCookie]);
  } catch (err) {
    console.error("[/api/auth/zhihu/callback] failed:", err instanceof Error ? err.message : err);
    return redirectNoStore(`${origin}/?auth_error=exchange_failed`, [clearStateCookie]);
  }
}

export async function handleAuthMe(request: Request, rt: RuntimeContext): Promise<Response> {
  const configured = Boolean(getZhihuOAuthConfig(rt));
  const cookies = parseRequestCookies(request);
  const sid = cookies.get(SESSION_COOKIE_NAME);
  const session = await getSessionVerifiedCrossIsolate(sid, rt);

  if (!session) {
    return Response.json(
      {
        configured,
        authenticated: false,
        user: null,
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  return Response.json(
    {
      configured,
      authenticated: true,
      user: session.user,
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function handleAuthLogout(request: Request, rt: RuntimeContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const cookies = parseRequestCookies(request);
  const sid = cookies.get(SESSION_COOKIE_NAME);
  await revokeSessionCrossIsolate(sid, rt);

  const isHttps = request.url.startsWith("https://") || rt.origin.startsWith("https://");
  const headers = new Headers(NO_STORE_HEADERS);
  headers.append(
    "Set-Cookie",
    serializeCookie(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "Lax",
      secure: isHttps,
      path: "/",
      maxAge: 0,
    })
  );
  return Response.json({ ok: true }, { headers });
}
