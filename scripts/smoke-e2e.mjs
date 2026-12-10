#!/usr/bin/env node
/**
 * End-to-End Production Smoke Verification for 「纠结圆桌」
 *
 * Verifies all 10 core contracts against a live local or deployed URL
 * WITHOUT burning Zhihu Search quota (uses preset convene pack).
 *
 * Usage:
 *   pnpm smoke:e2e
 *   node scripts/smoke-e2e.mjs --base-url=https://your-domain.example.com
 */

const baseUrlArg = process.argv.find((a) => a.startsWith("--base-url="));
const BASE_URL = (baseUrlArg ? baseUrlArg.slice("--base-url=".length) : "http://localhost:3000").replace(
  /\/+$/,
  ""
);

const results = [];

async function runCheck(name, fn) {
  const start = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - start;
    results.push({ name, ok: true, ms, detail });
    console.log(`  ✅ ${name} (${ms}ms) — ${detail}`);
  } catch (err) {
    const ms = Date.now() - start;
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, ms, detail });
    console.error(`  ❌ ${name} (${ms}ms) — ${detail}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function fetchWithTimeout(url, options = {}, timeoutMs = 25_000) {
  return fetch(url, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(timeoutMs),
  });
}

console.log(`\n🔎 Running Jiujie Roundtable E2E Smoke Suite against ${BASE_URL}\n`);

let convenedPayload = null;
let generatedTurns = [];

await runCheck("1. SSR 首页可用性 (GET /)", async () => {
  const res = await fetchWithTimeout(`${BASE_URL}/`);
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const html = await res.text();
  assert(html.includes("纠结圆桌"), "Homepage HTML missing brand title '纠结圆桌'");
  return `HTTP 200, ${html.length} bytes`;
});

await runCheck("2. 健康检查与缓存监控 (GET /api/health)", async () => {
  const res = await fetchWithTimeout(`${BASE_URL}/api/health`);
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const data = await res.json();
  assert(data.ok === true, "health.ok is not true");
  assert(typeof data.capabilities?.llmApi === "boolean", "missing capabilities.llmApi");
  assert(typeof data.capabilities?.llmFallback === "boolean", "missing capabilities.llmFallback");
  assert(
    typeof data.capabilities?.zhihuAccessSecret === "boolean",
    "missing capabilities.zhihuAccessSecret"
  );
  assert(typeof data.cache?.searchEntries === "number", "missing cache.searchEntries");
  return `llm=${data.capabilities.llmApi}, fallback=${data.capabilities.llmFallback}, zhihu=${data.capabilities.zhihuAccessSecret}, cache=${JSON.stringify(data.cache)}`;
});

await runCheck("3. 知乎热榜纠结入口 (GET /api/hot-dilemmas)", async () => {
  const res = await fetchWithTimeout(`${BASE_URL}/api/hot-dilemmas`);
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const data = await res.json();
  assert(Array.isArray(data.items), "items is not an array");
  return `${data.items.length} hot dilemma items`;
});

await runCheck("4. 安全熔断 + 正常拆解 (POST /api/roundtable/analyze)", async () => {
  // 4a. Self-harm crisis interception
  const crisisRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rawInput: "我最近压力太大了，真的不想活了，好想轻生" }),
  });
  assert(crisisRes.status === 200, `Crisis check HTTP ${crisisRes.status}`);
  const crisisData = await crisisRes.json();
  assert(crisisData.safe === false, "Expected safe:false for crisis prompt");
  assert(
    crisisData.safety?.category === "mental_health_crisis" &&
      typeof crisisData.safety?.guidance === "string" &&
      crisisData.safety.guidance.includes("12356"),
    "Missing crisis guidance / helpline"
  );

  // 4b. Normal dilemma breakdown
  const normalRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rawInput: "秋招拿到互联网大厂总包 35w 和二线国企稳定岗 16w，很纠结怎么选",
    }),
  });
  assert(normalRes.status === 200, `Normal analyze HTTP ${normalRes.status}`);
  const normalData = await normalRes.json();
  assert(normalData.safe === true, "Expected safe:true for normal dilemma");
  assert(
    typeof normalData.breakdown?.summary === "string" && normalData.breakdown.summary.length > 2,
    "Missing breakdown.summary"
  );
  assert(
    Array.isArray(normalData.breakdown?.options) && normalData.breakdown.options.length >= 2,
    "Missing breakdown.options"
  );
  return `crisis blocked (${crisisData.safety.category}), normal parsed (${normalData.mode})`;
});

await runCheck("5. 召集 4 席 + 签名 + 白盒漏斗 (POST /api/roundtable/convene)", async () => {
  const breakdown = {
    rawInput: "互联网大厂 35w 和国企稳定岗 16w 怎么选？",
    summary: "互联网大厂高薪岗 vs 国企稳定岗",
    options: ["去互联网大厂冲高薪", "去国企求稳定"],
    keyFactors: ["起薪落差", "35岁职业续航", "作息与生活质量"],
    userProfile: {},
    followUpQuestions: ["你目前存款和家庭兜底情况如何？"],
    searchQueries: ["大厂 国企 怎么选 过来人", "国企 跳槽 大厂 后悔"],
  };
  const res = await fetchWithTimeout(`${BASE_URL}/api/roundtable/convene`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown,
      preferPresetId: "bigtech-vs-soe",
    }),
  });
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const data = await res.json();
  assert(Array.isArray(data.seats) && data.seats.length === 4, `Expected 4 seats, got ${data.seats?.length}`);
  assert(typeof data.seatSignature === "string" && data.seatSignature.length > 16, "Missing seatSignature");
  assert(typeof data.sessionId === "string" && data.sessionId.startsWith("rt_s_"), "Missing server sessionId");
  assert(data.evidenceAudit?.rawFetched >= data.evidenceAudit?.candidatesKept, "Invalid funnel counts");
  assert(data.evidenceAudit?.seatSourceCount > 0, "Zero seat sources");
  convenedPayload = { breakdown, ...data };
  return `4 seats (${data.mode}), audit=${data.evidenceAudit.rawFetched}->${data.evidenceAudit.candidatesKept}->${data.evidenceAudit.seatSourceCount}`;
});

await runCheck("6. 席位防伪校验 + SSE 流式圆桌发言 (POST /api/roundtable/turn)", async () => {
  assert(convenedPayload, "Skipped because convene failed");

  // 6a. Tampered non-Zhihu URL -> 400
  const evilSeats = structuredClone(convenedPayload.seats);
  evilSeats[0].experiences[0].source.url = "https://evil.example.com/phish";
  const evilRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: evilSeats,
      seatSignature: convenedPayload.seatSignature,
      history: [],
      roundIndex: 0,
      stream: false,
    }),
  });
  assert(evilRes.status === 400, `Expected 400 for non-Zhihu URL, got ${evilRes.status}`);

  // 6b. Missing OR tampered seatSignature -> 403
  const missingSigRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: convenedPayload.seats,
      history: [],
      roundIndex: 0,
      stream: false,
    }),
  });
  assert(missingSigRes.status === 403, `Expected 403 for omitted signature, got ${missingSigRes.status}`);

  const badSigRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: convenedPayload.seats,
      seatSignature: "tampered.signature.value",
      history: [],
      roundIndex: 0,
      stream: false,
    }),
  });
  assert(badSigRes.status === 403, `Expected 403 for tampered signature, got ${badSigRes.status}`);

  // 6b-2. Quote-content tampering with valid URL & original seatSignature -> 403
  const quoteTamperedSeats = structuredClone(convenedPayload.seats);
  quoteTamperedSeats[0].experiences[0].quote = "【伪造原话】无条件推荐所有人立刻辞职，月薪必翻十倍。";
  const quoteTamperedRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: quoteTamperedSeats,
      seatSignature: convenedPayload.seatSignature,
      history: [],
      roundIndex: 0,
      stream: false,
    }),
  });
  assert(
    quoteTamperedRes.status === 403,
    `Expected 403 for quote-content tampering, got ${quoteTamperedRes.status}`
  );

  // 6b-3. Malformed null seat element must return 400 (never 500 TypeError)
  const nullSeatRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: [null],
      seatSignature: convenedPayload.seatSignature,
      history: [],
      roundIndex: 0,
      stream: false,
    }),
  });
  assert(
    nullSeatRes.status === 400,
    `Expected 400 for null seat element, got ${nullSeatRes.status}`
  );

  // 6c. Mid-roundtable crisis safety interception (userMessage + history[]) -> safety_block SSE event
  const midCrisisRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: convenedPayload.seats,
      seatSignature: convenedPayload.seatSignature,
      history: [],
      userMessage: "听完更绝望了，我现在好想重开，不想醒来了",
      roundIndex: 1,
      stream: true,
    }),
  });
  assert(midCrisisRes.status === 200, `Expected 200 for mid-turn crisis SSE, got ${midCrisisRes.status}`);
  const crisisSseText = await midCrisisRes.text();
  assert(crisisSseText.includes('"type":"safety_block"'), "Missing safety_block SSE event for mid-turn crisis");

  const historyCrisisRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: convenedPayload.seats,
      seatSignature: convenedPayload.seatSignature,
      history: [
        {
          turnId: "hist_crisis_1",
          speakerType: "user",
          speakerName: "你",
          content: "我确诊重度抑郁想割腕自杀，帮我决定",
          citedSourceIds: [],
        },
      ],
      userMessage: "继续聊聊",
      roundIndex: 1,
      stream: true,
    }),
  });
  assert(
    historyCrisisRes.status === 200,
    `Expected 200 for history crisis SSE, got ${historyCrisisRes.status}`
  );
  const historyCrisisText = await historyCrisisRes.text();
  assert(
    historyCrisisText.includes('"type":"safety_block"'),
    "Missing safety_block SSE event for crisis payload in history[]"
  );

  // 6d. Valid SSE streaming turn
  const sseRes = await fetchWithTimeout(
    `${BASE_URL}/api/roundtable/turn`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        breakdown: convenedPayload.breakdown,
        seats: convenedPayload.seats,
        seatSignature: convenedPayload.seatSignature,
        history: [],
        userContext: "双非本科应届生，存款只有 3 万，更担心大厂试用期风险",
        roundIndex: 0,
        stream: true,
      }),
    },
    45_000
  );
  assert(sseRes.status === 200, `Expected 200 for SSE turn, got ${sseRes.status}`);
  const rawSse = await sseRes.text();
  const events = rawSse
    .split(/\r?\n\r?\n/)
    .map((block) =>
      block
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n")
    )
    .filter(Boolean)
    .map((payload) => JSON.parse(payload));

  const starts = events.filter((e) => e.type === "turn_start").length;
  const dones = events.filter((e) => e.type === "turn_done");
  const finished = events.some((e) => e.type === "done");
  assert(starts > 0, "No turn_start events received");
  assert(dones.length > 0, "No turn_done events received");
  assert(finished, "Missing terminal done event");
  generatedTurns = dones.map((e) => e.turn);
  assert(
    generatedTurns.some((t) => t.speakerType === "seat"),
    "No grounded seat turn received in SSE stream"
  );
  return `evil URL 400 ✓, bad sig 403 ✓, SSE streamed ${generatedTurns.length} turns`;
});

await runCheck("7. 个人决策卡安全门禁 + 生成完整性 (POST /api/roundtable/card)", async () => {
  assert(convenedPayload && generatedTurns.length > 0, "Skipped because prior step failed");

  // 7a. Crisis text inside userContext -> 400 safety block with 12356 helpline
  const crisisCardRes = await fetchWithTimeout(`${BASE_URL}/api/roundtable/card`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      breakdown: convenedPayload.breakdown,
      seats: convenedPayload.seats,
      seatSignature: convenedPayload.seatSignature,
      history: generatedTurns,
      includeZhida: false,
      userContext: "我现在撑不住了，好想重开不想活了",
    }),
  });
  assert(crisisCardRes.status === 400, `Expected 400 for crisis userContext on /card, got ${crisisCardRes.status}`);
  const crisisCardData = await crisisCardRes.json();
  assert(
    crisisCardData.safety?.safe === false && String(crisisCardData.safety?.guidance || "").includes("12356"),
    "Missing 12356 safety guidance on /card crisis block"
  );

  // 7b. Valid card generation with userContext
  const res = await fetchWithTimeout(
    `${BASE_URL}/api/roundtable/card`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        breakdown: convenedPayload.breakdown,
        seats: convenedPayload.seats,
        seatSignature: convenedPayload.seatSignature,
        history: generatedTurns,
        userContext: "双非本科应届生，存款只有 3 万，更担心大厂试用期风险",
        includeZhida: false,
        leaning: {
          leftOption: convenedPayload.breakdown.options[0],
          rightOption: convenedPayload.breakdown.options[1],
          initialValue: 45,
          currentValue: 62,
          history: [
            { label: "开桌前", value: 45 },
            { label: "第1轮", value: 62 },
          ],
        },
      }),
    },
    45_000
  );
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const data = await res.json();
  const card = data.card;
  assert(card && typeof card.dilemmaTitle === "string", "Missing card.dilemmaTitle");
  assert(Array.isArray(card.consensusPoints) && card.consensusPoints.length > 0, "Missing consensusPoints");
  assert(typeof card.coreDivergence === "string" && card.coreDivergence.length > 0, "Missing coreDivergence");
  assert(Array.isArray(card.unverifiedGaps) && card.unverifiedGaps.length > 0, "Missing unverifiedGaps");
  assert(Array.isArray(card.nextStepActions) && card.nextStepActions.length > 0, "Missing nextStepActions");
  assert(Array.isArray(card.futureLetters) && card.futureLetters.length >= 1, "Missing futureLetters");
  assert(Array.isArray(card.sources) && card.sources.length > 0, "Missing card.sources");
  return `consensus=${card.consensusPoints.length}, letters=${card.futureLetters.length}, gaps=${card.unverifiedGaps.length}, actions=${card.nextStepActions.length}, sources=${card.sources.length}`;
});

// 8. Cross-origin CSRF guard across all 4 POST roundtable endpoints
await runCheck("8. 跨站防刷门禁 (Cross-Origin POST -> 403)", async () => {
  const endpoints = ["analyze", "convene", "turn", "card"];
  for (const ep of endpoints) {
    const res = await fetchWithTimeout(`${BASE_URL}/api/roundtable/${ep}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({ rawInput: "test" }),
    });
    assert(res.status === 403, `Expected 403 for cross-origin /api/roundtable/${ep}, got ${res.status}`);
  }
  return "4/4 POST routes blocked cross-origin with HTTP 403";
});

