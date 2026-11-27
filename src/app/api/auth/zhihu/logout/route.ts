import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import { isSameOriginRequest, NO_STORE_HEADERS } from "@/lib/http/request-guard";
import { deleteSession, SESSION_COOKIE_NAME } from "@/lib/zhihu/oauth";

export async function POST(request: Request) {
  await connection();
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  deleteSession(sid);
  cookieStore.delete(SESSION_COOKIE_NAME);
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
