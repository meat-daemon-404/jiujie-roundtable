# 纠结圆桌（Jiujie Roundtable）

> **2026 知乎黑客松第三期（S3 · 湾区共创季）参赛作品** · 赛道：**AI × 陪伴与交互**
>
> 说出你的纠结，**刘看山**把知乎上真正走过每条路的“过来人”请到一张圆形实木桌前，围坐交锋、每句可溯源原帖，最后生成一张可保存的个人决策卡。

## 核心亮点

- **空间圆桌会议室 ⇄ 四席全景对照表**：左圆桌 + 右实录并排布局（窄屏与 375px 手机端自适应），圆形实木桌面配动态聚光灯、活跃钴蓝视线连接线、声波动画、4 套定制人物头像，12 点位刘看山主持、6 点位当事者席位；支持顶栏一键切换 **📊 四席全景对照表**（横向对比立场、结局、相似度与客观体检判定）与 **中 / EN** 实时双语。
- **0% 编造与白盒证据体检**：每个席位上下文严格隔离至对应知乎原帖，后端 `enforceTurnGrounding()` 强制校验 `[来源:ID]` + 自修复重试（10 题真机实测 **100% 满席、100% 立场分化、0% 编造降级**）；圆桌顶部公开**白盒证据漏斗条**（实查帖数 → 过滤营销/水贴数 → 入座亲历原帖与累计赞数），实录显性区分「🎙️ 主持串场」与「📎 依据原帖」，点击任意 `[来源]` 弹窗附带**非模型客观可数体检指标**（第一人称、数据/时间线、留余地 vs 绝对化、语气冷静度）。
- **深度互动交锋体验**：**8 场**高频人生纠结（含「升学深造 / 求职职场 / 湾区与生活」分类筛选）支持 **⚡ 秒入圆桌**，并支持**直接粘贴任意知乎问题 URL（`zhihu.com/question/...`）或点击热榜直连拉取原问题答主入座**；圆桌席位自动标注 **🎯 最像你 XX%** 处境相似度与契合点；SSE 逐字流式辩论支持 **🔊 多声线听会播客模式（与圆桌聚光灯及声波实时联动）**、**🧪 极端假设压力测试**、**⚡ 挑起 1v1 交锋**、**✋ 随时打断插话**、**点名追问席位**、**👍 共鸣收藏记入决策卡** 与 **🧭 内心倾向指针**（贯穿讨论与决策卡轨迹）。
- **完整交付物闭环导出**：决策卡内置可勾选的 **✅ 今晚 15 分钟最小验证行动**，支持 **2× 高清决策卡 PNG 导出**、**完整圆桌纪要 Markdown 下载**、**📅 7 日后复盘日历（`.ics`）一键导出**、**一键复制知乎想法文案**、**本地圆桌档案**，以及知乎延伸问题回流社区。
- **深度接入知乎开放生态**：整合 `zhihu_search`、`question_answers`（原问题直连）、`hot_list`、`question_recommendations`、`zhida-fast-1p5`、知乎黑客松 `OAuth`（64 位 `uid` 无损解析）与刘看山官方动态 IP 素材。

## 快速开始

### 1. 安装依赖与配置环境变量

```bash
pnpm install
cp .env.example .env.local
```

在 `.env.local` 中配置：
- `ZHIHU_ACCESS_SECRET`：[知乎开放平台个人中心](https://developer.zhihu.com/profile) 申请
- `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL_MAIN` / `LLM_MODEL_FAST`：任意 OpenAI 兼容服务端推理接口（已实测 `Deepseek-v4-flash`）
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
pnpm eval:roundtable    # 20 题端到端自动化评测（支持 --limit=10）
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
