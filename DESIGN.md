# 纠结圆桌（Jiujie Roundtable）· Design System (`DESIGN.md`)

> **Brand Identity**: Warm Salon Parchment & Oak × Zhihu Editorial Precision
> **Context**: 2026 知乎黑客松 S3 · AI × 陪伴与交互（Next.js 16 + React 19 + Tailwind CSS 4 + Lucide React + Sonner）
> **Build Mode**: 100% Mainland China Offline-Safe — **zero external font or CDN fetches**.

---

## 1. Visual Philosophy & Brand Synthesis

「纠结圆桌」不是冷冰冰的 SaaS 工具或泛滥的蓝灰 AI 聊天框，而是一间**温暖、有木质感、可溯源的知乎过来人圆桌沙龙**。本设计系统融合了 `awesome-design-md` 中四个高契合度品牌的工程化美学精髓，并完全本土化到中文编辑排版与暖橡木视觉基因：

| 借鉴品牌 | 吸收的核心设计原则 | 在「纠结圆桌」中的落地 |
|---|---|---|
| **Claude** (`design-md/claude`) | 暖羊皮纸画布、阶梯式暖纸表面、`#1c1917` 暖墨、低饱和发丝线（border-as-elevation）、宋体/衬线展示标题 + 人文无衬线正文、深暖炭锚点卡片 | 全局 `#f6f2ea → #faf7f2 → #fffdf9 → #ffffff` 四层暖纸层级；`font-editorial` 展示标题；Stage 3 深炭「刘看山寄语」卡片与 Pitch Deck 深色页 |
| **Notion** (`design-md/notion`) | 克制的暖中性文字阶梯（Ink → Body → Muted → Faint）、低饱和语义柔和色块、清晰的标签页/工作区导航秩序 | 4 阶暖灰文字对比度体系；4 席语义徽章与议题分类标签；清晰的分段控制器与筛选项 |
| **Stripe** (`design-md/stripe`) | 双层柔光接触阴影、高可读 `tabular-nums` 数据排版、高焦点主按钮层次与清晰的输入框聚焦光晕 | `.salon-desk-card` 升级双层暖棕投影；所有赞数/页码/进度/倾向量化值强制 `tabular-nums`；聚焦态清晰但不刺眼 |
| **Apple** (`design-md/apple`) | UI 边框与装饰退后、让核心交互主角（橡木圆桌与对话内容）占据第一视觉焦点；克制的单主交互色 | 首屏克制徽章噪声（Hero `h2` 上方严禁 kicker 胶囊）；无边框刘看山引言行、一体化写作画布与单行顶栏步骤条，让「主标题 → 输入书桌 → 交互圆桌」成为前 3 秒焦点 |
| **Oura** (`design-md/oura`) | 暖沙编辑纸面、去框去胶囊疲劳、以留白与发丝线替代层层嵌套卡片、单一决定性行动蓝 | 首屏四栏无框索引带、Stage 2 静默暖亚麻席位椅（仅发言/点名时亮起语义光环）、去框杂志式实录与可收藏决策卡独立顶栏 |

---

## 2. Color & Surface Token Architecture

### 2.1 CSS Custom Properties（`src/app/globals.css` `:root` 规范）

`@ui-salon` 应在 `src/app/globals.css` 的 `:root` 中补齐并保持以下 Token（保留既有变量名兼容现有组件与 Pitch Deck）：

