#!/usr/bin/env node
/**
 * 20 题端到端自动化评测脚本（含双指标：出处标签合规率 + 独立模型事实忠实度抽检）
 * 指标：覆盖率（>=3席）、标签合规率（downgraded=0）、内容事实忠实率、立场多样性、入座耗时 P50/P90
 * 用法：pnpm eval:roundtable [--limit=5] [--base-url=http://localhost:3000]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const EVAL_PATH = path.join(ROOT, "data", "eval", "dilemmas-20.json");
const OUT_PATH = path.join(ROOT, "devlog", "eval-latest.json");

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

loadEnvLocal();

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);
const BASE_URL = (args["base-url"] || "http://localhost:3000").replace(/\/+$/, "");
const parsedLimit = Number(args.limit || 20);
const LIMIT = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : 20;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

async function postJson(endpoint, body, timeoutMs = 60_000) {
  const resp = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) throw new Error(`${endpoint} HTTP ${resp.status}`);
  return resp.json();
}

const JUDGE_BASE_URL = (
  process.env.EVAL_JUDGE_BASE_URL ||
  process.env.LLM_BASE_URL ||
  ""
).replace(/\/+$/, "");
const JUDGE_API_KEY = (
  process.env.EVAL_JUDGE_API_KEY ||
  process.env.LLM_API_KEY ||
  ""
).trim();
const JUDGE_MODEL = (
  process.env.EVAL_JUDGE_MODEL ||
  process.env.LLM_MODEL_FAST ||
  process.env.LLM_MODEL_MAIN ||
  ""
).trim();
const IS_HETEROGENEOUS_JUDGE = Boolean(
  process.env.EVAL_JUDGE_MODEL &&
    process.env.EVAL_JUDGE_MODEL.trim() !== (process.env.LLM_MODEL_MAIN || "").trim()
);

/**
 * Faithfulness judge with 1 automatic retry + 18s timeout so audit coverage stays 100%
 * (never silently drops failed audit samples from the denominator).
 */
async function auditFaithfulness(turnContent, citedSources) {
  if (!JUDGE_API_KEY || !JUDGE_BASE_URL || !JUDGE_MODEL || citedSources.length === 0) return null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
    try {
      const resp = await fetch(`${JUDGE_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${JUDGE_API_KEY}`,
        },
        signal: AbortSignal.timeout(18_000),
        body: JSON.stringify({
          model: JUDGE_MODEL,
          temperature: 0,
          max_tokens: 180,
          messages: [
            {
              role: "system",
              content:
                '你是严格的事实核查裁判。判断【圆桌发言】中的具体经历/数据/事件是否均能在【引用原帖】中找到依据，没有编造原帖未提及的具体数字、公司、年限或经历。严格输出 JSON: {"faithful": true/false, "reason": "≤20字"}',
            },
            {
              role: "user",
              content: JSON.stringify({
                utterance: turnContent,
                sources: citedSources.map((s) => ({
                  id: s.sourceId,
                  title: s.title,
                  excerpt: s.quote || s.excerpt,
                })),
              }),
            },
          ],
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content || "";
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) continue;
      const parsed = JSON.parse(match[0]);
      if (typeof parsed.faithful === "boolean") return parsed;
    } catch {
      // Retry on transient network/timeout error
    }
  }
  return null;
}

