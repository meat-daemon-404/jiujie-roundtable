#!/usr/bin/env node
/**
 * 10 题知乎数据质量验证脚本（不依赖外部 npm 包，直接用 Node 24 原生 fetch）
 * 用法：pnpm probe:zhihu
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ENV_LOCAL = path.join(ROOT, ".env.local");
const DILEMMAS_PATH = path.join(ROOT, "data", "eval", "dilemmas-20.json");
const OUT_PATH = path.join(ROOT, "devlog", "probe-latest.json");

function loadEnvLocal() {
  if (!fs.existsSync(ENV_LOCAL)) return;
  const lines = fs.readFileSync(ENV_LOCAL, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

const FIRST_PERSON_HINT = /(我当年|我毕业|我工作|我辞职|我考研|我读博|我裸辞|我上岸|亲身经历|过来人|后悔|庆幸|后来我)/;

async function zhihuGet(endpoint, params, secret) {
  const url = new URL(endpoint, "https://developer.zhihu.com");
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${secret}`,
      "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
      "Content-Type": "application/json",
    },
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${endpoint}`);
  }
  return resp.json();
}

async function main() {
  loadEnvLocal();
  const secret = process.env.ZHIHU_ACCESS_SECRET?.trim();
  if (!secret) {
    console.error("❌ 未找到 ZHIHU_ACCESS_SECRET。请先复制 .env.example 为 .env.local 并填入 Access Secret。");
    console.error("   申请地址：https://developer.zhihu.com/profile");
    process.exit(1);
  }

  console.log("1) 查询当前开放平台额度...");
  const quotaResp = await zhihuGet("/api/v1/quota", { APIIDs: "zhihu_search,hot_list,question_discovery,zhida_openai" }, secret);
  if (quotaResp.Code === 0 && Array.isArray(quotaResp.Data)) {
    for (const q of quotaResp.Data) {
      console.log(`   - ${q.APIName} (${q.APIID}): 剩余 ${q.RemainingQuota} / ${q.TotalQuota}`);
    }
  } else {
    console.warn("   额度查询返回异常：", quotaResp.Code, quotaResp.Message);
  }

  const dilemmas = JSON.parse(fs.readFileSync(DILEMMAS_PATH, "utf8")).slice(0, 10);
  const report = [];

  console.log(`\n2) 开始验证 ${dilemmas.length} 个纠结话题（每题只跑第 1 条主检索词以节省额度，共 ~${dilemmas.length} 次搜索）...\n`);

  for (const item of dilemmas) {
    const query = item.queries?.[0] ?? `${item.category} ${String(item.dilemma || "").slice(0, 18)}`;
    try {
      const res = await zhihuGet("/api/v1/content/zhihu_search", { Query: query, Count: 10 }, secret);
      const items = res.Code === 0 ? res.Data?.Items ?? [] : [];
      const firstPerson = items.filter((x) => FIRST_PERSON_HINT.test(x.ContentText || ""));
      const avgVotes =
        items.length > 0
          ? Math.round(items.reduce((acc, x) => acc + (x.VoteUpCount || 0), 0) / items.length)
          : 0;

      console.log(
        `[${item.id}] ${item.category.padEnd(6, " ")} | 命中 ${String(items.length).padStart(2, " ")} 条 | 疑似亲历 ${String(firstPerson.length).padStart(2, " ")} 条 | 均赞 ${avgVotes} | "${query}"`
      );

      report.push({
        id: item.id,
        category: item.category,
        query,
        code: res.Code,
        totalItems: items.length,
        firstPersonCount: firstPerson.length,
        avgVotes,
        sampleTitles: items.slice(0, 3).map((x) => ({
          title: x.Title,
          votes: x.VoteUpCount,
          type: x.ContentType,
          url: x.Url,
        })),
      });
    } catch (err) {
      console.error(`[${item.id}] 请求失败：`, err.message);
      report.push({ id: item.id, category: item.category, query, error: err.message });
    }
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify({ probedAt: new Date().toISOString(), report }, null, 2), "utf8");
  console.log(`\n✅ 验证完成，报告已保存到：${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