```css
:root {
  /* === Core Surfaces (Claude 4-tier warm paper ladder) === */
  --background: #f6f2ea;          /* Level 0: Canvas — 暖沙羊皮纸底布 */
  --surface-oak-wash: #f4ead9;    /* Level 0.5: 橡木浅洗底（容器尾段/胶囊信封） */
  --surface-inset: #faf7f2;       /* Level 1: Inset — 输入框、次级内嵌区块、底栏 */
  --salon-paper: #fbf9f5;         /* Level 1.5: 柔和宣纸条带 */
  --surface-card: #fffdf9;        /* Level 2: Card — 标准主卡片表面 */
  --surface-elevated: #ffffff;    /* Level 3: Elevated — 激活态卡片、弹窗、聚焦输入 */
  --surface-dark: #1c1917;        /* Anchor Dark — 主导航激活态、用户发言气泡、刘看山寄语、Toast */
  --surface-dark-elevated: #26201a;

  /* === Warm Hairlines & Oak Accents (Zero cool slate/gray borders) === */
  --hairline-soft: #ebe1d0;       /* 卡片内部分割线 */
  --hairline: #dfd2be;            /* 标准卡片/控件 1px 暖边框 */
  --hairline-strong: #d4b88f;     /* 决策卡/圆桌外框强调边 */
  --salon-wood-1: #efe4d2;
  --salon-wood-2: #e2cfb3;
  --salon-brass: #c89d66;         /* 橡木黄铜高光与装饰线 */
  --salon-brass-deep: #8b5e2b;    /* 高对比度黄铜深文字（满足 WCAG AA） */

  /* === Warm Ink Hierarchy (projector-safe AA contrast on warm parchment) === */
  --foreground: #1c1917;          /* Ink — 标题与主内容 */
  --ink-body: #3d3833;            /* Body — 长对话与正文阅读 */
  --ink-muted: #575049;           /* Muted — 副标题、辅助说明 (~7.2:1 on canvas) */
  --ink-faint: #6f6860;           /* Faint — 计数、页脚、元信息 (~4.8:1+ on canvas) */

  /* === Brand & Interactive Primary === */
  --zhihu-blue: #1763e8;          /* Zhihu Cobalt — 唯一主行动色 */
  --zhihu-blue-hover: #1354c7;
  --zhihu-blue-soft: #eaf2ff;

  /* === Motion Curves (Emil Kowalski tactile physics) === */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);

  /* === Offline Local Editorial Font Stacks (zero Windows SimSun jagged fallback) === */
  --font-editorial: "Noto Serif SC", "Source Han Serif CN", "Songti SC", "STZhongsong", "STSong", "PingFang SC", "Microsoft YaHei", Georgia, serif;
  --font-geist-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --font-geist-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}
```

### 2.2 表面层级纪律（Surface Ladder）

1. **Canvas (`#f6f2ea`)** → 全局背景，保留克制的双径向暖光（左上浅知乎蓝 7% + 右下暖橡木 13%）。
2. **Card (`#fffdf9`)** → 一级内容容器（Hero 书桌、圆桌舞台、发言纪要、决策卡、归档区），统一配 `1px` 暖边框 `border-[#dfd2be]/90`（严禁用冷灰 `border-slate-*` 或泛滥的 `border-stone-200` 割裂纸感）。
3. **Inset (`#faf7f2` / `#f4ece0`)** → 卡片内部嵌套区（输入框默认态、分段控制器底槽、共识底线框、纪要底栏、原帖摘录框），配 `border-[#ebe1d0]`。
4. **Elevated (`#ffffff`)** → 激活/选中/聚焦状态（聚焦中的 textarea、当前选中的席位卡、激活的分段 tab、已拆封的时间胶囊、弹出式 `SourceDialog`）。
5. **Dark Anchor (`#1c1917`)** → 节制用于视觉定海神针：用户发言气泡、Stage 3「刘看山寄语」、主导航当前步骤胶囊、次级重按钮（如「一键入座」「保存高清海报」），配暖羊皮纸字色 `#fbf7ef` 与黄铜微边 `border-[#c89d66]/30`。

### 2.3 4 席语义色彩（严格锁定，不改 `src/lib/roundtable/constants.ts`）

| 席位索引 | 语义色 | 角色用途 | 规则 |
|---|---|---|---|
| Seat 0 (10点钟) | **Cobalt** (`blue-600` / `blue-50`) | 主路径 / 理性支持视角 | 保留 `SEAT_PALETTE[0]` |
| Seat 1 (2点钟) | **Amber** (`amber-600` / `amber-50`) | 警示 / 现实权衡视角 | 保留 `SEAT_PALETTE[1]` |
| Seat 2 (8点钟) | **Emerald** (`emerald-600` / `emerald-50`) | 正向 / 长期受益视角 | 保留 `SEAT_PALETTE[2]` |
| Seat 3 (4点钟) | **Violet** (`violet-600` / `violet-50`) | 替代路径 / 折中破局视角 | 保留 `SEAT_PALETTE[3]` |

**辅助语义**：正向共鸣/已核校用 `emerald-700`，跨席交锋/矛盾提示用 `rose-700`，压力沙盘/年代提醒用 `amber-800`，防偏听镜用 `indigo-700`。所有浅色徽章底色保持高文字对比度（`>= 4.5:1`）。

---

## 3. Typography & Reading Rhythm

完全依赖系统本地中英文编辑衬线与无衬线字栈，**禁止引入 `@font-face` 外链或 Google Fonts**。

