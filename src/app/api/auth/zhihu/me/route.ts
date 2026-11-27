import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/http/request-guard";
import {
  getSession,
  getZhihuOAuthConfig,
  SESSION_COOKIE_NAME,
} from "@/lib/zhihu/oauth";

export async function GET() {
  await connection();
  const configured = Boolean(getZhihuOAuthConfig());
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = getSession(sid);

  if (!session) {
    return NextResponse.json(
      {
        configured,
        authenticated: false,
        user: null,
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  // Never return accessToken to the browser; only return public profile fields.
  return NextResponse.json(
    {
      configured,
      authenticated: true,
      user: session.user,
    },
    { headers: NO_STORE_HEADERS }
  );
}
