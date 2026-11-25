import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import { deleteSession, SESSION_COOKIE_NAME } from "@/lib/zhihu/oauth";

export async function POST() {
  await connection();
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  deleteSession(sid);
  cookieStore.delete(SESSION_COOKIE_NAME);
  return NextResponse.json({ ok: true });
}