| 角色 | 字体族 | 字号（Mobile → Desktop） | 字重 | 行高 | 字距 | 适用位置 |
|---|---|---|---|---|---|---|
| **Hero Display** | `.font-editorial` | `32px` → `42px` (`text-[32px] sm:text-[42px]`) | `700` | `1.16` | `-0.02em` | Stage 1 Hero 主标题（上方严禁放 kicker pill） |
| **Stage / Card Masthead** | `.font-editorial` | `20px` → `28px` (`text-xl sm:text-[28px]`) | `700` | `1.24` | `-0.015em` | Stage 3 决策卡标题、Agenda 议程标题、品牌 Logo 标题、404/Error 标题 |
| **Section Eyebrow** | `sans` | `11px`–`12px` | `600` | `1.3` | `+0.06em` | 板块标题（配 6px 黄铜或蓝圆点，避免大面积全大写噪声） |
| **Card Title** | `sans` | `14px`–`15px` | `700` | `1.38` | `-0.01em` | 预设议题卡标题、纪要面板标题、时间胶囊标题 |
| **Dialogue Body (核心阅读)** | `sans` | `14px` (`text-[14px]`) | `400` | `1.68` | `0` | Stage 2 `MinutesPanel` 发言正文、`TimeCapsuleSection` 正文、`SourceDialog` 原帖摘录 |
| **UI Body / Control** | `sans` | `12px`–`13px` | `400`/`500` | `1.5` | `0` | 席位简介、表单输入、按钮文字、提示条 |
| **Micro / Badge / Citation** | `sans` / `mono` | `11px` (硬下限，不得低于 `11px`) | `500`/`600` | `1.25` | `0` | `[来源 · 1280赞]`、序号 `01–04`、时间戳、计数 |

**排版铁律**：
- 所有数字指标（赞数、已发言 `2/4`、轮次、字数 `0/800`、倾向 `%`、评分权重 `35/25/25/8/7`）必须添加 `tabular-nums`。
- 中文长句（纪要正文、原帖摘录、寄语）行高不低于 `1.65`，正文色用 `#292524` / `#3d3833` 而非刺眼纯黑 `#000`。

---

## 4. Elevation, Hairlines & Specular Craft

借鉴 **Stripe** 的多层接触投影与 **Claude** 的“发丝边即层级”策略：

- **`.salon-desk-card`**（一级旗舰容器：Hero 输入书桌、预览舞台、圆桌舞台、纪要面板、决策卡）：
  ```css
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.85),
    0 1px 2px rgba(72, 46, 18, 0.06),
    0 16px 40px -24px rgba(84, 53, 21, 0.22);
  ```
- **`.salon-card-subtle`**（新增轻型工具类，用于二级子卡片：四重能力卡、预设议题卡、归档卡、共识/观点卡）：
  ```css
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.78),
    0 1px 2px rgba(72, 46, 18, 0.04),
    0 8px 22px -18px rgba(84, 53, 21, 0.18);
  ```
- **顶部黄铜细光线**：在一级旗舰容器顶部保留 `h-px inset-x-6 bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent` 作为精致沙龙工艺签章，不在二级小卡片上滥用。
- **严禁 1-sided 粗色条**：绝对禁止在圆角卡片上使用 `border-l-2` / `border-l-4` 等单侧色条装饰。

---

## 5. Button, Control & Motion Discipline

### 5.1 按钮 4 级层次（每个视野区域最多 1 个 Primary Cobalt CTA）

1. **Primary Action（唯一主推进）**：`bg-[#1763e8] hover:bg-[#1354c7] text-white`（带顶部微亮内高光 `shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_-8px_rgba(23,99,232,0.58)]`）— 仅用于「请过来人入座」「生成决策卡」「保存复盘」「重新加载圆桌」。
2. **Dark Editorial Anchor（高权重收口/直达）**：`bg-[#1c1917] text-[#fbf7ef] hover:bg-[#1763e8] hover:text-white` — 用于预设卡「秒开入座」、决策卡「保存高清海报」、纪要「插话发言」。
3. **Warm Secondary（暖纸次级）**：`border border-[#dfd2be] bg-[#fffdf9] text-[#292524] hover:border-[#c89d66] hover:bg-white` — 用于「随机秒开一桌」「修改议题」「导出选项」。
4. **Ghost / Quiet Inline（低调内联）**：`text-[#575049] hover:bg-[#f4ece0]/80 hover:text-[#1c1917]` — 用于「先看议程」「关闭」「清空」。

### 5.2 动效与交互硬红线（Emil Kowalski Craft Floor）