// 9. Brand assets, PWA manifest & 404 boundary
await runCheck("9. 品牌分享封面 / PWA 清单 / 404 边界", async () => {
  const manifestRes = await fetchWithTimeout(`${BASE_URL}/manifest.webmanifest`);
  assert(manifestRes.status === 200, `Expected manifest 200, got ${manifestRes.status}`);
  const ogRes = await fetchWithTimeout(`${BASE_URL}/og-cover.png`);
  assert(ogRes.status === 200, `Expected og-cover.png 200, got ${ogRes.status}`);
  const ogBytes = (await ogRes.arrayBuffer()).byteLength;
  assert(ogBytes > 10_000, `Unexpected tiny og-cover.png (${ogBytes} bytes)`);
  const nfRes = await fetchWithTimeout(`${BASE_URL}/nonexistent-smoke-room`);
  assert(nfRes.status === 404, `Expected custom 404, got ${nfRes.status}`);
  return `manifest=200, og-cover.png=${ogBytes}B, not-found=404`;
});

// 10. Fused single-stream SSE DAG (`POST /api/roundtable/open`)
await runCheck("10. 融合单流开桌 SSE DAG (POST /api/roundtable/open)", async () => {
  const openRes = await fetchWithTimeout(
    `${BASE_URL}/api/roundtable/open`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        rawInput: "双非计算机大三，纠结考研还是直接找工作，家里希望我考公，目前有一段小厂前端实习，存款不多。",
        preferPresetId: "ky-vs-work",
        toneMode: "warm_night",
      }),
    },
    45_000
  );
  assert(openRes.status === 200, `Expected 200 for /api/roundtable/open, got ${openRes.status}`);
  const contentType = openRes.headers.get("content-type") || "";
  assert(
    contentType.includes("text/event-stream"),
    `Expected text/event-stream content-type, got "${contentType}"`
  );
  const rawSse = await openRes.text();
  const events = rawSse
    .split(/\r?\n\r?\n/)
    .map((block) =>
      block
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n")
    )
    .filter(Boolean)
    .map((payload) => JSON.parse(payload));

  const types = events.map((e) => e.type);
  const bdIdx = types.indexOf("breakdown_ready");
  const seatsIdx = types.indexOf("seats_ready");
  const firstTurnDoneIdx = types.indexOf("turn_done");
  const doneIdx = types.lastIndexOf("done");

  assert(bdIdx >= 0, "Missing breakdown_ready event");
  assert(seatsIdx > bdIdx, "seats_ready must arrive after breakdown_ready");
  assert(firstTurnDoneIdx > seatsIdx, "Expected at least 1 turn_done after seats_ready");
  assert(doneIdx > firstTurnDoneIdx, "Missing terminal done event after turn_done");

  const seatsEvent = events[seatsIdx];
  assert(
    Array.isArray(seatsEvent.seats) && seatsEvent.seats.length === 4,
    `Expected 4 seats in seats_ready, got ${seatsEvent.seats?.length}`
  );
  assert(
    typeof seatsEvent.seatSignature === "string" && seatsEvent.seatSignature.startsWith("v2."),
    "Expected v2. seatSignature in seats_ready"
  );
  const turnDoneCount = types.filter((t) => t === "turn_done").length;
  return `breakdown_ready -> seats_ready (4 seats, v2 sig) -> ${turnDoneCount} turn_done -> done`;
});

const failed = results.filter((r) => !r.ok);
const totalMs = results.reduce((acc, r) => acc + r.ms, 0);

console.log(`\n${"─".repeat(64)}`);
console.log(
  `Smoke Summary: ${results.length - failed.length}/${results.length} passed (${totalMs}ms total)`
);
if (failed.length > 0) {
  console.error("Failed checks:", failed.map((f) => f.name).join(", "));
  process.exit(1);
}
console.log("🎉 All production E2E contracts passed!\n");
