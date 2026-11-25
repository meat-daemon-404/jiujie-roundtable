#!/usr/bin/env node
/**
 * 20 题端到端自动化评测脚本（测试本地运行中的 Next.js 服务或指定 BASE_URL）
 * 指标：覆盖率（>=3席）、零编造率（downgraded=0）、立场多样性、入座耗时 P50/P90
 * 用法：pnpm eval:roundtable [--limit=5] [--base-url=http://localhost:3000]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const EVAL_PATH = path.join(ROOT, "data", "eval", "dilemmas-20.json");
const OUT_PATH = path.join(ROOT, "devlog", "eval-latest.json");

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);
const BASE_URL = (args["base-url"] || "http://localhost:3000").replace(/\/+$/, "");
const LIMIT = Number(args.limit || 20);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

async function postJson(endpoint, body) {
  const resp = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(`${endpoint} HTTP ${resp.status}`);
  return resp.json();
}

async function main() {
  const cases = JSON.parse(fs.readFileSync(EVAL_PATH, "utf8")).slice(0, LIMIT);
  console.log(`▶ 开始评测 ${cases.length} 题（目标服务：${BASE_URL}）\n`);

  const results = [];
  const conveneTimes = [];

  for (const item of cases) {
    const t0 = Date.now();
    try {
      const a = await postJson("/api/roundtable/analyze", { rawInput: item.dilemma });
      const tAnalyze = Date.now() - t0;

      const t1 = Date.now();
      const c = await postJson("/api/roundtable/convene", { breakdown: a.breakdown });
      const tConvene = Date.now() - t1;
      conveneTimes.push(tConvene);

      const t2 = Date.now();
      const turnRes = await postJson("/api/roundtable/turn", {
        breakdown: a.breakdown,
        seats: c.seats,
        history: [],
        roundIndex: 0,
        stream: false,
      });
      const tTurn = Date.now() - t2;

      const seatTurns = (turnRes.turns || []).filter((t) => t.speakerType === "seat" || t.downgradedToSpeculation);
      const downgradedCount = (turnRes.turns || []).filter((t) => t.downgradedToSpeculation).length;
      const distinctStances = new Set((c.seats || []).map((s) => s.stanceTag)).size;

      console.log(
        `[${item.id}] ${item.category.padEnd(6, " ")} | 席位 ${(c.seats || []).length} | 立场 ${distinctStances} | 降级 ${downgradedCount} | 拆解 ${tAnalyze}ms | 入座 ${tConvene}ms | 首轮 ${tTurn}ms`
      );

      results.push({
        id: item.id,
        category: item.category,
        seatCount: (c.seats || []).length,
        distinctStances,
        degraded: Boolean(c.degraded),
        seatTurnCount: seatTurns.length,
        downgradedCount,
        tAnalyze,
        tConvene,
        tTurn,
      });
    } catch (err) {
      console.error(`[${item.id}] 失败：${err.message}`);
      results.push({ id: item.id, category: item.category, error: err.message });
    }
  }

  const ok = results.filter((r) => !r.error);
  const coverage = ok.length ? ok.filter((r) => r.seatCount >= 3).length / ok.length : 0;
  const diversity = ok.length ? ok.filter((r) => r.distinctStances >= 2).length / ok.length : 0;
  const zeroFab = ok.length ? ok.filter((r) => r.downgradedCount === 0).length / ok.length : 0;
  conveneTimes.sort((a, b) => a - b);

  const summary = {
    evaluatedAt: new Date().toISOString(),
    total: cases.length,
    succeeded: ok.length,
    seatCoverageRate: Number((coverage * 100).toFixed(1)),
    stanceDiversityRate: Number((diversity * 100).toFixed(1)),
    zeroDowngradeRate: Number((zeroFab * 100).toFixed(1)),
    conveneP50Ms: percentile(conveneTimes, 0.5),
    conveneP90Ms: percentile(conveneTimes, 0.9),
  };

  console.log("\n=== 评测汇总 ===");
  console.log(summary);
  fs.writeFileSync(OUT_PATH, JSON.stringify({ summary, results }, null, 2), "utf8");
  console.log(`✅ 报告已保存：${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