- **禁止 `transition-all` 与裸 `transition`**：全部使用 `.tactile-btn` 或显式属性过渡（`transition-colors`、`transition-opacity`、`transition-[border-color,background-color,box-shadow]`）。
- **细指针门控悬停抬升**：`.salon-hover-lift` 严格包裹在 `@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)` 中，移动端触摸不出现粘滞抬起。
- **触感按压**：`.tactile-btn:active:not(:disabled) { transform: scale(0.97); }`（`160ms var(--ease-out)`）。
- **无障碍焦点环**：全局 `:focus-visible` 保持 `2px solid var(--zhihu-blue); outline-offset: 2px;`，最小点击热区 `min-h-8`（主要按钮 `min-h-9` / `min-h-10`）。
- **零原始 Emoji 充当 UI 图标**：所有 UI 图标必须使用 `lucide-react`（统一 `strokeWidth={1.85–2}`）或自定义内联 SVG；动态字符串正则清洗必须带 `/u` 标志。

### 5.3 投影 / 1080p 演示模式缩放纪律（`?demo=1`）

- 根节点 `html.demo-mode { font-size: 18px; }` 全局放大 `+12.5%`，同时放宽 Stage 2 容器 `html.demo-mode .max-w-7xl { max-width: 1440px; }` 以确保 `MinutesPanel` 底栏 CTA 单行不折行。
- 全局 `.demo-mode [class*="text-[11px]"] { font-size: 13px; }` 必须排除固定尺寸的 `208×208` 橡木圆桌内部（`.demo-mode .salon-tabletop [class*="text-[11px]"] { font-size: 11px; }`），防止中央铭牌与摘要截断。
- 长文阅读区同步缩放：`.demo-mode .minutes-scroll p { font-size: 16px; line-height: 1.68; }` 与 `.demo-mode .decision-card-printable p, .demo-mode .decision-card-printable li { font-size: 15.5px; line-height: 1.66; }`。
- 输入框占位符统一不浅于 `#7a7269`，辅文不浅于 `#575049` / `#6f6860`，保证强光投影仪下后排清晰可读；Windows 端展示标题保持 `font-bold`（700）并禁用 `SimSun` 锯齿点阵回退。

---

## 6. Stage-by-Stage "First-3-Seconds Judge Wow" Blueprint

### Stage 1：暖橡木沙龙首页（`@ui-salon` 负责）
1. **顶部报头（`RoundtableWorkspace.tsx`）**：暖橡木底边 `border-[#dfd2be]/85`；将 `trackBadge` 调柔为暖纸蓝字微徽章，避免与下方主按钮抢眼；Stage 2/3 步骤条用暖纸底 + 深墨当前步 + `transition-colors`（清理裸 `transition`）。
2. **首屏 3 拍节奏（`LandingView.tsx` + `KanshanHost.tsx`）**：
   - **第 1 拍**：`font-editorial font-bold` 主标题（`32px → 42px`）+ 静谧的 3 项特性元信息（无上方 kicker 胶囊）。
   - **第 2 拍**：无框 `KanshanHost` 主持引言行 + **一体化旗舰输入书桌卡**（双层暖影、无框无缝 textarea、清晰的聚焦蓝环、单一逻辑入口的「试用真实知乎问题」「随机秒开一桌」与醒目 Cobalt 主按钮）。
   - **第 3 拍（`StagePreviewCard.tsx`）**：削减卡片内相互竞争的胶囊，保留克制的细字引导眉标，突出 4 张可悬停/点击的真实席位卡、中央发光橡木圆桌与底部带编辑引号的原帖发言摘录条。
3. **四重能力条（`SalonAmbientHero.tsx`）**：紧凑型无框 4 栏发丝分割带（`border-y border-[#dfd2be]/85 lg:divide-x`），`01–04` 编号采用 `font-mono tabular-nums text-[#8b5e2b]`，去重掉与上方输入书桌重复的快捷按钮，让首行 8 张预设议题卡在 `1440×900` 与 `1920×1080` 首屏即可露头。
4. **预设议题卡 & 今日知乎热榜（`LandingView.tsx`）**：热榜条目改用统一的 `#fffdf9` 暖纸卡 + 行首内联语义小标签 chip（保留现有 `观点圆桌/热门抉择` 圆角标签，**不是** `border-l-*` 单侧色条；取代发灰的 `bg-blue-50/40` / `bg-amber-50/50` 整块淡色铺底），大幅提升可读性与杂志感。
5. **归档区 & 议程预热（`ArchiveSection.tsx` + `AgendaWarmupPanel.tsx`）**：统一 `#dfd2be` / `#ebe1d0` 暖边界，`AgendaWarmupPanel` 标题改用 `font-editorial`，保证进入圆桌前的过渡连贯。

