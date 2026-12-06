# 纠结圆桌（Jiujie Roundtable）· Design System (`DESIGN.md`)

> **Brand Identity**: Gallery Alabaster & Architectural Precision × Zhihu Editorial Clarity
> **Context**: 2026 知乎黑客松 S3 · AI × 陪伴与交互（Next.js 16 + React 19 + Tailwind CSS 4 + Lucide React + Sonner）
> **Build Mode**: 100% Mainland China Offline-Safe — **zero external font or CDN fetches**.

---

## 1. Visual Philosophy & Brand Synthesis

「纠结圆桌」摒弃泛滥的蓝紫渐变、霓虹光斑与堆满营销徽章的 AI 模板感，采用**极简画廊纸白（Gallery Alabaster）× 建筑感精密圆盘**的编辑出版美学——界面本身退后，让知乎过来人的真实经历、多方交锋与可溯源原帖成为唯一主角。

| 借鉴品牌 | 吸收的核心设计原则 | 在「纠结圆桌」中的落地 |
|---|---|---|
| **Apple** (`design-md/apple`) | 极度克制的界面边框与视觉噪声，单一决定性交互蓝，让核心交互主角占据第一视觉焦点 | 全局纯平 `#FAFAFA` 画廊底布（零径向光斑）；Stage 1 居中单栏输入框，全屏仅保留 1 个知乎蓝主行动按钮；Stage 2 中央极简建筑感同心圆盘 |
| **Claude** (`design-md/claude`) | 以大面积留白与色彩块层级取代重阴影，深炭色锚点收束情感落点 | 居中 `max-w-[740px]` 首屏节奏；Stage 3 深炭 `#111111`「刘看山对你说」锚点卡，取代五颜六色的粉彩卡片堆砌 |
| **Notion** (`design-md/notion`) | 无框平铺灰砖（soft tiles）、去胶囊化顶栏控件、清晰克制的 4 阶中性墨色阶梯 | 顶栏纯文字步骤条与无框 ghost 控件；首页 4 张无边框 `#F4F4F2` 悬停精选议题卡；发丝线分隔的极简知乎热榜列表 |
| **Linear / Stripe** (`design-md/stripe`) | 极轻接触投影、高可读 `tabular-nums` 指标排版、精密刻度与清晰的键盘聚焦态 | `.salon-desk-card` 极轻中性阴影；所有赞数、进度、倾向百分比强制 `tabular-nums`；`208×208` 极简同心圆盘刻度 |

---

## 2. Color & Surface Token Architecture

### 2.1 CSS Custom Properties（`src/app/globals.css` `:root`）

```css
:root {
  /* === Core Surfaces (Crisp Gallery Alabaster) === */
  --background: #fafafa;          /* Level 0: Canvas — 纯平画廊纸白底布 */
  --surface-inset: #f4f4f2;       /* Level 1: Inset / Soft Tile — 无框议题砖、内嵌控件底槽 */
  --salon-paper: #f7f7f5;         /* Level 1.5: 柔和条带底色 */
  --surface-card: #ffffff;        /* Level 2: Card — 纯白主卡片与弹窗表面 */
  --surface-elevated: #ffffff;    /* Level 3: Elevated — 聚焦输入框、悬浮弹窗 */
  --surface-dark: #111111;        /* Anchor Dark — 用户发言气泡、刘看山寄语、Toast */
  --surface-dark-elevated: #1f1f22;

  /* === Neutral Gallery Hairlines === */
  --hairline-soft: #efefec;       /* 卡片内部分割线、热榜列表行线 */
  --hairline: #e5e5e2;            /* 标准卡片/控件 1px 发丝边 */
  --hairline-strong: #d4d4cf;     /* 悬停强调边 */

  /* === Neutral Ink Hierarchy (WCAG AA+ on projector & mobile) === */
  --foreground: #111111;          /* Ink — 标题与主内容 */
  --ink-body: #27272a;            /* Body — 长对话与正文阅读 */
  --ink-muted: #52525b;           /* Muted — 副标题、辅助操作 (~7.5:1 on white) */
  --ink-faint: #71717a;           /* Faint — 计数、页脚、元信息 (~4.6:1+ on canvas/white) */

  /* === Brand & Interactive Primary === */
  --zhihu-blue: #1763e8;          /* Zhihu Cobalt — 唯一主行动色 */
  --zhihu-blue-hover: #1354c7;
  --zhihu-blue-soft: #eff6ff;

  /* === Motion Curves === */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);

  /* === Razor-Sharp Offline CJK Sans Stack (zero blurry Windows serif) === */
  --font-editorial: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif;
  --font-geist-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --font-geist-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}
```

### 2.2 表面与对比度纪律

1. **零渐变光斑与镀金装饰**：`body` 为纯平 `#FAFAFA`；严禁径向彩色背景光斑、严禁卡片顶部金色发光线、严禁 `rounded-[26px]`/`rounded-[28px]` 过度圆角与仿古折角花饰、严禁 `border-l-*` 单侧粗色条。
2. **严格 AA 对比度红线**：正文 `#111111`/`#27272A`，次要文字 `#52525B`，最浅元信息与占位符不浅于 `#71717A`（禁止任何低于 `4.5:1` 的浅灰）。
3. **4 席语义色彩锁定（`src/lib/roundtable/constants.ts`）**：`cobalt` / `amber` / `emerald` / `violet` 仅在席位静默圆点、发言激活环与筛选标识处克制出现；静止态卡片保持纯白 `#FFFFFF` + `1px` `#EAEAE6` 发丝边。

