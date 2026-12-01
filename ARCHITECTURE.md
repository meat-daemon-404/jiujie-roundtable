# 纠结圆桌（Jiujie Roundtable）工程架构与交接手册

> 给新接手工程师的 10 分钟速通指南：只讲**数据主链路**、**目录边界**和**4 条绝不能破坏的隐式不变量**。

---

## 一、核心数据流（3 步直达圆桌）

```text
[首页输入 / 知乎问题链接 / 分层热榜]
        │
        ▼  POST /api/roundtable/analyze
  pipeline/analyze.ts  ──▶  安全熔断(safety.ts) + 拆解 DilemmaBreakdown
        │                   (topicKind: personal_choice | public_debate,
        │                    quickContextChips, 精准 2 条 searchQueries)
        ▼  POST /api/roundtable/convene（预置 8 题走 0ms presetId 直达，完全跳过 /convene）
  pipeline/convene.ts  ──▶  知乎原问题直连 / zhihu_search(节流+LRU+singleflight)
        │                   ──▶ 聚出 4 席 + 签发 server sessionId 与不可变 HMAC (seatSignature)
        ▼  POST /api/roundtable/turn (Broadcast-Delay SSE 零撤回流式 + 4 席并行压测)
  pipeline/turn.ts     ──▶  主持真流式 + 席位发射重叠预取核校（压力测试 4 席分两波并行）
        │                   ──▶ 三层零伪造验席(session-store.ts) + 危机熔断 + 数值防洗白自修复(citation.ts)
        ▼  POST /api/roundtable/card
  pipeline/card.ts     ──▶  决策卡 / 多方观点复盘卡（首屏 30 秒核心结论 + 深度复盘双 Tab）
                            ──▶ 单一数据源声明式 PosterBlock 2× Canvas 海报 / Markdown / .ics / A4 全展开打印 / 本地档案
```

---

## 二、目录职责边界

| 目录 / 文件 | 职责 |
|---|---|
| `src/lib/roundtable/pipeline/` | 服务端 4 阶段编排（`analyze.ts` / `convene.ts` / `turn.ts` / `card.ts` / `shared.ts`），由 `pipeline/index.ts` 统一导出 |
| `src/lib/roundtable/citation.ts` | `[来源:ID]` 强制校验 + 中/阿数字全覆盖防引用洗白守门员（`findUnsupportedQuantitativeClaims`） |
| `src/lib/roundtable/seat-token.ts` & `session-store.ts` | 三层零伪造鉴权：静态真原帖包 `presetId` 0ms 秒开 + 进程内 `sessionId` 缓存同时锁定 `seats` 与 `breakdown`（省 95% 请求体且防篡改 `rawInput` 污染数字白名单）+ 不可变内容 SHA-256 HMAC `seatSignature` 兜底（缺签/篡改即 `403`，非知乎链接即 `400`） |
| `src/lib/roundtable/card-poster.ts` & `card-markdown.ts` | 由 `card-export.ts` 统一导出的双导出模块：`card-poster.ts` 承载单一数据源 `PosterBlock / stackPosterBlocks()` 2× 高清 Canvas 海报引擎（含 CJK 避头标点与多色压测胶囊），`card-markdown.ts` 承载 Markdown 纪要与 `.ics` 日历导出 |
| `src/lib/roundtable/safety.ts` | 心理危机（12356）/ 医疗 / 法律高风险前置与中途安全熔断 |
| `src/lib/roundtable/focus-lens.ts` | 纯本地维度覆盖与盲区透视演算（绝不画伪精确打分指针） |
| `src/lib/roundtable/similarity.ts` | 浏览器安全 0ms 定性处境相似度计算（`处境高度相似 / 部分相近`） |
| `src/lib/roundtable/session.ts` & `history.ts` | `sessionStorage` 4 小时未散场自动续聊 & `localStorage` 本地决策档案与回访打卡 |
| `src/lib/zhihu/client.ts` & `oauth.ts` | 知乎开放平台客户端（650ms 有界节流 + `singleflight` + LRU + WAF 安全解析）与无状态 HMAC Cookie OAuth |
| `src/lib/llm/client.ts` | OpenAI 兼容双模型客户端（支持 SSE 流式 + `LLM_FALLBACK_*` 双端点自动容灾） |
| `src/lib/roundtable/credibility.ts` | 非模型客观可信度体检、词级证据高亮与跨周期年份提取（`extractMentionedYear`、`<= 2022` 温和衰减与提醒） |
| `src/lib/roundtable/bias-mirror.ts` | 零 API 确定性「反确认偏误防偏听觉察」+「本场倾听镜像」+「3 张动态现实变数沙盘与抗压姿态分类」纯引擎 |
| `src/lib/roundtable/roundtable-reducer.ts` | 前端圆桌显式有限状态机纯 Reducer（`RESET_ALL`/`EDIT_DILEMMA`/`RECORD_SHOCK_RESULT`/`DISMISS_BIAS_NUDGE` 等原子跃迁，彻底消灭残影状态与闭包竞态） |
| `src/lib/roundtable/useRoundtableController.ts` | 基于 `roundtableReducer` 的圆桌控制器 Hook，拆出 `useRoundtableStream.ts`（SSE 流消费与 403 自动 HMAC 回退）与 `useRoundtableEffects.ts`（OAuth/深链/续聊持久化/快捷键） |
| `src/components/` | `RoundtableWorkspace`（顶层壳）+ `LandingView` + `StagePreviewCard` / `AgendaWarmupPanel` / `RoundtableStage`（纯实时舞台）+ `SeatChairCard` / `FocusLensPanel` / `MinutesPanel` / `DecisionCardView`（两层渐进披露）/ `TimeCapsuleSection` |

