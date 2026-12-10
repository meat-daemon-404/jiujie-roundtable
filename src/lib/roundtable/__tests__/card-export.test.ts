import { describe, expect, it } from "vitest";
import { buildMinutesMarkdown, stackPosterBlocks, wrapCanvasText } from "../card-export";
import {
  computeSafePosterScale,
  isInlinePosterPreviewPreferred,
  MAX_POSTER_CANVAS_AREA,
  MAX_POSTER_CANVAS_DIM,
  POSTER_THEME,
} from "../card-poster";
import type { DecisionCard, RoundtableTurn } from "../types";

const SAMPLE_CARD: DecisionCard = {
  dilemmaTitle: "互联网大厂高薪 vs 国企稳定岗",
  topFactors: ["起薪与现金流", "职业续航", "作息健康"],
  consensusPoints: ["无论怎么选都要先留足 6 个月备用金"],
  coreDivergence: "客观薪资与加班强度可查，真正分歧在于对不确定性的容忍度。",
  optionFits: [
    { option: "去大厂", bestFor: "抗压强、想快速积累启动资金的人" },
    { option: "去国企", bestFor: "重视下班时间与长期稳定预期的人" },
  ],
  commonPitfalls: ["只看总包忽略隐性工时", "没设好 2 年观察止损线"],
  unverifiedGaps: ["目标团队当前的真实加班强度需自行脉脉/学长打听"],
  nextStepActions: ["列出未来 2 年刚性支出表", "联系两位在职学长深聊 15 分钟"],
  leaningShiftSummary: "开桌 45% → 散会 62%",
  leaning: {
    leftOption: "去大厂",
    rightOption: "去国企",
    initialValue: 45,
    currentValue: 62,
    history: [
      { label: "开桌前", value: 45 },
      { label: "第1轮", value: 62 },
      { label: "回访复盘", value: 70 },
    ],
  },
  resonatedPoints: [
    {
      turnId: "t1",
      speakerName: "国企求稳派",
      excerpt: "低薪稳岗省下的时间要拿来经营自己的护城河。",
    },
  ],
  hostNote: "把选择权握在自己手里。",
  sources: [
    {
      sourceId: "zh_1",
      title: "大厂跳槽到国企真实体验",
      url: "https://www.zhihu.com/question/12345/answer/67890",
      authorName: "知乎过来人",
      voteUpCount: 520,
      commentCount: 30,
      authorityLevel: "2",
      excerpt: "亲历分享……",
    },
  ],
  generatedAt: "2026-11-26T06:00:00.000Z",
};

const SAMPLE_TURNS: RoundtableTurn[] = [
  {
    turnId: "h1",
    speakerType: "host",
    speakerName: "刘看山（圆桌主持）",
    content: "欢迎入座纠结圆桌！",
    citedSourceIds: [],
  },
];

