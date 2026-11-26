# 纠结圆桌（Jiujie Roundtable）

> **2026 知乎黑客松第三期（S3 · 湾区共创季）参赛作品** · 赛道：**AI × 陪伴与交互**
>
> 说出你的纠结，**刘看山**把知乎上真正走过每条路的“过来人”请到一张圆形实木桌前，围坐交锋、每句可溯源原帖，最后生成一张可保存的个人决策卡。

## 核心亮点

- **3 步直达空间圆桌（围坐圆桌 ⇄ 理性对照）与 2 席闪击接力**：砍掉强制「议程确认」收费站，升级为 **「抛出纠结 → 圆桌交锋 → 个人决策卡」极简 3 步直达**——用户输入或粘贴知乎链接后直接进入圆桌舞台，在 4–5 秒召集入座间隙提供非阻塞轻量热身条（贴题无截断多选短标签 + 3 选项中点锚定光谱），入座后随时在圆桌顶部 **0ms 本地实时重算「🎯 处境高度相似」**且不破坏 `seatSignature`；左圆桌 + 右实录并排布局（375px 手机端零溢出），搭配 **3D 橡木年轮与黄铜刻度圆桌（`TabletopArt`）**、**分层插画人物肖像（`SeatAvatar`）**与首页 **4 卡暖木沙龙能力陈列（`SalonAmbientHero`）**，支持 `?demo=1` 投屏演示模式；开桌首轮由立场最对立的 2 位过来人 **~4 秒内闪击交锋**，另 2 席亮「待命」一键接力；顶栏一键切至 **📊 理性对照**（拒绝伪精确打分指针，以 1–5 维度权重实时重排四席对照卡，并在高权重维度仅 0–1 席覆盖时主动触发 **⚠️ 维度盲区提醒**）。
- **防引用洗白五层防线与全链路安全护栏**：每个席位上下文物理隔离 + `/turn` & `/card` 强制必验**全量内容 SHA-256 席位 HMAC 签名**（篡改原话 `quote`、赞同数或缺失签名即 `403`）+ 后端 `enforceTurnGrounding()` + **中/阿数字全覆盖的确定性防洗白守门员**（定向自修复亮「✓ 已按原帖核校」，修复失败直接硬降级绝不挂绿标）+ **全链路危机安全熔断**（拆解入口、`/convene` 入口与圆桌中途插话实时拦截）；10 题双指标实测 4 席覆盖 **100%**、入座 **P50 = 5.0–5.2s / P90 = 5.65s**、首轮 2 席闪击 **~4.0s**。
- **深度互动剧场、刷新续聊、过来人时间胶囊与回访陪伴闭环**：**8 场**高频人生纠结支持 **⚡ 秒入圆桌**，并支持**粘贴任意知乎问题 URL 或热榜直连**；内置 `sessionStorage` **刷新防丢自动暂存（4 小时 TTL）**，页面意外刷新后一键恢复未散场的圆桌；每条发言支持 **⚡ 一键找人反驳**，顶部支持 **▶ 连播本场有声播客控制条**（`1×/1.25×/1.5×` 变速）；决策卡动态对齐实际发言席位数（2 席未发全时诚实标注「已发言 2 席共识」），内置自然断句真实原话的 **🕰️ 过来人时间胶囊 · 回望提醒**，历史档案卡片支持 **🔄 以此议题新开一桌**，首页与决策卡页均支持 **🐾 回访打卡** 实时刷新 SVG 心路折线图。
- **完整交付物与生产级容器/高可用部署**：决策卡配**杂志风黄铜徽章抬头**、跨刷新持久化的 **✅ 今晚 15 分钟最小验证行动**、**❓ 诚实盲区边界**，支持 **2× 杂志风高清 PNG（含斜盖印章、四角书页纹饰、心路折线图、勾选状态与时间胶囊原话）**、Markdown 纪要、**🖨️ 干净 A4 打印/PDF**、**📅 7 日复盘日历（`.ics`）**、知乎想法直达反哺；OAuth 采用**无状态 HMAC 签名 HttpOnly Cookie + 反代公网域名安全解析（防 `0.0.0.0:3000` 回调与 Host 注入）**，知乎客户端内置 **singleflight 并发去重 + 有界节流 + WAF HTML 安全解析**，限流器内置**可信反代 IP 提取 + 全局总闸熔断**，Docker 启用 **`output: "standalone"` + 非 root 用户 + `.dockerignore`**，LLM 客户端内置**双端点自动容灾 + 瞬态重试 + 主持/席位独立兜底**，`/api/health?quota=1` 支持缓存与实时额度观测。
- **深度接入知乎开放生态**：整合 `zhihu_search`、`question_answers`（原问题直连）、`hot_list`、`question_recommendations`、`zhida-fast-1p5`、知乎黑客松 `OAuth`（64 位 `uid` 无损解析）与刘看山官方动态 IP 素材。

