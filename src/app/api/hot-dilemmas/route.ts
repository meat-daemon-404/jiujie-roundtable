import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { createZhihuClient } from "@/lib/zhihu/client";

const DECISION_HOT_HINT =
  /(要不要|该不该|值不值得|还是|怎么选|后悔|考研|读博|考公|辞职|裸辞|大厂|国企|买房|留学|跳槽|转行|婚恋|异地|offer)/i;

const GOSSIP_EXCLUDE =
  /(明星|综艺|演唱会|票房|官宣恋情|离婚瓜|出轨|绯闻|NBA|CBA|欧冠|英超|国足|乒乓球|金牌|电竞战队|LOL|王者荣耀|剧透|大结局|首映|红毯)/i;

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
    const allItems = (data.Items || []).filter((item) => item.Title && item.Url);

    const choiceItems = allItems
      .filter((item) => DECISION_HOT_HINT.test(`${item.Title} ${item.Summary}`))
      .slice(0, 2)
      .map((item) => ({
        title: item.Title,
        url: item.Url,
        summary: item.Summary,
        kind: "choice" as const,
      }));

    const seenUrls = new Set(choiceItems.map((i) => i.url));
    const debateItems = allItems
      .filter(
        (item) =>
          !seenUrls.has(item.Url) &&
          !GOSSIP_EXCLUDE.test(`${item.Title} ${item.Summary}`) &&
          item.Title.length >= 8
      )
      .slice(0, Math.max(0, 4 - choiceItems.length))
      .map((item) => ({
        title: item.Title,
        url: item.Url,
        summary: item.Summary,
        kind: "debate" as const,
      }));

    const items = [...choiceItems, ...debateItems].slice(0, 4);

    return NextResponse.json(
      {
        items,
        source: items.length > 0 ? "zhihu_hot_list" : "zhihu_hot_list_empty",
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    console.error("[/api/hot-dilemmas] degraded:", err instanceof Error ? err.message : err);
    return NextResponse.json({ items: [], source: "degraded" });
  }
}