describe("buildMinutesMarkdown", () => {
  it("renders completed action checkboxes, leaning milestone chain, blind spots, and Zhihu provenance", () => {
    const md = buildMinutesMarkdown(SAMPLE_CARD, SAMPLE_TURNS, [0]);
    expect(md).toContain("# 纠结圆桌 · 个人决策纪要");
    expect(md).toContain("开桌前 45% → 第1轮 62% → 回访复盘 70%");
    expect(md).toContain("- [x] 列出未来 2 年刚性支出表");
    expect(md).toContain("- [ ] 联系两位在职学长深聊 15 分钟");
    expect(md).toContain("仍待你亲自核实的盲区（诚实边界）");
    expect(md).toContain("## 四席共识底线与核心分歧本质");
    expect(md).toContain("四席共识");
    expect(md).toContain("https://www.zhihu.com/question/12345/answer/67890");
    expect(md).toContain("刘看山（圆桌主持）");
  });

  it("uses honest partial-seat consensus heading when only 2 of 4 seats have spoken", () => {
    const partialCard: DecisionCard = {
      ...SAMPLE_CARD,
      participatingSeatCount: 2,
      totalSeatCount: 4,
    };
    const md = buildMinutesMarkdown(partialCard, SAMPLE_TURNS, []);
    expect(md).toContain("## 已发言 2 席共识与核心分歧本质");
    expect(md).toContain("- **已发言 2 席共识**：无论怎么选都要先留足 6 个月备用金");
    expect(md).not.toContain("四席共识");
  });

  it("exports futureLetters time capsule with verbatimQuote and sourceAuthor", () => {
    const capsuleCard: DecisionCard = {
      ...SAMPLE_CARD,
      futureLetters: [
        {
          option: "去大厂",
          title: "走过「去大厂」的人 3 年后的回望",
          verbatimQuote: "当年拿了双倍总包，第三年才明白健康和可迁移能力才是护城河。",
          sourceAuthor: "前大厂架构师",
          sourceVotes: 842,
          letter: "如果你选择高薪冲刺，请在前两年就给自己留好体检与技能沉淀的红线。",
          groundedSeatLabel: "大厂冲刺派",
          sourceIds: ["zh_1"],
        },
      ],
    };
    const md = buildMinutesMarkdown(capsuleCard, SAMPLE_TURNS, []);
    expect(md).toContain("## 过来人时间胶囊 · 回望提醒（基于本场知乎原帖实录）");
    expect(md).toContain("### 走过「去大厂」的人 3 年后的回望（依据：大厂冲刺派 · 前大厂架构师）");
    expect(md).toContain(
      "> 知乎原话摘录：“当年拿了双倍总包，第三年才明白健康和可迁移能力才是护城河。”"
    );
    expect(md).toContain("如果你选择高薪冲刺，请在前两年就给自己留好体检与技能沉淀的红线。");
  });

  it("adapts headings naturally for public_debate review cards without personal-choice leakage", () => {
    const debateCard: DecisionCard = {
      ...SAMPLE_CARD,
      dilemmaTitle: "如何评价谷歌 AI 逆袭？",
      topicKind: "public_debate",
      futureLetters: [
        {
          option: "看好谷歌反超",
          title: "「看好谷歌反超」一线答主 · 核心判断提醒",
          verbatimQuote: "TPU 成本与全栈分发渠道正在重新显现复利。",
          sourceAuthor: "AI 基础设施工程师",
          sourceVotes: 610,
          letter: "围绕这一派视角，真正值得跟踪的是生态落地与成本曲线。",
          groundedSeatLabel: "全栈算力乐观派",
          sourceIds: ["zh_1"],
        },
      ],
    };
    const md = buildMinutesMarkdown(debateCard, SAMPLE_TURNS, []);
    expect(md).toContain("# 纠结圆桌 · 多方观点复盘卡");
    expect(md).toContain("## 观点认同度演化轨迹");
    expect(md).toContain("## 三、讨论常见误区");
    expect(md).toContain("## 一线亲历者核心观点 · 原帖实录");
    expect(md).toContain("## 公开讨论尚待验证的盲区（诚实边界）");
    expect(md).toContain("## 一手信源核查与延伸观察");
    expect(md).not.toContain("个人决策纪要");
    expect(md).not.toContain("今晚 15 分钟最小验证行动");
    expect(md).not.toContain("过来人时间胶囊");
  });

  it("includes listeningMirror summary and renders 原问题回答 when voteUpCount is 0", () => {
    const mirrorAndZeroVoteCard: DecisionCard = {
      ...SAMPLE_CARD,
      listeningMirror: {
        spokenCount: 4,
        totalSeats: 4,
        resonatedCount: 2,
        balanced: true,
        sentimentBreakdown: {
          positive: 2,
          mixed: 1,
          regret: 1,
        },
        headline: "已均衡听取正反与折中三类过来人声音",
        note: "既听到了拿到结果的激励，也没跳过踩坑代价，视野较完整。",
      },
      sources: [
        ...SAMPLE_CARD.sources,
        {
          sourceId: "zh_2",
          title: "直接粘贴原问题下的最新真实回答",
          url: "https://www.zhihu.com/question/12345/answer/99999",
          authorName: "一线匿名答主",
          voteUpCount: 0,
          commentCount: 2,
          authorityLevel: "1",
          excerpt: "刚入职半年的真实感受……",
          origin: "direct_question",
        },
      ],
    };
    const md = buildMinutesMarkdown(mirrorAndZeroVoteCard, SAMPLE_TURNS, []);
    expect(md).toContain(
      "> 🪞 本场倾听镜像：已均衡听取正反与折中三类过来人声音（既听到了拿到结果的激励，也没跳过踩坑代价，视野较完整。）"
    );
    expect(md).toContain("《大厂跳槽到国企真实体验》](https://www.zhihu.com/question/12345/answer/67890) — 知乎过来人（520 赞）");
    expect(md).toContain(
      "《直接粘贴原问题下的最新真实回答》](https://www.zhihu.com/question/12345/answer/99999) — 一线匿名答主（原问题回答）"
    );
    expect(md).not.toContain("（0 赞）");

    const datedDirectCard: DecisionCard = {
      ...SAMPLE_CARD,
      sources: [
        {
          ...SAMPLE_CARD.sources[0],
          origin: "direct_question",
          mentionedYear: 2021,
        },
      ],
    };
    const datedMd = buildMinutesMarkdown(datedDirectCard, SAMPLE_TURNS, []);
    expect(datedMd).toContain("（原问题直连 · 520 赞 · 2021 年）");
  });

  it("exports testedShocks stress-test reactions cleanly in Markdown minutes", () => {
    const shockCard: DecisionCard = {
      ...SAMPLE_CARD,
      testedShocks: [
        {
          title: "入职半年遭遇业务裁撤",
          reactions: [
            { seatLabel: "大厂冲刺派", badge: "🛡️ 原帖有缓冲退路", tone: "shield" },
            { seatLabel: "踩坑复盘派", badge: "⚠️ 亲历硬伤预警", tone: "warn" },
          ],
        },
      ],
    };
    const md = buildMinutesMarkdown(shockCard, SAMPLE_TURNS, []);
    expect(md).toContain("## 💥 现实变数压力测试实录");
    expect(md).toContain("「入职半年遭遇业务裁撤」");
    expect(md).toContain("大厂冲刺派：🛡️ 原帖有缓冲退路");
  });

  it("resolves [来源:id] tags in Markdown turns, indents multiline turns, and does not mislabel 0-vote search_supplement sources", () => {
    const supplementCard: DecisionCard = {
      ...SAMPLE_CARD,
      sources: [
        ...SAMPLE_CARD.sources,
        {
          sourceId: "zh_sup_0",
          title: "站内检索补充的低赞经验贴",
          url: "https://www.zhihu.com/question/55555/answer/77777",
          authorName: "站内补充答主",
          voteUpCount: 0,
          commentCount: 0,
          authorityLevel: "1",
          excerpt: "补充参考经验……",
          origin: "search_supplement",
        },
      ],
    };
    const turnsWithCitations: RoundtableTurn[] = [
      {
        turnId: "s1",
        speakerType: "seat",
        seatId: "seat_1",
        speakerName: "大厂冲刺派",
        content: "第一段亲历[来源:zh_1]。\n第二段补充[来源:zh_missing]结束。",
        citedSourceIds: ["zh_1"],
      },
    ];

    const md = buildMinutesMarkdown(supplementCard, turnsWithCitations, []);
    expect(md).toContain(
      "- **大厂冲刺派**：第一段亲历[来源 · 知乎过来人](https://www.zhihu.com/question/12345/answer/67890)。\n  第二段补充结束。"
    );
    expect(md).not.toContain("[来源:zh_1]");
    expect(md).not.toContain("[来源:zh_missing]");
    expect(md).toContain(
      "《站内检索补充的低赞经验贴》](https://www.zhihu.com/question/55555/answer/77777) — 站内补充答主（知乎原帖）"
    );
    expect(md).not.toContain("站内补充答主（原问题");
  });
});

