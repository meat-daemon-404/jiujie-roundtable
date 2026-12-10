# 纠结圆桌（Jiujie Roundtable）零服务器 100× 边缘架构与稳定性全面重构规格

- **日期**: 2026-12-10
- **基线版本**: `f880db5`（Cloudflare Workers `f42b341a`，OpenNext 4.26 MB `handler.mjs`，首页 JS 789 KB raw / 250 KB gz）
- **选定方案**: 方案一 — **Web-Standard 共享核心 + 双适配器零重复架构**（Next.js Static Export + ~100 KB Hono Cloudflare Worker + 免费 KV / R2 / AI Gateway 优雅探测）
- **核心约束**:
  1. **零新增服务器**：100% 运行在 Cloudflare 免费额度（Workers Static Assets、Workers KV、可选 R2、可选 AI Gateway）与现有 LLM / 知乎 API 之上。
  2. **视觉与功能零回归**：桌面端（`>=640px` 1000px 原生知乎双栏）与手机端（`<640px` 原生知乎 App 通栏白卡 + 8px `#F6F6F6` 分隔带）像素级保持不变；微信域名验证文件 `/9f43195e371087d3851dc52bef644346.txt` 与全部现有 API 契约保持 100% 兼容。
  3. **GitHub 评委开箱即用**：主仓库本地 `pnpm dev`、`pnpm test`、`pnpm check:submit`、`pnpm build` 保持全通，彻底消灭主仓库与 `scratch/jiujie-cf` 的双份配置漂移。
  4. **评审期零断服**：通过 Cloudflare `wrangler versions upload` 预览验证全绿后灰度切换，保留上一生产版本 `f42b341a` 秒级回滚能力。

---

## 1. 背景与二阶红队基线问题

基于对上线版本 `f880db5` 的实机压测与代码审计，必须在本轮一次性根治以下 **8 项实锤缺陷** 与 **3 项数量级架构瓶颈**：

| 编号 | 缺陷 / 瓶颈 | 代码证据 | 目标结果 |
|---|---|---|---|
| B1 | 首页 `/` 冷启动 `860–2256ms`、`cf-cache-status: (none)` | `scratch/jiujie-cf/open-next.config.ts` 使用 `incrementalCache: "dummy"`，每次冷请求硬启动 4.26 MB `handler.mjs` | 静态导出直出 Static Assets：**`15–40ms` TTFB（~50×）**，Worker 缩至 **~100 KB（~35×）** |
| B2 | LLM 非流式对冲引发 1.5×–2.0× 静默双倍计费；流式无首字对冲 | `src/lib/llm/client.ts:59-60` 对冲延迟（4.5s/6.5s）低于 p50；`streamComplete` 无 TTFT 切备 | 移除非流式固定对冲，仅在流式 TTFT > 8s 时切换备选端点；修复双端点重试与 `completeJson` 断路器记账 |
| B3 | 跨孤岛 OAuth 登出吊销是未调用死代码 | `src/app/api/auth/zhihu/me/route.ts:15` 仍调同步 `getSession(sid)`，`getSessionVerifiedCrossIsolate` 0 调用 | 接入 `JIUJIE_KV` 吊销表并在 `/api/auth/zhihu/me` 真正 `await` 校验 |
| B4 | SWR 后台刷新与 Singleflight 存在 `request.signal` 信号投毒；`convene` 漏缓存键 | `edge-cache.ts:161,329`、`analyze/convene/route.ts` 共享请求 `signal`；`convene` 缓存键漏 `followUpNote`/`userProfile` | 统一 `EdgeStore`（L1/KV/caches.default），Singleflight 与 `waitUntil` 使用独立超时 `AbortController`；补齐缓存键 |
| B5 | 会话防抖保存自我击穿且幽灵复活已清空会话 | `useRoundtableEffects.ts:151-170` cleanup 同步调 `flushNow()` | 尾沿防抖 + 仅 `pagehide`/`visibilitychange(hidden)` 落盘 + 单调 `clearVersion` 防复活 |
| B6 | `MinutesComposer` 报错丢草稿、中文 IME 误发送、`memo` 失效、深夜提示词泄漏 | `MinutesPanel.tsx:393-417`、`RoundtableWorkspace.tsx:786-797` | 显式 `source: "composer"` 错误恢复、`isComposing` 拦截、ref 稳定回调、独立 `toneMode` 协议字段 |
| B7 | Windows 1140px 布局闪塌、后台标签 RAF 冻结丢字、知乎 App 安卓存图失败 | `RoundtableStage.tsx:243-251`、`useRoundtableStream.ts:161-175`、`card-poster.ts:172-174` | Tailwind v4 `@container` 替换 `ResizeObserver`；`visibilitychange` 切定时器 + 中断 flush；识别 `ZhihuHybrid` 等内置浏览器 |
| B8 | 冷链路 4 跳串行 ~26s；首页剩余 227 KB Stage 2/3 JS + 761 KB GIF + 14.2 MB `demo.mp4` | `page.tsx` 全量拉起 `RoundtableWorkspace`；`analyze→convene→turn` 3 跳串行 | 融合单流 SSE DAG `POST /api/roundtable/open`（冷首字 `11.5s → ~2s`）；Stage 1/2 懒拆包（再省 ~155 KB JS）；GIF→WebP（-85%）；`demo.mp4` 迁出热静态包 |

