import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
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
  const config = getZhihuOAuthConfig();
  if (!config) {
    return NextResponse.json(
      {
        error: "知乎 OAuth 尚未配置（需在 12 月 5 日创建黑客松项目后配置 ZHIHU_OAUTH_APP_ID / APP_KEY / REDIRECT_URI）。",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const origin = resolvePublicOrigin(request, config);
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