describe("stackPosterBlocks", () => {
  it("computes single-source vertical placement and skips zero-height blocks without drift", () => {
    const noop = () => {};
    const { placed, totalHeight } = stackPosterBlocks(
      [
        { id: "title", gapTop: 0, height: 44, draw: noop },
        { id: "empty", gapTop: 20, height: 0, draw: noop },
        { id: "shock", gapTop: 14, height: 120, draw: noop },
        { id: "footer", gapTop: 22, height: 80, draw: noop },
      ],
      124,
      52
    );
    expect(placed.map((p) => ({ id: p.block.id, topY: p.topY }))).toEqual([
      { id: "title", topY: 124 },
      { id: "shock", topY: 182 },
      { id: "footer", topY: 324 },
    ]);
    expect(totalHeight).toBe(456);
  });

  it("prevents orphan closing punctuation at line starts (CJK kinsoku)", () => {
    // 10px per char -> maxWidth 50 allows 5 chars; 6th char '。' must pull the 5th char with it
    const fakeCtx = {
      measureText: (s: string) => ({ width: Array.from(s).length * 10 }) as TextMetrics,
    };
    const lines = wrapCanvasText(fakeCtx, "一二三四五。", 50);
    expect(lines).toEqual(["一二三四", "五。"]);
    expect(lines.every((l) => !l.startsWith("。"))).toBe(true);
  });

  it("carries consecutive closing punctuation runs (。” / ）。 / ……) with an anchor character", () => {
    const fakeCtx = {
      measureText: (s: string) => ({ width: Array.from(s).length * 10 }) as TextMetrics,
    };

    const quoteLines = wrapCanvasText(fakeCtx, "一二三四。”", 50);
    expect(quoteLines).toEqual(["一二三", "四。”"]);
    expect(quoteLines.every((l) => !/^[。”]/.test(l))).toBe(true);

    const parenLines = wrapCanvasText(fakeCtx, "一二三（好）。", 60);
    expect(parenLines).toEqual(["一二三（", "好）。"]);
    expect(parenLines.every((l) => !/^[）。]/.test(l))).toBe(true);

    const ellipsisLines = wrapCanvasText(fakeCtx, "一二三四……", 50);
    expect(ellipsisLines).toEqual(["一二三", "四……"]);
    expect(ellipsisLines.every((l) => !l.startsWith("…"))).toBe(true);
  });

  it("aligns POSTER_THEME tokens with DESIGN.md warm parchment/oak/dark-anchor palette and local offline fonts", () => {
    expect(POSTER_THEME.canvas).toBe("#f6f2ea");
    expect(POSTER_THEME.card).toBe("#fffdf9");
    expect(POSTER_THEME.inset).toBe("#faf7f2");
    expect(POSTER_THEME.hairlineStrong).toBe("#d4b88f");
    expect(POSTER_THEME.hairline).toBe("#dfd2be");
    expect(POSTER_THEME.hairlineSoft).toBe("#ebe1d0");
    expect(POSTER_THEME.ink).toBe("#1c1917");
    expect(POSTER_THEME.inkBody).toBe("#3d3833");
    expect(POSTER_THEME.inkMuted).toBe("#575049");
    expect(POSTER_THEME.inkFaint).toBe("#6f6860");
    expect(POSTER_THEME.trajectoryMidline).toBe("#d6c7b0");
    expect(POSTER_THEME.darkAnchor).toBe("#1c1917");
    expect(POSTER_THEME.brass).toBe("#c89d66");

    const allThemeValues = Object.values(POSTER_THEME).join(" ").toLowerCase();
    expect(allThemeValues).not.toContain("#cbd5e1");
    expect(allThemeValues).not.toContain("#64748b");
    expect(allThemeValues).not.toContain("simsun");
    expect(allThemeValues).not.toContain("http://");
    expect(allThemeValues).not.toContain("https://");
  });

  it("preserves 2x retina scale for normal posters and enforces the iOS 16M-pixel / 16384px cap on tall posters", () => {
    expect(computeSafePosterScale(900, 2200, 2)).toBe(2);

    const tallHeight = 9000;
    const cappedScale = computeSafePosterScale(900, tallHeight, 2);
    expect(cappedScale).toBeLessThan(2);
    expect(Math.ceil(900 * cappedScale) * Math.ceil(tallHeight * cappedScale)).toBeLessThanOrEqual(
      MAX_POSTER_CANVAS_AREA + 10_000
    );

    const extremeHeight = 20_000;
    const dimCappedScale = computeSafePosterScale(900, extremeHeight, 2);
    expect(extremeHeight * dimCappedScale).toBeLessThanOrEqual(MAX_POSTER_CANVAS_DIM);
  });

  it("detects Zhihu Android WebView, WeChat, Lark, Xiaohongshu, and iOS browsers for inline long-press poster modal", () => {
    expect(
      isInlinePosterPreviewPreferred("Mozilla/5.0 (Linux; Android 14) ZhihuHybrid osee2unifiedRelease/10.5")
    ).toBe(true);
    expect(
      isInlinePosterPreviewPreferred("Mozilla/5.0 (Linux; Android 14) MicroMessenger/8.0.48")
    ).toBe(true);
    expect(
      isInlinePosterPreviewPreferred("Mozilla/5.0 (Linux; Android 14) Lark/7.12 BytedanceWebview")
    ).toBe(true);
    expect(
      isInlinePosterPreviewPreferred("Mozilla/5.0 (Linux; Android 14) xhs/8.40")
    ).toBe(true);
    expect(
      isInlinePosterPreviewPreferred(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) CriOS/124.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe(true);
    expect(
      isInlinePosterPreviewPreferred(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
      )
    ).toBe(true);
    expect(
      isInlinePosterPreviewPreferred(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
      )
    ).toBe(false);
  });
});