---

## 2. 边缘运行时、免费云底座与安全架构

### 2.1 生产拓扑（零 OpenNext）

```text
Client (Desktop / WeChat / Zhihu App)
  │
  ▼ Cloudflare Edge (300+ PoPs · jiujie.scholarmatrix.cc.cd)
  ├── Static Assets (./out: /, /_next/*, /assets/*.webp, /9f43195e...txt, /og-cover.png, /manifest.webmanifest)
  │     └── PoP 直接返回，0ms Worker 冷启动，15–40ms TTFB
  │
  └── /api/* (run_worker_first = ["/api/*"])
        └── ~100 KB Hono Worker (src/server/worker.ts, <15ms cold start)
              ├── L1: Isolate RAM LRU (30s) + Signal-Detached Singleflight
              ├── L2: Cloudflare Workers KV (binding: JIUJIE_KV, 免费 100k 读/天, 300+ PoP 共享)
              ├── L3: caches.default (按真实 request.origin 构造缓存 URL，KV 不可用或写入额度保护时兜底)
              ├── Media (可选): Cloudflare R2 (demo.mp4，若账号未开通 R2 则移出 ./out 不阻塞构建)
              └── LLM (可选): Cloudflare AI Gateway (单环境变量 LLM_GATEWAY_BASE_URL 热接入，未配置时直连)
```

### 2.2 单一真相源与双适配器边界

| 单元 | 路径 | 职责与输入/输出契约 | 依赖边界 |
|---|---|---|---|
| **Runtime Context** | `src/server/runtime.ts` | 统一抽象 `RuntimeEnv`（`env` 键值、可选 `kv?: KVNamespaceLike`、`waitUntil?: (p: Promise<unknown>) => void`、`origin: string`），兼容 Cloudflare Workers、Next.js Node 与 Vitest | 0 `node:*` 依赖 |
| **Web-Standard Handlers** | `src/server/handlers/*.ts` | 11 个纯 Fetch 处理器：`health`、`hot-dilemmas`、`auth-zhihu-{login,callback,me,logout}`、`roundtable-{analyze,convene,turn,card,extract,open}`，签名统一为 `(req: Request, rt: RuntimeContext) => Promise<Response>` | 仅依赖 `src/lib/**` Web-Standard 模块 |
| **Cloudflare Hono Entry** | `src/server/worker.ts` + 根目录 `wrangler.jsonc` | 将 `/api/*` 挂载到上述 11 个 Handler，非 `/api/*` 回落 `env.ASSETS.fetch(req)`；统一注入安全响应头与全局异常 JSON 兜底 | `hono` + `src/server/handlers/*` |
| **Next.js Local Proxy** | `src/app/api/**/route.ts` | 3 行薄代理，将 Next `Request` 转为 `RuntimeContext` 调用同一 `src/server/handlers/*` | 零业务逻辑 |
| **Static Export Build** | `next.config.ts` + `scripts/build-cf-static.mjs` | 本地 `pnpm dev` / `pnpm build` 正常运行完整 Next.js App Router；生产 `pnpm build:cf` 通过 `STATIC_EXPORT=1` 输出纯静态 `./out`（静态导出时隔离 `src/app/api` 动态路由且自动排除未使用的 `demo.mp4`，构建脚本负责确保 `out/9f43195e371087d3851dc52bef644346.txt`、`out/manifest.webmanifest`、`out/icon.svg`、`out/og-cover.png` 完整就位） | 彻底废弃 `scratch/jiujie-cf` 独立副本 |