## 快速开始

### 1. 安装依赖与配置环境变量

```bash
pnpm install
cp .env.example .env.local
```

在 `.env.local` 中配置：
- `ZHIHU_ACCESS_SECRET`：[知乎开放平台个人中心](https://developer.zhihu.com/profile) 申请
- `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL_MAIN` / `LLM_MODEL_FAST`：任意 OpenAI 兼容服务端推理接口（已实测 `Deepseek-v4-flash`）；可选配置 `LLM_FALLBACK_*` 启用双端点自动容灾
- `ZHIHU_OAUTH_APP_ID` / `ZHIHU_OAUTH_APP_KEY` / `ZHIHU_OAUTH_REDIRECT_URI`：12 月 5 日创建黑客松项目后配置即可启用知乎账号登录

### 2. 常用命令

```bash
pnpm dev                # 启动本地开发服务器 (http://localhost:3000)
pnpm test               # 运行全部 Vitest 单元测试
pnpm typecheck          # Next.js 路由类型生成 + TypeScript 严格检查
pnpm lint               # ESLint 检查
pnpm build              # 生产构建
pnpm probe:zhihu        # 10 题知乎数据质量与实时额度探测
pnpm build:presets      # 重新用真实知乎原帖 + LLM 生成 8 份高频预置包
pnpm eval:roundtable    # 20 题端到端自动化评测（支持 --limit=6，含独立裁判事实忠实度）
pnpm smoke:e2e          # 全链路零知乎额度消耗的生产冒烟验证（支持 --base-url=）
pnpm check:submit       # 提交前合规与静态密钥零泄漏门禁检查
```

## 部署指引

- **推荐拓扑（单常驻 Node 实例 `replicas=1`）**：本项目内置进程内 650ms 知乎节流器与 30–60 分钟 LRU 缓存，部署为**单常驻 Node 实例**（知乎 AiWorks / CloudBase 单实例托管或云主机容器）即可最大化命中缓存、避免多实例并发触发知乎 `30001`；OAuth 采用无状态 HMAC Cookie，`/api/health?quota=1` 可观测缓存、运行时长与实时额度。
- **容器备选**：根目录提供多阶段 `Dockerfile`，配置 `.env.example` 中的环境变量即可一键构建运行。

## 相关文档

- 工程师交接与架构不变量手册：[ARCHITECTURE.md](./ARCHITECTURE.md)
- 提交版产品说明计划书：[docs/plan.md](./docs/plan.md)
- 全周期项目规划与排期：[docs/roadmap.md](./docs/roadmap.md)
- 3 分钟演示视频脚本 & 5 分钟决赛路演手册：[docs/demo-and-pitch.md](./docs/demo-and-pitch.md)
- 原创研发日志：[devlog/](./devlog/)

## 合规声明

- `public/assets/kanshan/` 中的刘看山官方形象素材版权归知乎所有，仅限本届黑客松期间非商业使用。
- 12 月 5 日 10:00 作品提交窗口开放前保持仓库私有与仅限内测访问。
