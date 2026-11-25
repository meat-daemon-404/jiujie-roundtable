# 纠结圆桌（Jiujie Roundtable）

> 2026 知乎黑客松第三期（S3 · 湾区共创季）参赛项目 · 赛道：**AI × 陪伴与交互**
>
> 说出你的纠结，刘看山把知乎上真正走过每条路的“过来人”请到一张圆桌前，听他们基于真实经历各抒己见，最后生成一张可溯源的决策卡。

## 核心特点

- **基于真实经历，拒绝空洞鸡汤**：所有席位发言严格约束在知乎开放能力检索到的真实回答与摘要内，每条关键论断带原文出处与校验。
- **刘看山圆桌主持**：按“选择 × 结局”聚类成 4 个立场席位，刘看山负责聚焦分歧、陪伴梳理并引导追问。
- **可分享决策卡**：提炼关键因素、各路径适合人群、常见避坑点，并附回流知乎原帖的链接。
- **单人 + 多 Agent 并行研发**：完整方案与排期见 [docs/plan.md](./docs/plan.md)。

## 目录结构

```text
jiujie-roundtable/
├── .agents/skills/zhihu/    # 知乎黑客松官方 zhihu-cli Skill（v0.7.5）
├── data/
│   ├── eval/                # 10 个基准纠结用例（数据质量验证 & Prompt 评测）
│   └── presets/             # 热门话题预置数据包（限流/离线兜底）
├── devlog/                  # 开发日志与原创过程留存
├── docs/
│   ├── plan.md              # 产品说明计划书 + 单人作战手册
│   └── official/            # 官网规则实时快照
├── public/assets/kanshan/   # 知乎官方刘看山 IP 素材（仅限赛期非商用）
├── scripts/
│   └── probe-zhihu.mjs      # 10 题知乎数据质量一键验证脚本
└── src/
    ├── app/                 # Next.js App Router 页面与 API Route Handlers
    └── lib/
        ├── cache/           # 进程内 TTL + LRU 缓存
        ├── roundtable/      # 领域类型、引用强制校验、编排逻辑
        └── zhihu/           # 知乎开放平台 HTTP 客户端（严格服务端）
```

## 快速开始

### 1. 配置环境变量

```bash
cp .env.example .env.local
```

在 `.env.local` 中填入：
- `ZHIHU_ACCESS_SECRET`：在 [知乎开放平台个人中心](https://developer.zhihu.com/profile) 申请。
- `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL_MAIN` / `LLM_MODEL_FAST`：服务端大模型调用凭证。
- `ZHIHU_OAUTH_APP_ID` / `ZHIHU_OAUTH_APP_KEY` / `ZHIHU_OAUTH_REDIRECT_URI`：12 月 5 日创建黑客松项目后在赛事页领取并配置。

### 2. 验证知乎数据质量（推荐第一步）

```bash
pnpm probe:zhihu
```

脚本会检查开放平台剩余额度，并用 `data/eval/dilemmas-10.json` 批量验证检索命中率与亲历回答比例。

### 3. 启动开发与测试

```bash
pnpm dev        # 启动本地开发服务器
pnpm test       # 运行单元测试（Vitest）
pnpm typecheck  # TypeScript 类型检查
pnpm lint       # ESLint 检查
pnpm build      # 生产构建校验
```

## 赛事合规提醒

- **12 月 5 日 10:00 前请勿公开仓库或公网 Demo**，满足“未公开发表”的参赛要求。
- 所有密钥（`ZHIHU_ACCESS_SECRET`、`ZHIHU_OAUTH_APP_KEY`、`LLM_API_KEY`）严禁进入前端代码、日志、截图或演示视频。
- `public/assets/kanshan/` 中的刘看山形象素材版权归知乎所有，仅限本届黑客松期间使用，赛后禁止商用。