### 2.3 Web Crypto 与无状态安全简化

1. **全量迁移至 Web Crypto（`crypto.subtle`）**：
   - `src/lib/roundtable/seat-token.ts` 与 `src/lib/zhihu/oauth.ts` 改用 `globalThis.crypto.subtle`（HMAC-SHA256 / SHA-256，Node 20+ 与 Cloudflare Workers 原生零 polyfill）。
   - 会话与席位签名优先读取独立密钥 `APP_SESSION_SECRET`（未配置时再按明确告警回落 `ZHIHU_CLIENT_SECRET`，不再复用知乎 API 访问密钥 `ZHIHU_ACCESS_SECRET`）。
2. **删除 344 行 `session-store.ts` 内存会话缓存与旧 v1 降级**：
   - 取消孤岛本地 `SESSION_STORE` RAM LRU（在无状态 Workers 上跨孤岛必 miss 且徒增 `SESSION_EXPIRED` 复杂度）。
   - 仅签发与校验 **`v2.` 强绑定 HMAC**，规范化摘要覆盖 `seats` + `breakdown.{rawInput, summary, options, topicKind, keyFactors, sourceQuestionUrl}`，并保留 0ms 预置 `presetId` 验证通路。
3. **跨孤岛全局 OAuth 登出吊销**：
   - `POST /api/auth/zhihu/logout` `await` 调用 `revokeSession(sid, remainingTtlSec, rt)`，写入 `JIUJIE_KV`（key `revoked:<sha256(sid)>`，TTL 等于 Cookie 剩余秒数，最少 60s）并同步写 L3 `caches.default` 与 L1 内存。
   - `GET /api/auth/zhihu/me` 真正 `await getSessionVerifiedCrossIsolate(sid, rt)`，全网 300+ 节点登出即刻生效。

---

## 3. 统一缓存、单流 SSE DAG 与 LLM/知乎性能架构

### 3.1 统一 `EdgeStore`（收口 4 处冗余缓存）

替换分散在 `edge-cache.ts`、`hot-dilemmas/route.ts`、`health/route.ts` 与 `zhihu/client.ts` 中的多套缓存逻辑，统一由 `src/lib/cache/edge-store.ts` 提供：

- **三层查询顺序**：`L1 Isolate LRU`（30s，防同孤岛重复反序列化）→ `L2 JIUJIE_KV`（300+ PoP 全局共享，写操作受 TTL 节流保护免费 1,000 次写/天额度）→ `L3 caches.default`（以真实 `rt.origin` 构造缓存键）。
- **信号彻底解耦（根治 B4）**：
  - Singleflight `inFlight` Map 存储共享任务，共享任务使用**独立 `AbortController`（受上限超时保护）**，绝不绑定首位调用者的 `req.signal`；单次调用方仍可通过竞态 `req.signal` 提前退出等待，但不打断其他合并中的用户。
  - `stale-while-revalidate` 后台刷新在 `rt.waitUntil()` 内使用独立超时 `AbortController`，绝不因原始 HTTP 响应结束而被取消。
  - `stale-if-error` 影子副本保留 24 小时，知乎 `30002` 额度耗尽时继续返回最近一次有效热榜与检索结果。
