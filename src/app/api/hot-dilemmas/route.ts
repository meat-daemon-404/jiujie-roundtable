import { connection, NextResponse } from "next/server";
import { createZhihuClient } from "@/lib/zhihu/client";

const DECISION_HOT_HINT = /(还是|值不值得|后悔|怎么选|该不该|考研|工作|辞职|大厂|国企|读博|买房|留学|AI|专业)/;

export async function GET() {
  await connection();
  const zhihu = createZhihuClient();
  if (!zhihu.isConfigured) {
    return NextResponse.json({ items: [], source: "unconfigured" });
  }

  try {
    const data = await zhihu.getHotList(30);
    const filtered = (data.Items || [])
      .filter((item) => DECISION_HOT_HINT.test(`${item.Title} ${item.Summary}`))
      .slice(0, 4);

    const items = (filtered.length >= 2 ? filtered : (data.Items || []).slice(0, 4)).map(
      (item) => ({
        title: item.Title,
        url: item.Url,
        summary: item.Summary,
      })
    );

    return NextResponse.json({ items, source: "zhihu_hot_list" });
  } catch {
    return NextResponse.json({ items: [], source: "degraded" });
  }
}
