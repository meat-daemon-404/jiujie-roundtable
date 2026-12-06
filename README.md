# 纠结圆桌（Jiujie Roundtable）

> **2026 知乎黑客松第三期（S3 · 湾区共创季）参赛作品** · 队伍：**纠结圆桌（Team ID：`90301` · 队长：泽火革）** · 赛道：**AI × 陪伴与交互**
>
> 说出你的纠结，**刘看山**把知乎上真正走过每条路的“过来人”请到一张圆形实木桌前，围坐交锋、每句可溯源原帖，最后生成一张可保存、可复盘的个人决策卡。

---

## 评委 30 秒速览（30-Second Judge Scan）

- **公网在线体验**：[https://jiujie-roundtable.yexiangongfang.workers.dev](https://jiujie-roundtable.yexiangongfang.workers.dev)（支持 `?demo=1` 投屏模式与知乎 OAuth 登录）
- **知乎 AI Works 作品页**：[https://www.zhihu.com/project/detail/60742](https://www.zhihu.com/project/detail/60742)
- **开源代码仓库**：[https://github.com/meat-daemon-404/jiujie-roundtable](https://github.com/meat-daemon-404/jiujie-roundtable)
- **核心价值**：面对「考研还是工作 / 大厂还是国企 / 留湾区还是回省会」等没有标准答案的人生抉择，通用 AI 只会给四平八稳的端水清单或顺着用户哄；**「纠结圆桌」100% 基于知乎真实亲历回答**，用「**抛出纠结 → 空间圆桌交锋 → 30 秒个人决策卡**」极简 3 步，让真实过来人同桌交锋、可随时点名与压力测试，并把最终选择权体面交回给人。
- **核心入口文档**：
  - 视觉与交互设计系统（汲取 Claude / Notion / Stripe / Apple 工艺，国内零外网字体）：[DESIGN.md](./DESIGN.md)
  - 10 分钟工程师架构与 4 条核心不变量手册：[ARCHITECTURE.md](./ARCHITECTURE.md)
  - 决赛 6 页离线可放映路演幻灯片（`1920×1080`，键盘/全屏/提词器 `N`/打印 PDF）：[docs/pitch-deck.html](./docs/pitch-deck.html)
  - 3 分钟演示视频脚本 & 5 分钟决赛路演 + Q&A 备战卡：[docs/demo-and-pitch.md](./docs/demo-and-pitch.md)
  - 12 月 5 日 10:00 开闸上线、社区人气冲刺与零翻车演示手册：[docs/launch-day-kit.md](./docs/launch-day-kit.md)
  - 提交版产品说明计划书：[docs/plan.md](./docs/plan.md)

### 已交付核心功能矩阵

| 体验阶段 / 维度 | 已实装能力 |
|---|---|
| **Stage 1 · 极速入座** | 8 场高频人生纠结真原帖预置包 **0ms 秒入圆桌**；支持**粘贴任意知乎问题 URL 直连**或点击经严格决策分诊的「今日知乎热榜」；4 秒入座间隙提供非阻塞零键盘热身卡；支持 `personal_choice`（个人抉择）与 `public_debate`（公共思辨）双语境无串味切换。 |
| **Stage 2 · 空间圆桌交锋** | 左 3D 橡木年轮圆桌（`TabletopArt`）+ 右 14px 编辑级实录并排布局（`1440×900` 首屏全露出、`375×812` 零横向溢出）；**围坐圆桌 ⇄ 理性对照**（1–5 维度权重重排 + 维度盲区提醒）一键切换；**🪞 刘看山反确认偏误防偏听觉察**；**💥 现实黑天鹅压力沙盘**（3 张贴题动态变数卡 + **`+ 自定义变数`** 任意极端假设输入，4 席并行亮明 `🛡️ 原帖有缓冲退路` / `⚠️ 亲历硬伤预警` / `🧭 原帖未遇此变数`）；跨桌 `⚔️` 碰撞弧线、发言席台词气泡、0ms 实时处境相似度重算与多声线有声播客连播（`1×/1.25×/1.5×`）。 |
| **Stage 3 · 30 秒决策卡闭环** | 两层渐进披露：首屏 30 秒核心结论层（本场倾听镜像、实时演化 SVG 心路折线、共识底线 × 分歧本质、跨刷新持久化「今晚 15 分钟验证行动」、Claude 风格深炭锚点刘看山寄语）+ 下方「观点与避坑深读 / 原帖溯源与延伸讨论」双 Tab（A4 打印自动全展开）；支持 **2× 杂志风高清 PNG 海报**（与 `DESIGN.md` 完全同源）、Markdown 纪要、RFC 5545 **7 日 `.ics` 复盘日历**、知乎想法直达文案与归档删除一键 **Undo 撤销**。 |
| **防洗白与全链路安全** | **三层零伪造验席**（`presetId` + `sessionId` 锁议题与席位 + 全量内容 SHA-256 HMAC，篡改或缺签即 `403`）+ **Broadcast-Delay 广播延迟零撤回流水线** + **跨单位中文薪资/数值防洗白守门员**（`20k` ↔ `2万` ↔ `20000元` 等价归一化防误杀同时严拦编造）+ **`/analyze` 无条件非 URL 后置安全复检**（与 `/convene` / `/turn` / `/card` 四入口全覆盖 12356 心理/医疗/法律熔断）。 |
| **视觉与交互工艺** | 专属 **`DESIGN.md`** 暖羊皮纸与橡木设计体系（100% 国内离线本地中英文衬线/无衬线字栈，零外部 CDN/字体请求）；全面切换 **Lucide React** 统一线框图标 + **Sonner** 轻提示系统（含归档删除 Undo 撤销）；遵循 Emil Kowalski 细指针门控微动效与 `prefers-reduced-motion`；内置 `?demo=1` 投屏大字模式与干净 `@media print` A4 打印排版。 |
| **知乎开放生态深度绑定** | 整合 7 项知乎官方能力：`zhihu_search`、`question_answers`、`hot_list`、`question_recommendations`、`zhida-fast-1p5`、知乎黑客松 `OAuth`（无损 64 位 `uid` + 一键带入真实 `headline` 简介）与 **5 套刘看山官方动态 GIF**（`wave / laptop / idle / sway / dribble`）。 |

---

## 实测工程指标与门禁状态

| 指标维度 | 实测成绩 |
|---|---|
| **实时知乎 4 席位覆盖 / 立场分化** | **100%**（20/20 实网题全聚满 4 席，均值 **3.85 独立立场/题**） |
| **双指标事实忠实度** | **96.2%**（75/78 条被审发言忠实，审计覆盖率 **100%**，Broadcast-Delay 物理 **0 撤回闪烁**） |
| **响应速度** | 8 场真原帖预置包 **0ms** 秒入座；实时知乎入座 **P50 = 5.31s / P90 = 5.73s**；4 席并行压测 **~5.6s** |
| **自动化单测与边界覆盖** | **27 测试集 / 231 项单测全绿**（覆盖全部 **10 条 API 路由**：4 路由跨站 `403`、OAuth 64 位无损 `uid`、全链路无条件后置安全熔断、跨单位中/阿数字防洗白、`+ 自定义变数` 4 席并行压测、LLM 流式 200 内联错容灾、iOS 16M 画布面积保护、RFC 5545 日历折行与防撞 UID、热榜严格分诊与 Cloudflare IP 识别） |
| **端到端生产冒烟 (`smoke:e2e`)** | **9/9 零额度契约全绿**（含防伪签名 `403`、跨站 `403`、危机熔断、PWA 清单、1200×630 OG 封面与 404 边界） |
| **部署、视觉与合规门禁** | Next.js 16 `standalone` **国内零外网字体构建** + 非 root Docker `HEALTHCHECK` + `0` ESLint 警告 + `1440×900` & `375×812` 双端零横向溢出 + `pnpm check:submit` 全仓库静态密钥零泄漏 |

---

## 架构亮点（Wave 17–20 冲刺演进）

- **专属 `DESIGN.md` 出版物级设计系统（Wave 19–20）**：融合 Claude（四层暖羊皮纸层级与深炭锚点）、Notion（暖中性 4 阶墨色与低饱和标签）、Stripe（三层暖棕接触阴影与 `tabular-nums`）与 Apple（去噪声首屏三拍焦点与细指针门控抬升）四大品牌工艺原则，完全本土化为国内离线零外网字体栈；线上 3 阶段产品、2× 高清 Canvas 决策海报（深炭锚点刘看山寄语 + `#d6c7b0` 暖橡木心路中线）与 `1920×1080` 6 页离线 `docs/pitch-deck.html` 共享同一套 Token 体系。
- **精细化交互与微动效工艺（Wave 17–18）**：全面替换零散字符图标为 `lucide-react` 统一线框体系；引入 `sonner` 轻提示系统并支持本地归档删除 **一键 Undo 撤销**；Stage 2 新增 **`+ 自定义变数`** What-If 现实压力沙盘，评委或用户可在 3 张动态黑天鹅卡之外现场输入任意极端变数测试 4 席原帖抗压边界。
- **更严密的防洗白与无条件安全护栏（Wave 18）**：`citation.ts` 升级**跨单位中文薪资/数值等价归一化**（`20k` ↔ `2万` ↔ `20000元`、`w`/`千`/`百万`/`千万`/`块` 无损换算），既消除原帖写 `20k` 而席位说 `2万` 的误杀，又死守编造数字红线；`/api/roundtable/analyze` 升级为**无条件后置安全复检**（无论是否粘贴知乎 URL，所有 LLM 拆解输出均经 `checkDilemmaSafetyFields()` 拦截高风险内容）并透传 `request.signal`。
- **高可用与确定性前端状态机**：前端纯函数显式 FSM Reducer（`roundtable-reducer.ts`）+ `sessionStorage` 4 小时防丢续聊；知乎客户端内置 `singleflight` 并发去重 + 650ms 有界节流 + 混合 TTL LRU 缓存 + WAF 安全解析；LLM 客户端支持 `LLM_FALLBACK_*` 双端点自动容灾；`/api/health?quota=1` 实时观测缓存命中与知乎额度余量。

---

## 快速开始

### 1. 安装依赖与配置环境变量

```bash
pnpm install
cp .env.example .env.local
```

在 `.env.local` 中按 `.env.example` 填写：
- `ZHIHU_ACCESS_SECRET`：[知乎开放平台个人中心](https://developer.zhihu.com/profile) 申请
- `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL_MAIN` / `LLM_MODEL_FAST`：任意 OpenAI 兼容服务端推理接口（已实测 `Deepseek-v4-flash`）；可选配置 `LLM_FALLBACK_*` 启用双端点自动容灾
- `ZHIHU_OAUTH_APP_ID` / `ZHIHU_OAUTH_APP_KEY` / `ZHIHU_OAUTH_REDIRECT_URI`：填入知乎黑客松 OAuth 凭证即可启用知乎账号登录（线上生产环境已正式启用）

### 2. 常用研发与验收命令

```bash
pnpm dev                # 启动本地开发服务器 (http://localhost:3000)
pnpm test               # 运行全部 27 测试集 / 231 项 Vitest 单元测试
pnpm typecheck          # Next.js 路由类型生成 + TypeScript 严格检查
pnpm lint               # ESLint 零警告检查
pnpm build              # 国内离线零外网字体生产构建
pnpm smoke:e2e          # 9/9 全链路零知乎额度生产冒烟验证（支持 -- --base-url=）
pnpm check:submit       # 提交前合规、DESIGN/Pitch 资产与全仓库静态密钥零泄漏门禁
pnpm probe:zhihu        # 10 题知乎数据质量与实时额度探测
pnpm build:presets      # 重新用真实知乎原帖 + LLM 生成 8 份高频预置包
pnpm eval:roundtable    # 20 题端到端双指标自动化评测（支持 --limit=6，含独立裁判忠实度）
```

---

## 部署指引

- **线上部署与推荐拓扑**：当前公网演示部署于 **Cloudflare Workers**（[https://jiujie-roundtable.yexiangongfang.workers.dev](https://jiujie-roundtable.yexiangongfang.workers.dev)，启用无状态 HMAC Cookie / 席位签名兜底、`cf-ray` 自动识别 `cf-connecting-ip` 限流与 `/api/hot-dilemmas` `s-maxage=3600` 边缘缓存）；自托管场景推荐部署为**单常驻 Node 实例（`replicas=1`）**以最大化进程内 650ms 节流与 30–60 分钟 LRU 命中率。
- **容器构建**：根目录提供多阶段非 root `Dockerfile`（启用 `output: "standalone"` 与动态 `PORT` `HEALTHCHECK`），配置 `.env.example` 中的环境变量即可一键运行。

---

## 相关文档

- 设计系统规范（离线中文编辑排版 & 暖橡木 Token）：[DESIGN.md](./DESIGN.md)
- 工程师交接与 4 条架构不变量手册：[ARCHITECTURE.md](./ARCHITECTURE.md)
- 提交版产品说明计划书：[docs/plan.md](./docs/plan.md)
- 全周期项目规划与 Wave 1–20 演进总览：[docs/roadmap.md](./docs/roadmap.md)
- 3 分钟演示视频脚本 & 5 分钟决赛路演手册：[docs/demo-and-pitch.md](./docs/demo-and-pitch.md)
- 12 月 5 日 10:00 上线发布、社区人气冲刺与决赛演示作战手册：[docs/launch-day-kit.md](./docs/launch-day-kit.md)
- 12 月 19 日决赛 6 页离线可放映路演幻灯片（`1920×1080`）：[docs/pitch-deck.html](./docs/pitch-deck.html)
- 原创研发日志：[devlog/](./devlog/)

## 合规声明

- `public/assets/kanshan/` 中的 5 套刘看山官方形象动态素材（`wave.gif`、`laptop.gif`、`idle.gif`、`sway.gif`、`dribble.gif`）版权归知乎所有，仅限本届黑客松期间非商业使用，详见 [public/assets/kanshan/NOTICE.md](./public/assets/kanshan/NOTICE.md)。
- 已于 `2026-12-05 10:00 CST` 作品提交窗口开放后正式公开代码仓库并上线公网体验链接。