- **修复 `convene` 缓存键**：将 `normalize(followUpNote)` 与 `normalize(userProfile)` 哈希纳入 `convene` 缓存键（空背景共享公共缓存，带个性化背景的用户各自隔离）。
- **KV 免费写额度守护**：`JIUJIE_KV` 仅用于高复用全局数据（`hot_dilemmas` ~24 写/天、`zhihu_search`/`zhihu_answers` ~200 写/天、`analyze`/`convene` ~200 写/天、`oauth_revoked` 极低频），并附带每日写入安全上限熔断（逼近阈值自动仅写 `L1 + L3 caches.default`），确保永不超额报错。

### 3.2 融合单流 SSE DAG：`POST /api/roundtable/open`

为消除冷启动 3 跳 HTTP 串行瀑布（`analyze 4s → convene 5.9s → turn 6.5s = 16.4s`），新增 `POST /api/roundtable/open` 单流端点（同时完整保留原有 `/analyze`、`/convene`、`/turn` 端点兼容 E2E 与外部调用）：

1. **事件协议（SSE）**：
   - `event: breakdown_ready` — `{ breakdown, mode, edgeCache }`
   - `event: seats_ready` — `{ seats, sources, seatSignature, evidenceAudit, mode, degradedReason }`
   - `event: turn_preparing` / `turn_start` / `turn_delta` / `turn_done` — 与现有 `/api/roundtable/turn` 100% 同构，复用前端同一套流式消费逻辑
   - `event: safety_block` / `event: done` / `event: error` + 每 10 秒 `: keepalive\n\n` 心跳
2. **并行 DAG 编排**：
   - **`t = 0ms`**：安全前置校验（`<1ms`）→ 精确命中预置则直接 0ms 跳过 `analyze`/`convene` 进入开场流；否则**并行启动**「`<1ms` 启发式提取关键词 + 预搜知乎问答」与「`analyze` fast LLM 拆解」。
   - **`t ≈ 1.2s`**：`analyze` 完成即推送 `breakdown_ready`（前端立即渲染议题与热身信息），同时仅在 `analyze` 生成的新搜索词显著优于启发式关键词时补发 1 次增量检索，否则直接复用已返回的知乎池完成 4 席聚类。
   - **`t ≈ 2.0s`**：推送 `seats_ready`（含 `v2.` 签名），立即**并行启动** 主持人刘看山流式开场 + Seat 0 后台生成 + Seat 1 后台生成（不再等待主持人说完才启动 Seat 1），主持人推完后 Seat 0/1 几乎零间隙连续输出。

### 3.3 LLM 与决策卡零浪费改造

- **停掉静默双倍计费（根治 B2）**：
  - 删除 `runHedgedDualEndpoint` 对非流式 `complete` / `completeJson` 的固定延迟双发逻辑；
  - 保留端点级 **Circuit Breaker**（连败 3 次熔断 30s + 半开探测），修复双端点单次失败不重试与 `completeJson` 绕过断路器记账的漏洞；
  - 为 `streamComplete` 新增 **TTFT 首字超时切换**（仅当主端点在 `8,000ms` 内连 1 个 token 都没吐出时才 abort 主端点并切备选端点，同时消灭 25s 白屏与双倍计费）；
  - 支持可选 `LLM_GATEWAY_BASE_URL`：配置 Cloudflare AI Gateway 地址后自动走网关前缀，原生获得网关缓存与延迟监控。
- **减少 `turn.ts` 数字幻觉二次返工**：在席位系统提示词中直接注入该席位原帖允许引用的具体数值清单（来自 `extractQuantitativeTokens`），让模型首遍即合乎事实核验，降低 `+2.5s` 串行修复触发率。
- **加速 `card.ts`（`9.4s → ~3–4s`）**：去重已出现在对话历史中的长原帖引文，将 `card` 生成拆为 `fast` 层并行生成 `[核心共识与盲区 JSON, 未来来信与行动清单 JSON]`（失败安全降级单次调用），显著压缩生成等待。

---

