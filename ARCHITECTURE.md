# 纠结圆桌（Jiujie Roundtable）工程架构与交接手册

> 给评委与接手工程师的 10 分钟速通指南：只讲**数据主链路**、**目录边界**和**4 条绝不能破坏的隐式不变量**。

---

## 一、核心数据流（3 步直达圆桌）

```text
[首页输入 / 知乎问题链接 / 分层热榜]
        │
        ▼  POST /api/roundtable/analyze
  pipeline/analyze.ts  ──▶  前置安全熔断(safety.ts) + 拆解 DilemmaBreakdown (透传 request.signal)
        │                   ──▶ 无条件后置全字段安全核查(checkDilemmaSafetyFields，含非 URL 路径)
        │                   (topicKind: personal_choice | public_debate, quickContextChips, 2 条精准检索词)
        ▼  POST /api/roundtable/convene（预置 8 题走 0ms presetId 直达，完全跳过 /convene）
  pipeline/convene.ts  ──▶  知乎原问题直连 / zhihu_search(650ms 有界节流 + LRU + singleflight)
        │                   ──▶ 聚出 4 席 + 签发 server sessionId 与不可变内容 SHA-256 HMAC (seatSignature)
        ▼  POST /api/roundtable/turn (Broadcast-Delay SSE 零撤回流式 + 4 席并行压测)
  pipeline/turn.ts     ──▶  主持真流式 + 席位发射重叠预取核校（预置/自定义变数压测 4 席分两波并行）
        │                   ──▶ 三层零伪造验席(session-store.ts) + 危机熔断
        │                   ──▶ 跨单位中/阿数字防洗白自修复(citation.ts: 20k ↔ 2万 ↔ 20000元)
        ▼  POST /api/roundtable/card
  pipeline/card.ts     ──▶  个人决策卡 / 多方观点复盘卡（首屏 30 秒核心结论 + 深度复盘双 Tab）
                            ──▶ 与 DESIGN.md 同源的声明式 PosterBlock 2× Canvas 海报 / Markdown / .ics / A4 打印 / 本地档案(Undo)
```

---

## 二、目录职责边界

| 目录 / 文件 | 职责 |
|---|---|
| `DESIGN.md` | 融合 Claude / Notion / Stripe / Apple 工艺原则的暖橡木编辑设计系统规范（4 层暖纸表面、4 阶暖墨、3 层暖棕阴影、100% 国内离线字体栈、Emil Kowalski 细指针门控动效） |
| `src/lib/roundtable/pipeline/` | 服务端 4 阶段编排（`analyze.ts` / `convene.ts` / `turn.ts` / `card.ts` / `shared.ts`），由 `pipeline/index.ts` 统一导出；`analyze/route.ts` 强制前置 + 无条件后置全字段安全复检 |
| `src/lib/roundtable/citation.ts` | `[来源:ID]` 强制校验 + 中/阿数字全覆盖防引用洗白守门员（`findUnsupportedQuantitativeClaims`），内置跨单位薪资等价归一化（`20k` ↔ `2万` ↔ `20000元`、`w`/`千`/`百万`/`千万`/`块`） |
| `src/lib/roundtable/seat-token.ts` & `session-store.ts` | 三层零伪造鉴权：静态真原帖包 `presetId` 0ms 秒开 + 进程内 `sessionId` 缓存同时锁定 `seats` 与 `breakdown`（省 95% 请求体且防篡改 `rawInput` 污染数字白名单）+ 不可变内容 SHA-256 HMAC `seatSignature` 兜底（缺签/篡改即 `403`，非知乎链接即 `400`） |
| `src/lib/roundtable/card-poster.ts` & `card-markdown.ts` | 由 `card-export.ts` 统一导出的双导出模块：`card-poster.ts` 承载与 `DESIGN.md` 完全同源的 `PosterBlock / stackPosterBlocks()` 2× 高清 Canvas 海报引擎（暖纸/暖橡木色阶、`#d6c7b0` 暖心路中线、Claude 风格 `#1c1917` 深炭锚点刘看山寄语 + `#c89d66` 黄铜边饰、iOS 16M 像素保护、CJK 避头标点）；`card-markdown.ts` 承载 Markdown 纪要与 RFC 5545 `.ics` 日历导出 |
| `src/lib/roundtable/safety.ts` | 心理危机（12356）/ 医疗 / 法律高风险前置、后置全字段与中途全链路安全熔断（`checkDilemmaSafety` / `checkDilemmaSafetyFields`） |
| `src/lib/roundtable/focus-lens.ts` | 纯本地维度覆盖与盲区透视演算（绝不画伪精确打分指针） |
| `src/lib/roundtable/similarity.ts` | 浏览器安全 0ms 定性处境相似度计算（`处境高度相似 / 部分相近`） |
| `src/lib/roundtable/session.ts` & `history.ts` | `sessionStorage` 4 小时未散场自动续聊 & `localStorage` 本地决策档案、回访打卡与归档删除恢复（配合 Sonner Toast 一键 Undo 撤销） |
| `src/lib/zhihu/client.ts` & `oauth.ts` | 知乎开放平台客户端（`globalThis` 单例、650ms 有界节流防自锁、`singleflight` 去重、混合 TTL LRU、`askZhida` 缓存、WAF HTML 安全解析）与无状态 HMAC Cookie OAuth（64 位 `uid` 无损解析 + 抗 `X-Forwarded-Host` 注入） |
| `src/lib/llm/client.ts` | OpenAI 兼容双模型客户端（支持 SSE 流式、HTTP-200 内联错误容灾、`LLM_FALLBACK_*` 双端点自动切换与 `AbortSignal` 透传） |
| `src/lib/roundtable/credibility.ts` | 非模型客观可信度体检、词级证据高亮与跨周期年份提取（`extractMentionedYear`、`<= 2022` 温和衰减与提醒） |
| `src/lib/roundtable/bias-mirror.ts` | 零 API 确定性「反确认偏误防偏听觉察」+「本场倾听镜像」+「3 张动态现实变数沙盘 / `+ 自定义变数` 抗压姿态分类」纯引擎 |
| `src/lib/roundtable/roundtable-reducer.ts` | 前端圆桌显式有限状态机纯 Reducer（`RESET_ALL`/`EDIT_DILEMMA`/`RECORD_SHOCK_RESULT`/`DISMISS_BIAS_NUDGE` 等原子跃迁，彻底消灭残影状态与闭包竞态） |
| `src/lib/roundtable/useRoundtableController.ts` | 基于 `roundtableReducer` 的圆桌控制器 Hook，拆出 `useRoundtableStream.ts`（SSE 消费与 403 自动 HMAC 回退）、`useRoundtableEffects.ts`（OAuth/深链/续聊/快捷键）与 `useRoundtableVoice.ts`（多声线分句播客防 Chromium 15s 卡死） |
| `src/components/` & `src/app/globals.css` | 遵循 `DESIGN.md` 的全站暖橡木 UI 组件（全量 `lucide-react` 线框图标 + `sonner` 轻提示 + `?demo=1` 投屏大字模式 + 干净 `@media print` A4 打印）：`RoundtableWorkspace`、`LandingView`、`StagePreviewCard`、`AgendaWarmupPanel`、`RoundtableStage`（含 `+ 自定义变数` 压力沙盘）、`TabletopArt`、`SeatChairCard`、`FocusLensPanel`、`MinutesPanel`、`SourceDialog`、`DecisionCardView`、`TimeCapsuleSection`、`ArchiveSection` |
| `docs/pitch-deck.html` | `1920×1080` 固定舞台 6 页离线可放映决赛路演幻灯片（与 `DESIGN.md` 同源 Token、官方评分权重 `35/25/25/8/7`、5 套刘看山 GIF、键盘/全屏/提词器 `N`/打印 PDF） |

