#!/usr/bin/env node
/**
 * 知乎黑客松 S3 提交前合规与质量门禁脚本
 * 用法：pnpm check:submit
 */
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
          (s.experiences || []).every((e) => /^https:\/\/(www|zhuanlan)\.zhihu\.com\//.test(e.source?.url || ""))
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

// 3. Check required docs
for (const doc of [
  "README.md",
  "LICENSE",
  "docs/plan.md",
  "docs/roadmap.md",
  "docs/demo-and-pitch.md",
  ".env.example",
]) {
  if (fs.existsSync(path.join(ROOT, doc))) pass(`文档存在：${doc}`);
  else fail(`缺少必需文档：${doc}`);
}

// 4. Static secret scan across tracked source/doc folders
const SCAN_DIRS = ["src", "scripts", "docs", "data", "devlog", "public"];
const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{24,}/,
  /ZHIHU_ACCESS_SECRET\s*=\s*[A-Za-z0-9]{16,}/,
  /LLM_API_KEY\s*=\s*[A-Za-z0-9+/=_-]{20,}/,
  /ZHIHU_OAUTH_APP_KEY\s*=\s*[A-Za-z0-9+/=_-]{12,}/,
];

let leakedFiles = [];
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(ts|tsx|js|mjs|json|md|css|txt)$/.test(entry.name)) {
      if (entry.name.startsWith("probe-") || entry.name.startsWith("eval-")) continue;
      const content = fs.readFileSync(full, "utf8");
      if (SECRET_PATTERNS.some((re) => re.test(content))) {
        leakedFiles.push(path.relative(ROOT, full));
      }
    }
  }
}
for (const d of SCAN_DIRS) walk(path.join(ROOT, d));

if (leakedFiles.length === 0) pass("静态密钥零泄漏扫描通过（src/scripts/docs/data/devlog/public 干净）");
else fail(`检测到疑似硬编码密钥：${leakedFiles.join(", ")}`);

if (failures > 0) {
  console.error(`\n⚠️ 提交前自检未通过（共 ${failures} 项失败）`);
  process.exit(1);
}
console.log("\n🎉 所有提交前静态门禁项全部通过！");
