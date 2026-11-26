import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { createZhihuClient } from "@/lib/zhihu/client";

const DECISION_HOT_HINT =
  /(要不要|该不该|值不值得|还是|怎么选|后悔|考研|读博|考公|辞职|裸辞|大厂|国企|买房|留学|跳槽|转行|婚恋|异地|offer)/i;

export async function GET(request: Request) {
  await connection();
  const rl = checkRequestRateLimit(request, "hot_dilemmas", 60, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { items: [], source: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const zhihu = createZhihuClient();
  if (!zhihu.isConfigured) {
    return NextResponse.json({ items: [], source: "unconfigured" });
  }

  try {
    const data = await zhihu.getHotList(30);
    const filtered = (data.Items || [])
      .filter((item) => DECISION_HOT_HINT.test(`${item.Title} ${item.Summary}`))
      .slice(0, 4);

    // Strictly return only genuine decision/choice hot topics — never pad with unrelated gossip/news
    const items = filtered.map((item) => ({
      title: item.Title,
      url: item.Url,
      summary: item.Summary,
    }));

    return NextResponse.json({
      items,
      source: items.length > 0 ? "zhihu_hot_list" : "zhihu_hot_list_filtered_empty",
    });
  } catch (err) {
    console.error("[/api/hot-dilemmas] degraded:", err instanceof Error ? err.message : err);
    return NextResponse.json({ items: [], source: "degraded" });
  }
}