---

## 三、4 条绝不能破坏的隐式不变量（改代码前必读！）

1. **`seatSignature` 字段边界 vs 前端 0ms 重算相似度**：
   - `seat-token.ts` 仅对**服务端不可变证据字段**（`seatId` / `label` / `stanceTag` / `outcomeTag` / `experiences` 原帖与引文）做 SHA-256 指纹签名，**刻意不包含** `matchTier` / `matchReason`。
   - 因此前端在圆桌内随时调用 `enrichSeatSimilarity()` 更新「处境高度相似」徽章不会破坏签名；**切勿**在前端修改上述 5 个签名字段，也**切勿**把 UI 标注字段塞进 `canonicalSeatDigest()`。
2. **传闻防洗白白名单隔离 & 全链路无条件安全熔断**：
   - `sanitizeContextForEvidenceWhitelist()` 允许用户自述（存款/年龄等）放行以避免误杀，但凡含 `听说/据说/网传` 等外部传闻子句**必须剥离**，严禁让用户传闻通过 `[来源:ID]` 洗白成知乎原帖数据；跨单位薪资归一化仅针对等价换算（`20k` ↔ `2万` ↔ `20000元`），不放宽无根据数值。
   - `/analyze`、`/convene`、`/turn`、`/card` 四个入口**全部必须执行** `checkDilemmaSafety()`，且 `/analyze` 在 LLM 拆解返回后**无论是否传入知乎 URL 都必须无条件执行** `checkDilemmaSafetyFields()` 后置复检。
3. **单常驻 Node 实例（`replicas = 1`）与边缘 Workers 兼容约定**：
   - 知乎 650ms 全局有界节流器、30–60 分钟 LRU 缓存、`singleflight` 去重以及 `rate-limit.ts` 单 IP + `__global__` 全站熔断总闸均驻留单进程内存；自托管部署请保持 `replicas = 1`（支持 `output: "standalone"` 非 root Docker），勿无 Redis 直接水平扩多副本。
   - 线上 Cloudflare Workers 边缘部署（`@opennextjs/cloudflare`）依赖三层无状态兜底保持稳态：OAuth 与席位校验支持无状态 HMAC、`rate-limit.ts` 在存在 `cf-ray` 时自动采信 `cf-connecting-ip`、`/api/hot-dilemmas` 输出 `s-maxage=3600` 边缘缓存以保护 100/天 `hot_list` 配额。
4. **向后兼容的数据契约（不破坏历史档案与预置包）**：
   - `DecisionCard.futureLetters` 与 `ActiveRoundtableSession.followUpNote` 为历史持久化键名（UI 已升级为「过来人时间胶囊」与 `userContext`），读取/保存时保持字段兼容，避免老用户本地档案或 `data/presets/starters.json` 失效。
   - 新增任何针对个人决策的文案/模块时，同步检查 `breakdown.topicKind === "public_debate"` 分支，确保知乎热议观点圆桌不“串味”。

---

## 四、改完代码后的标准验收口令

```bash
pnpm test          # 27 组 / 237 项单元测试（覆盖全部 10 条 API 路由与核心引擎）
pnpm typecheck     # next typegen + tsc --noEmit
pnpm lint          # ESLint 0 错误 / 0 警告
pnpm check:submit  # 全仓库 Git 跟踪文件静态密钥零泄漏 + DESIGN/Pitch/LaunchKit/预置包合规门禁
pnpm build         # Next.js standalone 生产构建（国内离线零外网字体依赖）
pnpm smoke:e2e     # 9/9 零知乎额度端到端契约冒烟（含防伪 403 / 跨站 403 / OG / PWA / 404 边界）
```