---

## 三、4 条绝不能破坏的隐式不变量（改代码前必读！）

1. **`seatSignature` 字段边界 vs 前端 0ms 重算相似度**：
   - `seat-token.ts` 仅对**服务端不可变证据字段**（`seatId` / `label` / `stanceTag` / `outcomeTag` / `experiences` 原帖与引文）做 SHA-256 指纹签名，**刻意不包含** `matchTier` / `matchReason`。
   - 因此前端在圆桌内随时调用 `enrichSeatSimilarity()` 更新「🎯 处境高度相似」徽章不会破坏签名；**切勿**在前端修改上述 5 个签名字段，也**切勿**把 UI 标注字段塞进 `canonicalSeatDigest()`。
2. **传闻防洗白白名单隔离（`sanitizeContextForEvidenceWhitelist`）**：
   - 用户的 `userContext`（个人存款/年龄等自述）可放行以避免误杀正常回应，但凡含 `听说/据说/网传` 等外部传闻子句**必须剥离**，严禁让用户传闻通过 `[来源:ID]` 洗白成知乎原帖数据。
   - `/analyze`、`/convene`、`/turn`、`/card` 四个入口**全部必须执行** `checkDilemmaSafety()`。
3. **单常驻 Node 实例运行前提（`replicas = 1`）**：
   - 知乎 650ms 全局节流器、30–60 分钟 LRU 缓存、`singleflight` 去重以及 `rate-limit.ts` 单 IP + `__global__` 全站熔断总闸均驻留单进程内存。
   - 赛期部署请保持 `replicas = 1`（支持 `output: "standalone"` 非 root Docker），勿无 Redis 直接水平扩多副本，否则会并发触发知乎 `30001`。
4. **向后兼容的数据契约（不破坏历史档案与预置包）**：
   - `DecisionCard.futureLetters` 与 `ActiveRoundtableSession.followUpNote` 为历史持久化键名（UI 已升级为「过来人时间胶囊」与 `userContext`），读取/保存时保持字段兼容，避免老用户本地档案或 `data/presets/starters.json` 失效。
   - 新增任何针对个人决策的文案/模块时，同步检查 `breakdown.topicKind === "public_debate"` 分支，确保知乎热议观点圆桌不“串味”。

---

## 四、改完代码后的标准验收口令

```bash
pnpm test          # 25 组 / 178 项单元测试
pnpm typecheck     # next typegen + tsc --noEmit
pnpm lint          # ESLint 0 警告
pnpm check:submit  # 全仓库 Git 跟踪文件静态密钥零泄漏与合规门禁
pnpm build         # Next.js standalone 生产构建（国内离线无外网字体依赖）
pnpm smoke:e2e     # 9 项零知乎额度端到端契约冒烟（含跨站 403 / OG / PWA / 404 边界）
```
