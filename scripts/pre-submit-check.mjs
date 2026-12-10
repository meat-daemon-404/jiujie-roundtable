#!/usr/bin/env node
/**
 * 知乎黑客松 S3 提交前合规与质量门禁脚本
 * 用法：pnpm check:submit
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
let failures = 0;

function pass(msg) {
  console.log(`✅ ${msg}`);
}
function fail(msg) {
  console.error(`❌ ${msg}`);
  failures++;
}

// 1. Check presets pack has 8 real Zhihu starters
const presetsPath = path.join(ROOT, "data", "presets", "starters.json");
if (!fs.existsSync(presetsPath)) {
  fail("缺少 data/presets/starters.json");
} else {
  const packs = JSON.parse(fs.readFileSync(presetsPath, "utf8"));
  const valid =
    Array.isArray(packs) &&
    packs.length >= 8 &&
    packs.every(
      (p) =>
        p.isRealZhihuPack &&
        Array.isArray(p.seats) &&
        p.seats.length >= 3 &&
        p.seats.every((s) =>
          (s.experiences || []).every((e) =>
            /^https:\/\/(www|zhuanlan|m)\.zhihu\.com\//.test(e.source?.url || "")
          )
        )
    );
  if (valid) pass(`${packs.length} 份真实知乎预置包完整，全部原帖 URL 均为合法知乎域名`);
  else fail("data/presets/starters.json 存在不完整或非知乎原帖链接的项");
}

// 2. Check Liu Kanshan IP NOTICE & custom app icon
const noticePath = path.join(ROOT, "public", "assets", "kanshan", "NOTICE.md");
if (fs.existsSync(noticePath)) pass("刘看山 IP 合规声明 NOTICE.md 已就位");
else fail("缺少 public/assets/kanshan/NOTICE.md");

if (fs.existsSync(path.join(ROOT, "src", "app", "icon.svg"))) {
  pass("自定义品牌图标 src/app/icon.svg 已就位");
} else {
  fail("缺少自定义图标 src/app/icon.svg");
}

for (const asset of [
  "public/og-cover.png",
  "src/app/manifest.ts",
  "src/app/error.tsx",
  "src/app/not-found.tsx",
]) {
  if (fs.existsSync(path.join(ROOT, asset))) pass(`品牌/容错资产就位：${asset}`);
  else fail(`缺少必需资产：${asset}`);
}

// 3. Check required docs & Docker hygiene
for (const doc of [
  "README.md",
  "ARCHITECTURE.md",
  "DESIGN.md",
  "LICENSE",
  "wrangler.jsonc",
  "docs/plan.md",
  "docs/roadmap.md",
  "docs/demo-and-pitch.md",
  "docs/launch-day-kit.md",
  "docs/pitch-deck.html",
  ".env.example",
  ".dockerignore",
]) {
  if (fs.existsSync(path.join(ROOT, doc))) pass(`文档/配置存在：${doc}`);
  else fail(`缺少必需文件：${doc}`);
}

// 4. Full-repo tracked-file secret scan (includes root configs, scripts, workflows; forbids tracked .env.local)
const SECRET_PATTERNS = [
  /sk-(?:proj-|ant-|or-v1-)?[A-Za-z0-9_-]{20,}/,
  /(?:ZHIHU_ACCESS_SECRET|LLM_API_KEY|LLM_FALLBACK_API_KEY|ZHIHU_OAUTH_APP_KEY|APP_SESSION_SECRET|SESSION_SECRET|ROUNDTABLE_SIGNING_SECRET)[ \t]*[:=][ \t]*['"]?(?!test[-_])[A-Za-z0-9+/=_.-]{16,}['"]?/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/,
];

const TEXT_EXT_RE = /\.(ts|tsx|js|mjs|cjs|json|jsonc|md|css|txt|yml|yaml|sh|env|example)$|^Dockerfile$/i;
const SKIP_GENERATED_RE = /^devlog\/(?:probe|eval)-.*\.json$/i;

let trackedFiles = [];
try {
  trackedFiles = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);
} catch {
  fail("无法执行 git ls-files 扫描已跟踪文件");
}

const forbiddenEnvTracked = trackedFiles.filter(
  (f) => /(?:^|\/)\.env(?:\..+)?$/i.test(f) && !/(?:^|\/)\.env\.example$/i.test(f)
);
if (forbiddenEnvTracked.length > 0) {
  fail(`检测到敏感 .env 文件被 Git 跟踪：${forbiddenEnvTracked.join(", ")}`);
}

const leakedFiles = [];
for (const rel of trackedFiles) {
  const normalized = rel.replace(/\\/g, "/");
  if (SKIP_GENERATED_RE.test(normalized)) continue;
  if (normalized === "scripts/pre-submit-check.mjs") continue;
  const base = path.basename(normalized);
  if (!TEXT_EXT_RE.test(base)) continue;

  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
  const content = fs.readFileSync(full, "utf8");
  if (SECRET_PATTERNS.some((re) => re.test(content))) {
    leakedFiles.push(normalized);
  }
}

if (leakedFiles.length === 0) {
  pass(`全仓库静态密钥零泄漏扫描通过（已核查 ${trackedFiles.length} 个 Git 跟踪文件）`);
} else {
  fail(`检测到疑似硬编码密钥：${leakedFiles.join(", ")}`);
}

if (failures > 0) {
  console.error(`\n⚠️ 提交前自检未通过（共 ${failures} 项失败）`);
  process.exit(1);
}
console.log("\n🎉 所有提交前静态门禁项全部通过！");
