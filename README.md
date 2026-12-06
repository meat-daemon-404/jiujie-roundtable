# 纠结圆桌（Jiujie Roundtable）

遇到考研还是工作、留大厂还是进国企、留深圳还是回二线这类没有标准答案的选择时，去知乎翻上百条回答很容易越看越乱；直接问通用 AI，往往只会得到一套四平八稳、谁也不得罪的“一方面 / 另一方面”清单。

**纠结圆桌**想换一种陪伴方式：把知乎上走过不同路径、有过不同结局的 4 位真实答主请到同一张桌前，由刘看山主持一场可以随时插话、点名追问、往桌里丢现实变数做压力测试的讨论。每条发言都绑定真实的知乎原帖链接，聊完后收敛成一张能保存、能复盘的个人决策卡，把最终决定权交回给你自己。

> 2026 知乎黑客松第三期（湾区共创季 · AI × 陪伴与交互）参赛作品 · 队伍：纠结圆桌（Team ID `90301` · 队长：泽火革）

- **在线体验（国内直连）**：[https://jiujie.scholarmatrix.cc.cd](https://jiujie.scholarmatrix.cc.cd)
- **1080p 演示视频**：[https://jiujie.scholarmatrix.cc.cd/demo.html](https://jiujie.scholarmatrix.cc.cd/demo.html)
- **知乎 AI Works 作品页**：[https://www.zhihu.com/project/detail/60742](https://www.zhihu.com/project/detail/60742)

![纠结圆桌首页实拍](./docs/preview-home.png)

## 核心体验

1. **打开首页就能试听真实圆桌**
   首页直接呈现一场正在进行中的 4 席圆桌，点击任意席位都能先看该答主的知乎原帖观点与赞同数；入座前可以先选一下自己此刻更偏哪一边，再选择 0ms 直接入桌，或者直接带一个“黑天鹅”极端变数开局。当然，你也可以在顶部输入框写下自己的纠结、粘贴一条知乎问题链接，或从右侧知乎热榜里直接点题开桌。

2. **圆桌交锋与现实底线压测**
   入桌后可以在“围坐圆桌”和“多维度权重对照”之间切换，按自己最在意的因素重新排序席位、找出还没被聊透的盲区。讨论过程中随时可以打断插话、点名某一位席位追问、让意见相反的两位直接 1v1 交锋，或者用压力沙盘自定义极端假设（比如入职半年裁撤、二战落榜失去应届身份），看 4 位过来人原帖里的退路和硬伤。支持多声线有声听会模式。

3. **带走一张可溯源的个人决策卡**
   聊完之后生成个人决策卡，记录你从开桌前到散会时的倾向变化、最戳中你的过来人原话、常见避坑点，以及今晚 15 分钟就能开始验证的最小行动。卡片支持导出高清 PNG 海报、Markdown 纪要、7 日复盘 `.ics` 日历和知乎想法文案，并可在本地归档回看。

## 我们怎么尽量防止 AI 胡编

- **先核验再吐字**：席位发言走先校验再流式输出（Broadcast-Delay）流水线，严格核对 `[来源:ID]` 引用编号以及正文里的金额、年限和薪资单位换算（例如 `20k` 与 `2万` 等价对齐）；超出原帖范围的推测会明确标注边界，不伪装成答主亲历。
- **降噪与防伪**：召回阶段过滤低赞专栏水帖与培训班课程导流广告，并按真实赞同数限制权威标签；席位数据由服务端做 HMAC-SHA256 签名防篡改，在多实例（如 Cloudflare Workers）间无缝校验，跨站 POST 请求直接返回 `403`。
- **明确的安全边界**：面对心理危机、严肃医疗诊断、法律诉讼等不适合社区经验替人拿主意的高风险内容，4 个核心接口均做前后置拦截，直接给出专业求助指引。

## 技术栈与知乎能力

- **工程栈**：Next.js 16（App Router）、React 19、TypeScript、Tailwind CSS v4、Vitest（27 个测试集 / 237 项单元测试）。
- **接入的知乎能力**：知乎搜索、原题回答直连、知乎热榜、延伸问题推荐、知乎直答、知乎黑客松 OAuth 登录，以及刘看山官方动态素材。

## 本地运行

安装依赖并复制环境变量模板：

```bash
pnpm install
cp .env.example .env.local
```

在 `.env.local` 中填写必要配置：

- `ZHIHU_ACCESS_SECRET`：知乎开放平台接口密钥（在 [developer.zhihu.com/profile](https://developer.zhihu.com/profile) 获取）
- `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL_MAIN` / `LLM_MODEL_FAST`：OpenAI 兼容推理接口配置（可选填 `LLM_FALLBACK_*` 作为备用端点）
- `SESSION_SECRET`：会话与席位 HMAC 签名密钥（可用 `openssl rand -hex 32` 生成）
- `ZHIHU_OAUTH_APP_ID` / `ZHIHU_OAUTH_APP_KEY` / `ZHIHU_OAUTH_REDIRECT_URI`：可选，用于启用知乎账号登录

常用命令：

```bash
pnpm dev           # 启动本地开发服务（http://localhost:3000）
pnpm test          # 运行 237 项单元测试
pnpm typecheck     # 路由类型生成与 TypeScript 检查
pnpm lint          # ESLint 检查
pnpm build         # 生产构建
pnpm check:submit  # 提交前资产与静态密钥扫描检查
pnpm smoke:e2e     # 端到端冒烟验证（支持 -- --base-url=https://...）
```

## 部署与文档

- 线上站点通过 Cloudflare Workers + 自定义域名国内直连托管，根目录也提供了多阶段非 root `Dockerfile` 方便自托管。
- 项目文档：
  - [ARCHITECTURE.md](./ARCHITECTURE.md) — 系统架构与核心不变量
  - [DESIGN.md](./DESIGN.md) — 界面与排版规范
  - [docs/plan.md](./docs/plan.md) — 产品说明计划书
  - [docs/pitch-deck.html](./docs/pitch-deck.html) — 路演演示文稿（浏览器直接打开）
  - [devlog/](./devlog/) — 开发过程记录

## 素材与许可

- `public/assets/kanshan/` 中的刘看山官方形象动态素材版权归知乎所有，仅限本届黑客松期间非商业使用，详见 [public/assets/kanshan/NOTICE.md](./public/assets/kanshan/NOTICE.md)。
- 代码部分采用 [LICENSE](./LICENSE) 中的开源许可协议。
