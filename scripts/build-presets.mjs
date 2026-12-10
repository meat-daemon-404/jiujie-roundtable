#!/usr/bin/env node
/**
 * 用真实知乎开放能力（zhihu_search）+ Deepseek-v4-flash 离线生成 5 个高频纠结的真实预置包
 * 输出到 data/presets/starters.json（100% 真实知乎原帖 URL、作者、赞同数与摘录）
 * 用法：pnpm build:presets
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ENV_LOCAL = path.join(ROOT, ".env.local");
const OUT_PATH = path.join(ROOT, "data", "presets", "starters.json");
const META_PATH = path.join(ROOT, "src", "lib", "roundtable", "presets-meta.ts");
const FEATURED_PREVIEW_IDS = ["ky-vs-work", "bigtech-vs-soe", "sz-vs-hometown"];

/**
 * Verifies that `src/lib/roundtable/presets-meta.ts` stays in sync with
 * `data/presets/starters.json` (all starter IDs, titles, prompts, and featured seat labels/votes).
 */
function verifyPresetsMetaSync() {
  if (!fs.existsSync(OUT_PATH)) {
    throw new Error(`Missing ${path.relative(ROOT, OUT_PATH)}`);
  }
  if (!fs.existsSync(META_PATH)) {
    throw new Error(`Missing ${path.relative(ROOT, META_PATH)}`);
  }
  const packs = JSON.parse(fs.readFileSync(OUT_PATH, "utf8"));
  const metaSrc = fs.readFileSync(META_PATH, "utf8");
  const errors = [];

  if (!Array.isArray(packs) || packs.length === 0) {
    throw new Error("data/presets/starters.json must contain a non-empty array");
  }

  for (const pack of packs) {
    if (!metaSrc.includes(`id: "${pack.id}"`)) {
      errors.push(`presets-meta.ts missing starter id "${pack.id}"`);
    }
    if (!metaSrc.includes(`title: ${JSON.stringify(pack.title)}`)) {
      errors.push(`presets-meta.ts title mismatch for "${pack.id}"`);
    }
    if (!metaSrc.includes(`prompt: ${JSON.stringify(pack.rawInput)}`)) {
      errors.push(`presets-meta.ts prompt mismatch for "${pack.id}"`);
    }
  }

  for (const featuredId of FEATURED_PREVIEW_IDS) {
    const pack = packs.find((p) => p.id === featuredId);
    if (!pack) {
      errors.push(`starters.json missing featured preset "${featuredId}"`);
      continue;
    }
    if (!metaSrc.includes(`"${featuredId}": {`)) {
      errors.push(`presets-meta.ts FEATURED_PRESET_PREVIEWS missing "${featuredId}"`);
      continue;
    }
    for (const seat of (pack.seats || []).slice(0, 4)) {
      if (!metaSrc.includes(`label: ${JSON.stringify(seat.label)}`)) {
        errors.push(`presets-meta.ts missing featured seat label "${seat.label}" for "${featuredId}"`);
      }
      const firstExp = seat.experiences?.[0];
      if (firstExp?.source?.voteUpCount !== undefined) {
        if (!metaSrc.includes(`voteUpCount: ${firstExp.source.voteUpCount}`)) {
          errors.push(
            `presets-meta.ts voteUpCount mismatch (${firstExp.source.voteUpCount}) for "${featuredId}/${seat.seatId}"`
          );
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`presets-meta.ts out of sync with starters.json:\n- ${errors.join("\n- ")}`);
  }
  console.log(`✅ presets-meta.ts verified in sync with ${packs.length} presets in starters.json`);
}

function loadEnvLocal() {
  if (!fs.existsSync(ENV_LOCAL)) return;
  for (const line of fs.readFileSync(ENV_LOCAL, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}

const STARTERS = [
  {
    id: "ky-vs-work",
    tag: "升学 / 求职",
    title: "双非计算机大三：考研、工作还是考公？",
    rawInput: "双非计算机大三，纠结考研还是直接找工作，家里希望我考公，目前有一段小厂前端实习，存款不多。",
    queries: [
      "双非计算机 考研还是直接工作 后悔吗",
      "计算机考研二战失败 去工作 感受",
      "计算机本科直接工作 三年后 考公 感受",
    ],
  },
  {
    id: "bigtech-vs-soe",
    tag: "Offer 选择",
    title: "大厂高薪加班 vs 国企低薪稳定",
    rawInput: "应届拿到互联网大厂高薪但加班多的 offer，和一个稳定但薪资低一半的国企，怎么选？",
    queries: [
      "应届生 大厂还是国企 后悔吗",
      "互联网大厂跳槽到国企 后悔吗 感受",
      "国企呆了几年 辞职 出来 体验",
    ],
  },
  {
    id: "sz-vs-hometown",
    tag: "城市选择",
    title: "深圳工作三年：留湾区还是回二线省会？",
    rawInput: "在深圳工作三年，攒了点钱但买房压力很大，纠结继续留大湾区拼几年还是回二线省会定居。",
    queries: [
      "离开深圳 回二线城市 后悔吗",
      "深圳工作几年 回老家 感受 后来怎么样",
      "留在深圳 买不起房 坚持 值得吗",
    ],
  },
  {
    id: "hk-master",
    tag: "留学深造",
    title: "普通家庭花 30 万读一年制港硕值不值？",
    rawInput: "预算有限，普通家庭纠结要不要花 30 万去香港读一年制授课硕，还是留在国内直接工作。",
    queries: [
      "香港 一年制硕士 回国 找工作 后悔吗",
      "花30万 读港硕 值不值得 感受",
      "普通家庭 读港硕 体验 后来怎么样",
    ],
  },
  {
    id: "indie-dev",
    tag: "独立开发",
    title: "副业月入 5000：在职做还是辞职全职？",
    rawInput: "自己业余做的 AI 小工具月入 5000 了，纠结继续在职兼顾副业，还是辞职全职做独立开发者。",
    queries: [
      "辞职做独立开发者 一年后 后悔吗",
      "全职独立开发 失败 收入 真实",
      "在职做独立开发 副业 体验 感受",
    ],
  },
  {
    id: "phd-vs-job",
    tag: "读博深造",
    title: "研二拿到实习转正，导师劝我直博该去吗？",
    rawInput: "研二拿到一个中厂算法岗实习转正，导师劝我留下来直博，纠结读博还是硕士毕业直接工作。",
    queries: [
      "硕士毕业 直接工作还是读博 后悔吗",
      "读博中途退学 感受 后来怎么样",
      "放弃读博直接工作 三年后 感受",
    ],
  },
  {
    id: "gap-quit",
    tag: "裸辞休整",
    title: "工作内耗严重失眠：攒了半年存款要裸辞吗？",
    rawInput: "现在的工作内耗很严重、经常失眠，手头有 6 个月存款，纠结先裸辞休息半年还是骑驴找马。",
    queries: [
      "裸辞休息半年 后来怎么样 后悔吗",
      "裸辞之后 找工作 真实感受",
      "工作太内耗 辞职休息 值得吗",
    ],
  },
  {
    id: "love-vs-city",
    tag: "异地与城市",
    title: "恋爱四年毕业异地：该为对方放弃理想城市吗？",
    rawInput: "和对象恋爱四年，毕业面临异地，两个人的职业机会在不同城市，纠结该不该为了对方妥协换城市。",
    queries: [
      "为了对象 放弃理想城市 工作 后悔吗",
      "为爱去另一个城市 几年后 怎么样",
      "毕业异地恋 妥协 还是分手 过来人",
    ],
  },
];

const MARKETING_NOISE = /(培训机构|保过班|私信领取|加微信|点击咨询|陪跑复盘|报班指南|留服代办)/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function zhihuSearch(query, secret, attempt = 0) {
  const url = new URL("/api/v1/content/zhihu_search", "https://developer.zhihu.com");
  url.searchParams.set("Query", query);
  url.searchParams.set("Count", "10");
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${secret}`,
      "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
      "Content-Type": "application/json",
    },
  });
  const json = await resp.json();
  if (json.Code === 30001 && attempt < 2) {
    await sleep(1500);
    return zhihuSearch(query, secret, attempt + 1);
  }
  if (json.Code !== 0) throw new Error(`zhihu_search failed (${json.Code}): ${json.Message}`);
  return json.Data?.Items || [];
}

async function llmJson(messages) {
  const baseUrl = (process.env.LLM_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  const model = (process.env.LLM_MODEL_FAST || process.env.LLM_MODEL_MAIN || "").trim();
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 1400,
      response_format: { type: "json_object" },
    }),
  });
  if (!resp.ok) throw new Error(`LLM HTTP ${resp.status}`);
  const data = await resp.json();
  const raw = data.choices?.[0]?.message?.content?.trim() || "{}";
  return JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, ""));
}

async function main() {
  if (process.argv.includes("--verify-meta") || process.argv.includes("--check")) {
    verifyPresetsMetaSync();
    return;
  }
  loadEnvLocal();
  const secret = process.env.ZHIHU_ACCESS_SECRET?.trim();
  const llmKey = process.env.LLM_API_KEY?.trim();
  if (!secret || !llmKey) {
    console.error("❌ 需要先在 .env.local 配置 ZHIHU_ACCESS_SECRET 和 LLM_API_KEY");
    process.exit(1);
  }

  const packs = [];

  for (const s of STARTERS) {
    console.log(`\n▶ 正在生成真实预置包 [${s.id}] ${s.title}...`);
    const searchBatches = [];
    for (const q of s.queries) {
      searchBatches.push(await zhihuSearch(q, secret));
      await sleep(800);
    }
    const rawItems = searchBatches.flat();
    const rawFetched = rawItems.length;
    const seen = new Set();
    const candidates = [];

    for (const item of rawItems) {
      if (!item.ContentID || seen.has(item.ContentID)) continue;
      seen.add(item.ContentID);
      const excerpt = (item.ContentText || "").replace(/<\/?em>/gi, "").replace(/\s+/g, " ").trim();
      if (excerpt.length < 70) continue;
      if (MARKETING_NOISE.test(`${item.Title} ${excerpt}`) && (item.VoteUpCount || 0) < 20) continue;
      candidates.push({
        sourceId: `zh_${item.ContentID}`,
        title: (item.Title || "").replace(/\s*-\s*知乎$/, "").trim(),
        url: item.Url,
        authorName: item.AuthorName || "知乎用户",
        voteUpCount: item.VoteUpCount || 0,
        commentCount: item.CommentCount || 0,
        authorityLevel: item.AuthorityLevel || "1",
        // Keep public preset excerpts concise (<= 120 chars) for open-source content compliance
        excerpt: excerpt.slice(0, 120),
        fullSnippet: excerpt.slice(0, 360),
      });
    }

    const dedupOrFiltered = Math.max(0, rawFetched - candidates.length);
    candidates.sort((a, b) => b.voteUpCount - a.voteUpCount);
    const top15 = candidates.slice(0, 15);
    console.log(
      `  实查 ${rawFetched} 篇 → 去重/过滤 ${dedupOrFiltered} 篇 → 保留 ${top15.length} 篇高质量候选`
    );

    const parsed = await llmJson([
      {
        role: "system",
        content: `你是「纠结圆桌」数据策划器。请结合用户纠结和知乎真实回答列表，一次性输出 JSON：
{
  "breakdown": {
    "summary": "≤40字总结",
    "options": ["2-3个备选项"],
    "keyFactors": ["3-4个考量因素"],
    "followUpQuestions": ["1-2句刘看山追问"]
  },
  "seats": [
    {
      "label": "≤10字席位名",
      "stanceTag": "≤6字选择",
      "outcomeTag": "≤6字结局",
      "personaSummary": "≤28字简介",
      "outcomeSentiment": "positive|mixed|regret",
      "sourceIds": ["只填真实存在的 sourceId，1-2个"]
    }
  ]
}
要求：聚出恰好 4 个观点/结局有明显区分的过来人席位，严禁编造 sourceId。`,
      },
      {
        role: "user",
        content: JSON.stringify({
          dilemma: s.rawInput,
          candidates: top15.map((c) => ({
            sourceId: c.sourceId,
            title: c.title,
            votes: c.voteUpCount,
            author: c.authorName,
            excerpt: c.fullSnippet.slice(0, 220),
          })),
        }),
      },
    ]);

    const byId = new Map(top15.map((c) => [c.sourceId, c]));
    const seats = [];
    for (const st of parsed.seats || []) {
      const exps = (st.sourceIds || [])
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map((src) => {
          const cleanSrc = {
            sourceId: src.sourceId,
            title: src.title,
            url: src.url,
            authorName: src.authorName,
            voteUpCount: src.voteUpCount,
            commentCount: src.commentCount,
            authorityLevel: src.authorityLevel,
            excerpt: src.excerpt,
          };
          return {
            sourceId: cleanSrc.sourceId,
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: st.stanceTag || "亲历路径",
            outcomeSentiment: ["positive", "mixed", "regret"].includes(st.outcomeSentiment)
              ? st.outcomeSentiment
              : "mixed",
            backgroundTag: cleanSrc.authorName,
            keyTakeaway: cleanSrc.excerpt.slice(0, 80),
            quote: cleanSrc.excerpt,
            credibilityScore: 0.9,
            source: cleanSrc,
          };
        });
      if (exps.length === 0) continue;
      seats.push({
        seatId: `seat_${seats.length + 1}`,
        label: st.label,
        stanceTag: st.stanceTag,
        outcomeTag: st.outcomeTag,
        personaSummary: st.personaSummary,
        experiences: exps,
      });
    }

    console.log(
      `  ✅ 聚出 ${seats.length} 个席位：${seats.map((x) => `${x.label}(${x.experiences.length}帖)`).join(" | ")}`
    );

    const finalSeats = seats.slice(0, 4);
    const seatedSources = Array.from(
      new Map(finalSeats.flatMap((x) => x.experiences.map((e) => [e.sourceId, e.source]))).values()
    );

    packs.push({
      id: s.id,
      tag: s.tag,
      title: s.title,
      rawInput: s.rawInput,
      isRealZhihuPack: true,
      generatedAt: new Date().toISOString(),
      evidenceAudit: {
        rawFetched,
        dedupOrFiltered,
        candidatesKept: top15.length,
        firstPersonCount: finalSeats.flatMap((x) => x.experiences).length,
        seatSourceCount: seatedSources.length,
        totalVotes: seatedSources.reduce((sum, src) => sum + (src.voteUpCount || 0), 0),
      },
      breakdown: {
        rawInput: s.rawInput,
        summary: parsed.breakdown?.summary || s.title,
        options: parsed.breakdown?.options || ["路径 A", "路径 B"],
        keyFactors: parsed.breakdown?.keyFactors || ["长期发展", "现实成本", "个人偏好"],
        userProfile: { stage: s.tag },
        searchQueries: s.queries,
        followUpQuestions: parsed.breakdown?.followUpQuestions || ["你最担心哪方面的代价？"],
      },
      seats: finalSeats,
    });
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(packs, null, 2), "utf8");
  console.log(`\n🎉 ${packs.length} 份真实知乎预置包已写入：${path.relative(ROOT, OUT_PATH)}`);
  verifyPresetsMetaSync();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
