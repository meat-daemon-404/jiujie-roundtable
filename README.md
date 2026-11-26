# 纠结圆桌（Jiujie Roundtable）

> **2026 知乎黑客松第三期（S3 · 湾区共创季）参赛作品** · 赛道：**AI × 陪伴与交互**
>
> 说出你的纠结，**刘看山**把知乎上真正走过每条路的“过来人”请到一张圆形实木桌前，围坐交锋、每句可溯源原帖，最后生成一张可保存的个人决策卡。

## 核心亮点

- **空间圆桌会议室 ⇄ 四席全景对照表**：左圆桌 + 右实录并排布局（窄屏与 375px 手机端自适应），全站清零 `9–10px` 极小字号并支持 `?demo=1` 投屏演示模式；圆形实木桌面配动态聚光灯、活跃钴蓝视线连接线、声波动画、4 套定制人物头像，12 点位刘看山主持、6 点位当事者席位；支持顶栏一键切换 **📊 四席全景对照表**。
- **白盒证据漏斗与双指标事实忠实防线**：每个席位上下文物理隔离（服务端保留 800 字完整上下文，公开预置包摘录合规控制在 ≤120 字）+ 席位 HMAC 签名防伪造；后端 `enforceTurnGrounding()` 强制校验 `[来源:ID]` + 自修复重试，10 题 40 条发言双指标真机实测 **4 席覆盖率 100%、立场分化率 100%、出处标签合规率 100%（40/40）、独立裁判事实忠实率 92.5%（37/40）**；圆桌顶部如实展示三段白盒漏斗（实查帖数 → 去重/去噪与候选数 → 入座原帖与累计赞数），点击 `[来源]` 弹窗附带**非模型客观可数体检指标**。
- **深度互动交锋与回访陪伴闭环**：**8 场**高频人生纠结支持 **⚡ 秒入圆桌**，并支持**粘贴任意知乎问题 URL（`zhihu.com/question/...`）或热榜直连**；议程页内置 4 个一键「快捷填入背景」芯片，按背景以定性档位标注 **🎯 处境高度相似**（不展示虚假高精度百分比）；SSE 流式辩论配 3 步首次引导、收拢式「✨ 更多玩法」（**⚡ 1v1 交锋 / 🧪 边界防编造压力测试 / 附知乎直答**）及中文可用性自检的 **🔊 多声线听会模式**；首页档案与决策卡页均支持 **🐾 回访打卡**，实时追加心路折线图复盘节点。
- **完整交付物与单实例稳态部署**：决策卡内置跨刷新持久化的 **✅ 今晚 15 分钟最小验证行动**、**❓ 诚实盲区边界**，支持 **2× 高清 PNG（含心路折线图与勾选状态）**、Markdown 纪要、**🖨️ 干净 A4 打印/PDF**、**📅 7 日复盘日历（`.ics`）**、知乎想法直达反哺；OAuth 采用**无状态 HMAC 签名 HttpOnly Cookie**，LLM 客户端内置**双端点自动容灾 + 瞬态重试 + 主持/席位独立兜底**，`/api/health?quota=1` 支持缓存与实时额度观测。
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

- **首选（知乎 AiWorks / CloudBase）**：本项目为纯前端 + Next.js Node Route Handlers（无数据库写入），直接配置 `.env.example` 中的环境变量并执行 `pnpm build && pnpm start` 即可上线。
- **容器备选**：根目录提供多阶段 `Dockerfile`，可直接构建运行在任意云主机或容器平台。

## 相关文档

- 提交版产品说明计划书：[docs/plan.md](./docs/plan.md)
- 全周期项目规划与排期：[docs/roadmap.md](./docs/roadmap.md)
- 3 分钟演示视频脚本 & 5 分钟决赛路演手册：[docs/demo-and-pitch.md](./docs/demo-and-pitch.md)
- 原创研发日志：[devlog/](./devlog/)

## 合规声明

- `public/assets/kanshan/` 中的刘看山官方形象素材版权归知乎所有，仅限本届黑客松期间非商业使用。
- 12 月 5 日 10:00 作品提交窗口开放前保持仓库私有与仅限内测访问。
