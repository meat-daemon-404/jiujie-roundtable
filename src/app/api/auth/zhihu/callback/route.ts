import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import {
  createSession,
  exchangeAuthorizationCode,
  fetchZhihuUserProfile,
  getZhihuOAuthConfig,
  OAUTH_STATE_COOKIE_NAME,
  resolvePublicOrigin,
  SESSION_COOKIE_NAME,
} from "@/lib/zhihu/oauth";

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const config = getZhihuOAuthConfig();
  const origin = resolvePublicOrigin(request, config);

  if (!config) {
    return NextResponse.redirect(`${origin}/?auth_error=unconfigured`);
  }

  const cookieStore = await cookies();
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  cookieStore.delete(OAUTH_STATE_COOKIE_NAME);

  // Per official hackathon-oauth / oauth.md:
  // 1) Require our short-lived HttpOnly state cookie to exist.
  // 2) If Zhihu returns `state` in query, validate exact match.
  //    (Historical live tests noted Zhihu callback may omit `state`.)
  const returnedState = url.searchParams.get("state");
  if (!storedState || (returnedState && returnedState !== storedState)) {
    return NextResponse.redirect(`${origin}/?auth_error=invalid_state`);
  }

  // Primary callback param is `authorization_code`; fallback to `code`.
  const code =
    url.searchParams.get("authorization_code")?.trim() ||
    url.searchParams.get("code")?.trim() ||
    "";

  if (!code) {
    return NextResponse.redirect(`${origin}/?auth_error=missing_code`);
  }

  try {
    const { accessToken, expiresInSec } = await exchangeAuthorizationCode(config, code);
    const profile = await fetchZhihuUserProfile(accessToken);
    const session = createSession(accessToken, expiresInSec, profile);

    cookieStore.set(SESSION_COOKIE_NAME, session.sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: expiresInSec,
    });

    return NextResponse.redirect(`${origin}/?auth=ok`);
  } catch (err) {
    console.error("[/api/auth/zhihu/callback] failed:", err instanceof Error ? err.message : err);
    return NextResponse.redirect(`${origin}/?auth_error=exchange_failed`);
  }
}
