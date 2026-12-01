import crypto from "node:crypto";
import { cookies } from "next/headers";
import { connection, type NextRequest, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { NO_STORE_HEADERS } from "@/lib/http/request-guard";
import {
  createSession,
  exchangeAuthorizationCode,
  fetchZhihuUserProfile,
  getZhihuOAuthConfig,
  OAUTH_STATE_COOKIE_NAME,
  resolvePublicOrigin,
  SESSION_COOKIE_NAME,
} from "@/lib/zhihu/oauth";

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function redirectNoStore(targetUrl: string): NextResponse {
  return NextResponse.redirect(targetUrl, { headers: NO_STORE_HEADERS });
}

export async function GET(request: NextRequest) {
  await connection();
  const rl = checkRequestRateLimit(request, "oauth-callback", 20, 60_000);
  const config = getZhihuOAuthConfig();
  const origin = resolvePublicOrigin(request, config);

  if (!rl.allowed) {
    return redirectNoStore(`${origin}/?auth_error=rate_limited`);
  }

  if (!config) {
    return redirectNoStore(`${origin}/?auth_error=unconfigured`);
  }

  const cookieStore = await cookies();
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  cookieStore.delete(OAUTH_STATE_COOKIE_NAME);

  // Per official hackathon-oauth / oauth.md:
  // 1) Require our short-lived HttpOnly state cookie to exist.
  // 2) If `state` parameter is present (including empty `state=`), require exact constant-time match.
  //    (Historical live tests noted Zhihu callback may omit `state` altogether.)
  const rawState = request.nextUrl.searchParams.get("state");
  if (!storedState || (rawState !== null && !timingSafeStringEqual(rawState, storedState))) {
    return redirectNoStore(`${origin}/?auth_error=invalid_state`);
  }

  // Primary callback param is `authorization_code`; fallback to `code`.
  const code =
    request.nextUrl.searchParams.get("authorization_code")?.trim() ||
    request.nextUrl.searchParams.get("code")?.trim() ||
    "";

  if (!code) {
    return redirectNoStore(`${origin}/?auth_error=missing_code`);
  }

  try {
    const { accessToken, expiresInSec } = await exchangeAuthorizationCode(config, code);
    const profile = await fetchZhihuUserProfile(accessToken);
    const session = createSession(expiresInSec, profile);

    cookieStore.set(SESSION_COOKIE_NAME, session.sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      path: "/",
      maxAge: expiresInSec,
    });

    return redirectNoStore(`${origin}/?auth=ok`);
  } catch (err) {
    console.error("[/api/auth/zhihu/callback] failed:", err instanceof Error ? err.message : err);
    return redirectNoStore(`${origin}/?auth_error=exchange_failed`);
  }
}