## 4. 前端极简岛屿架构、8 漏洞清零与媒体减重

### 4.1 首页 JS 再减重 ~155 KB + 媒体减重 85%

1. **Stage 1 / Stage 2 物理拆包**：
   - `src/app/page.tsx` 渲染轻量 `<LandingShell />`（Stage 1 提问框 + 精选试听 + 预置卡片 + 热榜 + 登录徽章）；
   - 将整个圆桌会话引擎（`useSessionStore`、`useTurnEngine`、`useCardActions`、`roundtable-reducer`、`useRoundtableStream`、`bias-mirror`、`reverse-question`、`similarity`、`RoundtableStage`、`MinutesPanel`、`DecisionCardView`）封装为按需动态加载的 `<RoundtableSessionShell />`，仅在点击开桌、恢复本地会话、或 URL 带 `?starter=`/`?q=`/`#card=` 时加载（首页空闲后预取 chunk 保持切屏顺滑）；
   - `useRoundtableVoice`（796 行）改为首次点击朗读/播客连播时懒加载；
   - 用 ~50 行零依赖 `<ToastHost />` 替换首屏常驻的 48.3 KB `sonner`（保持相同提示视觉与无障碍 `aria-live`）。
2. **动图与视频瘦身**：
   - `public/assets/kanshan/*.gif`（5 张共 761 KB）转为有损高质量动态 WebP（目标总计 `~100–130 KB`，-85%），更新 `KanshanHost.tsx` 与 `LandingView.tsx` 引用路径；
   - `public/demo.mp4`（14.2 MB）从生产静态包 `./out` 排除（若开通 R2 则上传至 R2 并配置播放 URL，未开通 R2 时不进 Workers Static Assets 热包）。

### 4.2 拆解四大巨石模块（高内聚、易维护）

| 原巨石文件 | 拆分后职责清晰的子单元 |
|---|---|
| `useRoundtableController.ts` (1,798L) | `useSessionStore.ts`（状态与持久化）+ `useTurnEngine.ts`（单流 `/open`、追问、黑天鹅、交锋）+ `useCardActions.ts`（决策卡与档案回访）+ 轻量组合入口 |
| `RoundtableStage.tsx` (1,273L) | `StageHeaderBar.tsx` + `SpatialArena.tsx` + `ShockSandbox.tsx` + `LeaningCommitBar.tsx` |
| `MinutesPanel.tsx` (1,201L) | `MemoizedTurnCard.tsx`（含 `content-visibility: auto; contain-intrinsic-size: 160px`）+ `MinutesComposer.tsx` + `VoiceToolbar.tsx` |
| `LandingView.tsx` (1,243L) | `AskComposerCard.tsx` + `FeaturedRoundtableCard.tsx` + `StarterFeedList.tsx` + `LandingRightRail.tsx` |

### 4.3 彻底清零 Wave 48 暴露的前端/微信/知乎 App 漏洞

1. **`MinutesComposer` 四连修（B6）**：
   - 提交追问时传入 `{ source: "composer", rawText }`，发生超时/429/安全拦截时发回 `draftRestore: { seq, text }`，100% 恢复用户草稿；
   - `onKeyDown` 增加 `!e.nativeEvent.isComposing && e.keyCode !== 229` 拦截中文拼音输入法回车；
   - 通过稳定 ref 回调与 `memo(MinutesComposer)` 隔离流式刷新重渲染；
   - 「深夜暖聊」改为 API 独立字段 `toneMode: "warm_night"`（仅服务端拼入提示词，永不拼接进用户气泡文本）。
2. **`sessionStorage` 持久化根治（B5）**：
   - 改为纯尾沿 500ms `setTimeout` 防抖，**effect cleanup 仅 `clearTimeout`，绝不调用 `flushNow()`**；
   - 仅在 `pagehide` 与 `visibilitychange(hidden)` 时同步落盘；
   - 引入单调递增 `clearVersionRef`，调用 `clearActiveSession()` 后递增版本号，彻底杜绝「新开一桌 / 修改议题」后旧会话幽灵复活。
