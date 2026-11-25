import { connection, NextResponse } from "next/server";

export async function GET() {
  await connection();
  return NextResponse.json({
    ok: true,
    service: "jiujie-roundtable",
    capabilities: {
      zhihuAccessSecret: Boolean(process.env.ZHIHU_ACCESS_SECRET?.trim()),
      zhihuOAuth: Boolean(
        process.env.ZHIHU_OAUTH_APP_ID?.trim() && process.env.ZHIHU_OAUTH_APP_KEY?.trim()
      ),
      llmApi: Boolean(process.env.LLM_API_KEY?.trim()),
    },
  });
}
