import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { NO_STORE_HEADERS } from "@/lib/http/request-guard";
import {
  buildZhihuAuthorizeUrl,
  generateRandomToken,
  getZhihuOAuthConfig,
  OAUTH_STATE_COOKIE_NAME,
  resolvePublicOrigin,
} from "@/lib/zhihu/oauth";

export async function GET(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "oauth-login", 30, 60_000);
  const config = getZhihuOAuthConfig();
  const origin = resolvePublicOrigin(request, config);

  if (!rl.allowed) {
    return NextResponse.redirect(`${origin}/?auth_error=rate_limited`, {
      headers: NO_STORE_HEADERS,
    });
  }

  if (!config) {
    return NextResponse.redirect(`${origin}/?auth_error=unconfigured`, {
      headers: NO_STORE_HEADERS,
    });
  }

  const isHttps = origin.startsWith("https://");
  const state = generateRandomToken();
  const cookieStore = await cookies();
  cookieStore.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 600,
  });

  const authorizeUrl = buildZhihuAuthorizeUrl(config, state);
  return NextResponse.redirect(authorizeUrl, { headers: NO_STORE_HEADERS });
}