3. **Tailwind v4 原生 `@container` 单树 CSS Grid 替换 `ResizeObserver`（B7）**：
   - 删除 `RoundtableStage.tsx` 里的 `window.innerWidth >= 700` 与 `620px` `ResizeObserver`；
   - 外层声明 `@container`，通过单一 4 席 DOM 树 + `@[580px]:` CSS Grid 区域重排（窄容器横滑 4 席，宽容器三栏「左 2 席 | 中央圆桌 | 右 2 席」，并与桌面双栏 `min-[1200px]:grid-cols-12` 对齐），同时达成 **仅挂载 4 张席位卡 + 0 JS + 0 闪跳 + 0 Windows 1140px 闪塌**。
4. **后台流式防冻与知乎 App 存图兼容（B7）**：
   - `useRoundtableStream.ts` 监听 `document` `visibilitychange`：页面切后台时立即取消挂起 RAF 并切换为 `setTimeout(32ms)` 刷新；`AbortError` / 超时退出前强制执行 `flushPendingDeltas()` 保证尾部零丢字；
   - `card-poster.ts` 的 `isInlinePosterPreviewPreferred()` 补全 `ZhihuHybrid|osee2unifiedRelease|Lark|BytedanceWebview|xhs|CriOS|EdgiOS|FxiOS`；海报预览弹窗补齐 `Escape` 关闭、焦点管理与 `body` 滚动锁定；支持 `OffscreenCanvas` Web Worker 异步绘制（不支持时自动平滑降级主线程 Canvas + 保留 `drawRoundedRect` 兜底）。
   - `presets-meta.ts` 由 `scripts/build-presets.mjs` 单源同步生成校验，防止与 `starters.json` 漂移。

---

## 5. 测试验收标准与零断服灰度发布

### 5.1 自动化门禁（上线前必过）

1. **静态与单元门禁**：`pnpm typecheck`、`pnpm lint`、`pnpm check:submit`、`pnpm test` 全绿（在现有 269 条基础上新增 ≥15 条回归单测：Web Crypto v2 HMAC 强绑定、KV 跨孤岛登出吊销、Singleflight/SWR 信号隔离、`/api/roundtable/open` 单流事件序、LLM 流式 8s TTFT 切备且非流式零双发、草稿报错恢复、会话 `clearVersion` 防复活、知乎 App WebView 探测）。
2. **双构建门禁**：
   - 本地 Next.js 构建 `pnpm build` 通过（验证 GitHub 评委开箱体验）；
   - 生产静态导出 + Hono Worker 构建 `pnpm build:cf` 通过（验证 `out/` 含预渲染 HTML + 微信 TXT + WebP，且 Hono Worker 产物 `< 250 KB` 远小于原 4.26 MB）。

### 5.2 零断服灰度上线与前后验收

1. **预览通道验证**：通过 `wrangler versions upload` 上传新版本但不立即切流量，针对预览 URL 跑通 `smoke-e2e.mjs`（9/9 + 新增 `/api/roundtable/open` 检查）及微信验证 TXT 200 检查。
2. **切换正式流量 + 实机复核**：确认全绿后切换至 `jiujie.scholarmatrix.cc.cd`，复测以下硬指标并做 `360×780` 手机端 / `1440×900` 桌面端视觉抽检（保留 `f42b341a` 秒级回滚）：
   - `GET /` 边缘直出 TTFB `< 100ms`（跨海 RTT 扣除后边缘处理 `~10–30ms`）；
   - Worker 产物从 `4.26 MB` 降至 `~100–200 KB`，冷启动 `< 30ms`；
   - 首页 `/` 首屏客户端 JS 从 `789 KB` 降至 `<= 640 KB` raw（业务 JS 减重 >60%），动图从 `761 KB` 降至 `<= 150 KB`；
   - 重复 `/analyze` / `/convene` 跨孤岛命中 `JIUJIE_KV` 全局缓存；冷启动 `/api/roundtable/open` 首字 `< 3s`、完整开场 `< 7s`。