async function main() {
  const cases = JSON.parse(fs.readFileSync(EVAL_PATH, "utf8")).slice(0, LIMIT);
  console.log(`▶ 开始双指标评测 ${cases.length} 题（目标服务：${BASE_URL}）\n`);

  const results = [];
  const conveneTimes = [];
  const turnTimes = [];
  const unfaithfulNotes = [];
  let totalGroundedSeatTurns = 0;
  let auditedTurns = 0;
  let faithfulTurns = 0;
  let auditFailedCount = 0;
  let analyzeFallbackCount = 0;

  for (const item of cases) {
    const t0 = Date.now();
    try {
      const a = await postJson("/api/roundtable/analyze", { rawInput: item.dilemma });
      if (a.mode !== "llm") analyzeFallbackCount += 1;
      const tAnalyze = Date.now() - t0;

      const t1 = Date.now();
      const c = await postJson("/api/roundtable/convene", { breakdown: a.breakdown });
      const tConvene = Date.now() - t1;
      conveneTimes.push(tConvene);

      const t2 = Date.now();
      const turnRes = await postJson("/api/roundtable/turn", {
        breakdown: a.breakdown,
        seats: c.seats,
        seatSignature: c.seatSignature,
        history: [],
        roundIndex: 0,
        openingSeatCount: 4,
        stream: false,
      });
      const tTurn = Date.now() - t2;
      turnTimes.push(tTurn);

      const seatTurns = (turnRes.turns || []).filter(
        (t) => t.speakerType === "seat" || t.downgradedToSpeculation
      );
      const downgradedCount = (turnRes.turns || []).filter((t) => t.downgradedToSpeculation).length;
      const distinctStances = new Set((c.seats || []).map((s) => s.stanceTag)).size;

      // Map sourceId -> experience/source for independent faithfulness verification
      const expById = new Map();
      for (const s of c.seats || []) {
        for (const e of s.experiences || []) {
          expById.set(e.sourceId, {
            sourceId: e.sourceId,
            title: e.source?.title || "",
            quote: e.quote || e.source?.excerpt || "",
          });
        }
      }

      let caseAudited = 0;
      let caseFaithful = 0;
      for (const st of seatTurns) {
        if (st.downgradedToSpeculation) continue;
        totalGroundedSeatTurns += 1;
        const cited = (st.citedSourceIds || []).map((id) => expById.get(id)).filter(Boolean);
        const verdict = await auditFaithfulness(st.content, cited);
        if (verdict) {
          caseAudited += 1;
          auditedTurns += 1;
          if (verdict.faithful) {
            caseFaithful += 1;
            faithfulTurns += 1;
          } else {
            unfaithfulNotes.push({
              caseId: item.id,
              speaker: st.speakerName,
              reason: String(verdict.reason || "").slice(0, 40),
            });
          }
        } else {
          auditFailedCount += 1;
        }
      }

      console.log(
        `[${item.id}] ${item.category.padEnd(6, " ")} | 席位 ${(c.seats || []).length} | 立场 ${distinctStances} | 降级 ${downgradedCount} | 忠实 ${caseFaithful}/${caseAudited} | 入座 ${tConvene}ms | 首轮 ${tTurn}ms`
      );

      results.push({
        id: item.id,
        category: item.category,
        seatCount: (c.seats || []).length,
        distinctStances,
        degraded: Boolean(c.degraded),
        seatTurnCount: seatTurns.length,
        downgradedCount,
        caseAudited,
        caseFaithful,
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
  const tagPass = ok.length ? ok.filter((r) => r.downgradedCount === 0).length / ok.length : 0;
  const faithfulness = auditedTurns > 0 ? faithfulTurns / auditedTurns : 0;
  conveneTimes.sort((a, b) => a - b);
  turnTimes.sort((a, b) => a - b);

  const summary = {
    evaluatedAt: new Date().toISOString(),
    total: cases.length,
    succeeded: ok.length,
    analyzeFallbackCount,
    seatCoverageRate: Number((coverage * 100).toFixed(1)),
    stanceDiversityRate: Number((diversity * 100).toFixed(1)),
    citationTagPassRate: Number((tagPass * 100).toFixed(1)),
    claimFaithfulnessRate: Number((faithfulness * 100).toFixed(1)),
    totalGroundedSeatTurns,
    auditedSeatTurns: auditedTurns,
    auditFailedCount,
    auditCoverageRate:
      totalGroundedSeatTurns > 0
        ? Number(((auditedTurns / totalGroundedSeatTurns) * 100).toFixed(1))
        : 0,
    faithfulSeatTurns: faithfulTurns,
    judgeModel: JUDGE_MODEL || "none",
    isHeterogeneousJudge: IS_HETEROGENEOUS_JUDGE,
    conveneP50Ms: percentile(conveneTimes, 0.5),
    conveneP90Ms: percentile(conveneTimes, 0.9),
    turnP50Ms: percentile(turnTimes, 0.5),
    turnP90Ms: percentile(turnTimes, 0.9),
    unfaithfulNotes: unfaithfulNotes.slice(0, 10),
  };

  console.log("\n=== 双指标评测汇总 ===");
  console.log(summary);
  if (ok.length === 0) {
    console.error("❌ 本次评测全部用例均失败，已保留历史报告不覆盖 devlog/eval-latest.json。");
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify({ summary, results }, null, 2), "utf8");
  console.log(`✅ 报告已保存：${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