---

## 3. Typography & Reading Rhythm

完全依赖系统本地现代中英文无衬线字栈，**禁止外部字体/CDN 请求**，并彻底摒弃 Windows 端发虚的旧式宋体混排：

| 角色 | 字号（Mobile → Desktop） | 字重 | 行高 | 字距 | 适用位置 |
|---|---|---|---|---|---|
| **Hero Display** | `28px` → `36px` (`text-balance`) | `600` | `1.22` | `-0.03em` | Stage 1 居中主标题（纯 `#111111`，严禁半黑半蓝拼接） |
| **Stage / Card Masthead** | `20px` → `28px` | `600`/`700` | `1.24` | `-0.02em` | Stage 3 决策卡标题、议程标题、404/Error 标题 |
| **Card / Tile Title** | `13.5px`–`15px` | `600` | `1.38` | `-0.01em` | 精选议题砖、纪要面板标题、时间胶囊标题 |
| **Dialogue Body** | `14px` (`text-[14px]`) | `400` | `1.68` | `0` | Stage 2 发言正文、时间胶囊正文、原帖摘录 |
| **UI Body / Control** | `12px`–`13px` | `400`/`500` | `1.5` | `0` | 席位简介、表单输入、ghost 按钮、提示条 |
| **Micro / Citation** | `11px`（硬下限，不得低于 `11px`） | `500`/`600` | `1.25` | `0` | `[来源 · 1280赞]`、时间戳、计数（强制 `tabular-nums`） |

---

## 4. Button, Control & Motion Discipline

- **每屏最多 1 个 Primary Cobalt CTA（`#1763e8`）**：仅用于「请过来人入座」「生成决策卡」「保存复盘」「前往知乎阅读原帖」。
- **去胶囊化顶栏与辅助控件**：顶栏步骤条采用纯文字步进（`1 抛出纠结 / 2 圆桌交锋 / 3 决策卡`）；`知乎登录`、`分享本场`、`修改议题` 采用无边框 ghost 按钮（`hover:bg-[#F4F4F2] hover:text-[#111111]`），`ZhihuAuthBadge` 加载前保留固定尺寸占位杜绝 CLS。
- **动效纪律**：禁止 `transition-all` 与裸 `transition`；全部使用 `.tactile-btn`（`scale(0.97)`，160ms `var(--ease-out)`）或显式属性过渡；细指针悬停抬升门控在 `@media (hover: hover) and (pointer: fine)` 内；所有可交互按钮热区 `min-h-8`（主要行动 `min-h-9` / `min-h-10`）；全局保留 `2px solid #1763e8` `:focus-visible` 焦点环；零原始 Emoji 充当 UI 图标。
- **投屏演示模式（`?demo=1`）**：`html.demo-mode { font-size: 18px; }` 全局放大 `+12.5%`，Stage 2 放宽至 `1440px`，并屏蔽固定 `208×208` 中央圆盘内部 11px 字体避免截断。

---

## 5. Stage-by-Stage Layout Blueprint

1. **Stage 1（`LandingView.tsx`）**：
   - `max-w-[740px]` 居中极简首屏：纯墨单色 `text-balance` 主标题 + 1 行静谧副文 + 悬浮纯白 `rounded-2xl` 输入框（无内部硬分割线，左下低调示例链接 + 右下唯一 Cobalt 主按钮）。
   - 下方默认 4 张无边框 `#F4F4F2` 2×2 悬停议题砖（完整换行不截断，支持「展开更多 4 场议题」），紧接极简单色发丝线「今日知乎热榜」列表。彻底移除营销自夸条与重复假预览图。
2. **Stage 2（`RoundtableStage.tsx` + `TabletopArt.tsx` + `MinutesPanel.tsx`）**：
   - `min-[1140px]:grid-cols-12` 左右并排（确保 13" 笔记本不丢空间圆桌），375px 移动端将 4 席压缩为横向 `snap-x` 滑动条使对话在首屏可见。
   - 中央 `208×208` 极简纯白建筑感同心圆盘（`#FFFFFF` + `1px` `#E5E5E2` 同心环 + 极细刻度 + `#1763e8` 发言指示弧）；「补充处境」收入舞台顶栏抽屉，「压力沙盘」默认折叠为单行触发条，保证 `1440×900` 单屏完整容纳舞台与底部中性「此刻倾向」滑块。
   - 右侧实录去除每条发言重复头像（保留 8px 语义圆点）、降级提示改为克制页脚注（无黄色虚线告警盒）、快捷追问条带 `.no-scrollbar` 与右侧渐变淡出，底栏收拢为一体化输入框 + 单行工具条（右对齐唯一 Cobalt「生成决策卡 →」）。
3. **Stage 3（`DecisionCardView.tsx` + `DecisionExportBar.tsx` + `LeaningTrajectoryCard.tsx`）**：
   - 纯白 `rounded-2xl` 杂志卡片，用 `1px` `#EFEFEC` 发丝线分隔各模块（消灭多色粉彩盒堆砌），仅保留 **1 个 `#111111` 深炭锚点**（「刘看山对你说」）与 **1 个极淡 `#EFF6FF` 行动区**（「今晚 15 分钟最小验证行动」）。
   - 支持已登录知乎用户署名、2× 高清同源海报导出、Markdown / `.ics` 7 日复盘日历与 A4 打印自动全展开。