### Stage 2：空间圆桌现场 & 实时纪要（`@ui-stage` 负责）
1. **圆桌舞台壳体与视图切换（`RoundtableStage.tsx`）**：将顶部 `围坐圆桌 / 理性对照` tablist 升级为 Apple/Notion 风格暖木槽分段控件（`border-[#dfd2be] bg-[#f4ece0]/90` + 激活态高对比白/深墨胶囊）；替换白盒漏斗与压力沙盘中所有残留 `border-stone-200` 为暖边框 `border-[#dfd2be]` / `border-[#ebe1d0]`。
2. **席位椅卡与中心桌面（`SeatChairCard.tsx` + `TabletopArt.tsx`）**：席位卡底部分割线统一 `border-[#ebe1d0]`，赞数加 `tabular-nums`，静止态采用 `.salon-card-subtle`；`TabletopArt` 增强中央铭牌与议题摘要的字阶清晰度，保持 208×208 橡木工艺质感。
3. **实时会议纪要（`MinutesPanel.tsx`）**：
   - 将发言正文从 `13.5px leading-relaxed` 提升至 `text-[14px] leading-[1.68] text-[#292524]`，优化长对话阅读舒适度。
   - 清理内联 `[来源]` 芯片与底部勾选框上的裸 `transition`，改为 `transition-colors`，赞数与轮次统一 `tabular-nums`。
   - 发言卡片统一暖边框 `border-[#e4d6c0]`，底栏输入区使用 `bg-[#faf7f2] border-t border-[#ebe1d0]`，强化「生成决策卡」主 CTA 层次。
4. **聚焦透视 & 原帖溯源弹窗（`FocusLensPanel.tsx` + `SourceDialog.tsx`）**：卡片边框统一 `#dfd2be`；`SourceDialog` 增加暖纸顶栏分区感（`bg-[#faf7f2] border-b border-[#ebe1d0]`）与 `14px leading-[1.7]` 原帖阅读排版。

### Stage 3：杂志级个人决策卡（`@ui-stage` 负责）
1. **决策卡版面与层级（`DecisionCardView.tsx`）**：外框保留双边暖橡木 + 四角黄铜折角花饰，标题提升为 `font-editorial text-[22px] sm:text-[28px] leading-[1.24] tracking-[-0.015em]`；全卡所有 `border-stone-200` 统一替换为 `border-[#dfd2be]` / `border-[#ebe1d0]`。
2. **深炭锚点寄语**：将「刘看山寄语」升级为 Claude 风格深暖炭锚点卡（`bg-[#1c1917] border border-[#c89d66]/35 text-[#fbf7ef]` + 顶部微细黄铜线），形成整张决策卡的情感视觉落点。
3. **倾向演化折线图（`LeaningTrajectoryCard.tsx`）**：修正 SVG 中线冷灰 `stroke="#cbd5e1"` 为暖橡木色 `stroke="#d6c7b0"`，容器边与内底对齐暖纸体系。
4. **过来人时间胶囊（`TimeCapsuleSection.tsx`）**：未拆封信封使用暖沙纸底 `#faf4e8` + 蜡封红徽标；拆封后呈现纯净白纸信笺 + 暖纸原帖引文框 + `14px leading-[1.68]` 舒适正文。
5. **导出操作条（`DecisionExportBar.tsx`）**：保持清晰的「保存高清海报（Dark Anchor）→ 复制知乎想法（Cobalt/Warm）→ 更多导出下拉」三级阶梯。

### Pitch Deck：`docs/pitch-deck.html`（`@ui-stage` 负责）
- 保持 **1920×1080 固定舞台 6 页离线版式、官方评分权重（`35/25/25/8/7`）、5 张刘看山 GIF、`:focus-visible` 与 `Ctrl/Cmd/Alt` 快捷键拦截** 100% 不变。
- 将 `:root` 颜色变量与 `.card` 双层暖阴影、暖发丝边框、`.font-display` 负字距、所有数值 `font-variant-numeric: tabular-nums` 与本 `DESIGN.md` 完全对齐，使线上产品与决赛路演 PPT 呈现同一品牌出版物级别的视觉一致性。

---

## 7. Responsive & Verification Gate Checklist

- **375px Mobile & 1440px Desktop**：零横向滚动条（`scrollWidth <= clientWidth`），所有文字 `>= 11px`，触控热区 `>= 32px`（主行动按钮 `>= 36px`）。
- **Offline Purity**：零外部字体/CDN URL。
- **Craft Floor**：零 Hero `h2` 上方 kicker pill；零圆角卡单侧 `border-l-*`；零原始 Emoji UI 图标；零 `transition-all` 或裸 `transition`；零冷灰 slate 漂移。
- **Functional & A11y Invariants**：所有既有 props、ARIA 属性、键盘导航、Sonner Toast、Lucide 图标、`error.tsx` 的 `window.location.assign(window.location.origin)` 均完整保留。
