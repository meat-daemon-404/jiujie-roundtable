import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

const apiDir = path.join(repoRoot, "src", "app", "api");
const stashDir = path.join(repoRoot, `.cf-api-stash-${process.pid}`);
const manifestPath = path.join(repoRoot, "src", "app", "manifest.ts");
const outDir = path.join(repoRoot, "out");
const nextCacheDir = path.join(repoRoot, ".next");

let apiMoved = false;
let origManifestContent = null;

function restoreWorkspace() {
  if (origManifestContent !== null) {
    fs.writeFileSync(manifestPath, origManifestContent, "utf8");
    origManifestContent = null;
  }
  if (apiMoved) {
    if (fs.existsSync(stashDir) && !fs.existsSync(apiDir)) {
      fs.renameSync(stashDir, apiDir);
      apiMoved = false;
    }
  }
}

process.on("SIGINT", () => {
  restoreWorkspace();
  process.exit(130);
});
process.on("SIGTERM", () => {
  restoreWorkspace();
  process.exit(143);
});
process.on("exit", () => {
  restoreWorkspace();
});

const CLOUDFLARE_HEADERS = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-DNS-Prefetch-Control: on

/
  Cache-Control: public, max-age=120, s-maxage=3600, stale-while-revalidate=86400

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable

/assets/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400

/og-cover.png
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
`;

function main() {
  // Clean stale .next/types and previous ./out so static export starts spotless
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(path.join(nextCacheDir, "types"), { recursive: true, force: true });

  if (fs.existsSync(apiDir)) {
    fs.renameSync(apiDir, stashDir);
    apiMoved = true;
  }
  if (fs.existsSync(manifestPath)) {
    const raw = fs.readFileSync(manifestPath, "utf8");
    if (!/export\s+const\s+dynamic\s*=/.test(raw)) {
      origManifestContent = raw;
      fs.writeFileSync(manifestPath, `export const dynamic = "force-static";\n${raw}`, "utf8");
    }
  }

  let exitCode = 0;
  try {
    const isWin = process.platform === "win32";
    const result = spawnSync(
      isWin ? "pnpm.cmd" : "pnpm",
      ["exec", "next", "build"],
      {
        cwd: repoRoot,
        stdio: "inherit",
        shell: isWin,
        env: {
          ...process.env,
          STATIC_EXPORT: "1",
        },
      }
    );
    exitCode = result.status ?? 1;
  } finally {
    restoreWorkspace();
  }

  if (exitCode !== 0) {
    console.error(`[build-cf-static] next build failed with exit code ${exitCode}`);
    process.exit(exitCode);
  }

  // Exclude oversized demo.mp4 (14.2 MB) from Cloudflare Static Assets hot bundle
  const demoMp4 = path.join(outDir, "demo.mp4");
  if (fs.existsSync(demoMp4)) {
    fs.rmSync(demoMp4, { force: true });
    console.log("[build-cf-static] excluded out/demo.mp4 from static assets bundle");
  }

  // Write Cloudflare Static Assets _headers file
  fs.writeFileSync(path.join(outDir, "_headers"), CLOUDFLARE_HEADERS, "utf8");

  // Assert required static deliverables exist and are non-empty
  const requiredFiles = [
    "index.html",
    "demo.html",
    "9f43195e371087d3851dc52bef644346.txt",
    "og-cover.png",
    "manifest.webmanifest",
    "icon.svg",
  ];

  const missing = [];
  for (const rel of requiredFiles) {
    const full = path.join(outDir, rel);
    if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
      missing.push(rel);
    }
  }
  if (missing.length > 0) {
    console.error(`[build-cf-static] Missing required static outputs: ${missing.join(", ")}`);
    process.exit(1);
  }

  const verifyTxt = fs
    .readFileSync(path.join(outDir, "9f43195e371087d3851dc52bef644346.txt"), "utf8")
    .trim();
  if (verifyTxt !== "ade501d813462c135958487aa2e4c03ad251c19c") {
    console.error("[build-cf-static] WeChat domain verification TXT content mismatch!");
    process.exit(1);
  }

  console.log("[build-cf-static] Static export ./out verified cleanly.");
}

main();
