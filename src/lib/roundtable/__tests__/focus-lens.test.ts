import { describe, expect, it } from "vitest";
import { evaluateFocusLens } from "../focus-lens";
import type { DilemmaBreakdown, RoundtableSeat } from "../types";

const SAMPLE_BREAKDOWN: DilemmaBreakdown = {
  rawInput: "应届拿到互联网大厂高薪加班 offer 和国企低薪稳定 offer，怎么选？",
  summary: "大厂高薪成长 vs 国企稳定生活之间的权衡",
  options: ["互联网大厂高薪", "国企低薪稳定"],
  keyFactors: [
    "薪资现金流",
    "稳定与风险",
    "职业成长上限",
    "生活作息与健康",
    "城市与家庭关系",
    "自主与热爱",
  ],
  userProfile: {
    stage: "应届毕业",
    background: "计算机硕士",
    constraints: ["有一定经济压力"],
  },
  searchQueries: ["大厂 vs 国企 后悔吗"],
  followUpQuestions: ["你能接受长期晚上九点下班吗？"],
};

const SAMPLE_SEATS: RoundtableSeat[] = [
  {
    seatId: "seat_bigtech_pos",
    label: "大厂高薪·攒钱提速",
    stanceTag: "选了互联网大厂高薪",
    outcomeTag: "觉得值得",
    personaSummary: "三年年薪翻倍，靠平台和高薪攒下第一桶金与跳槽履历",
    experiences: [
      {
        sourceId: "src_1",
        isFirstPerson: true,
        hasOutcome: true,
        chosenOption: "互联网大厂高薪",
        outcomeSentiment: "positive",
        backgroundTag: "应届进大厂",
        keyTakeaway: "薪资和成长上限明显更高",
        quote: "当年选了互联网大厂，三年涨薪到 45 万，存款和跳槽晋升空间都比同届强很多。",
        credibilityScore: 0.9,
        source: {
          sourceId: "src_1",
          title: "大厂三年真实体验",
          url: "https://www.zhihu.com/question/1",
          authorName: "过来人A",
          voteUpCount: 320,
          commentCount: 40,
          authorityLevel: "2",
          excerpt: "当年选了互联网大厂，三年涨薪到 45 万，存款和跳槽晋升空间都比同届强很多。",
        },
      },
    ],
  },
  {
    seatId: "seat_bigtech_regret",
    label: "大厂加班·内耗退场",
    stanceTag: "选了互联网大厂高薪",
    outcomeTag: "提醒止损",
    personaSummary: "长期高强度加班导致失眠体检亮红灯，后悔透支健康",
    experiences: [
      {
        sourceId: "src_2",
        isFirstPerson: true,
        hasOutcome: true,
        chosenOption: "互联网大厂高薪",
        outcomeSentiment: "regret",
        backgroundTag: "大厂加班离职",
        keyTakeaway: "健康和生活时间被严重压缩",
        quote: "在大厂天天加班到十一点，身体失眠严重完全没有生活时间，体检亮红灯。",
        credibilityScore: 0.88,
        source: {
          sourceId: "src_2",
          title: "大厂加班后悔记录",
          url: "https://www.zhihu.com/question/2",
          authorName: "过来人B",
          voteUpCount: 210,
          commentCount: 31,
          authorityLevel: "2",
          excerpt: "在大厂天天加班到十一点，身体失眠严重完全没有生活时间，体检亮红灯。",
        },
      },
    ],
  },
  {
    seatId: "seat_soe_pos",
    label: "国企稳健·准点下班",
    stanceTag: "选了国企低薪稳定",
    outcomeTag: "不后悔",
    personaSummary: "体制内稳定无裁员焦虑，准点下班兼顾健康与陪伴家人",
    experiences: [
      {
        sourceId: "src_3",
        isFirstPerson: true,
        hasOutcome: true,
        chosenOption: "国企低薪稳定",
        outcomeSentiment: "positive",
        backgroundTag: "应届进国企",
        keyTakeaway: "稳定抗风险且生活节奏舒服",
        quote: "进了国企体制内，虽然工资不高但极其稳定没有35岁裁员风险，每天准点下班在省会定居陪家人很踏实。",
        credibilityScore: 0.92,
        source: {
          sourceId: "src_3",
          title: "国企稳定工作五年感受",
          url: "https://www.zhihu.com/question/3",
          authorName: "过来人C",
          voteUpCount: 410,
          commentCount: 55,
          authorityLevel: "3",
          excerpt: "进了国企体制内，虽然工资不高但极其稳定没有35岁裁员风险，每天准点下班在省会定居陪家人很踏实。",
        },
      },
    ],
  },
  {
    seatId: "seat_soe_regret",
    label: "国企慢步·成长受限",
    stanceTag: "选了国企低薪稳定",
    outcomeTag: "提醒上限",
    personaSummary: "体制内温水煮青蛙，技术能力停滞跳槽困难",
    experiences: [
      {
        sourceId: "src_4",
        isFirstPerson: true,
        hasOutcome: true,
        chosenOption: "国企低薪稳定",
        outcomeSentiment: "regret",
        backgroundTag: "国企想跳槽",
        keyTakeaway: "晋升慢且核心技术成长慢",
        quote: "在国企待了三年想跳槽发现核心技术成长太慢，晋升上限低，简历很难通过面试。",
        credibilityScore: 0.85,
        source: {
          sourceId: "src_4",
          title: "国企待三年后想跳槽",
          url: "https://www.zhihu.com/question/4",
          authorName: "过来人D",
          voteUpCount: 180,
          commentCount: 28,
          authorityLevel: "2",
          excerpt: "在国企待了三年想跳槽发现核心技术成长太慢，晋升上限低，简历很难通过面试。",
        },
      },
    ],
  },
];

describe("evaluateFocusLens", () => {
  it("triggers blindSpotFactors and warning copy when a high-weight factor is covered by 0 or 1 seat", () => {
    // 0 seats cover "自主与热爱", only 1 seat ("seat_soe_pos") covers "城市与家庭关系"
    const res = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "自主与热爱", weight: 5 },
        { factor: "城市与家庭关系", weight: 4 },
        { factor: "薪资现金流", weight: 2 },
      ],
    });

    const passionCoverage = res.factorCoverages.find((fc) => fc.factor === "自主与热爱");
    const cityFamilyCoverage = res.factorCoverages.find((fc) => fc.factor === "城市与家庭关系");
    const salaryCoverage = res.factorCoverages.find((fc) => fc.factor === "薪资现金流");

    expect(passionCoverage).toBeDefined();
    expect(passionCoverage?.coveredSeatIds).toEqual([]);
    expect(passionCoverage?.missingSeatIds).toHaveLength(4);
    expect(passionCoverage?.isBlindSpot).toBe(true);

    expect(cityFamilyCoverage).toBeDefined();
    expect(cityFamilyCoverage?.coveredSeatIds).toEqual(["seat_soe_pos"]);
    expect(cityFamilyCoverage?.missingSeatIds).toEqual([
      "seat_bigtech_pos",
      "seat_bigtech_regret",
      "seat_soe_regret",
    ]);
    expect(cityFamilyCoverage?.isBlindSpot).toBe(true);

    expect(salaryCoverage?.isBlindSpot).toBe(false);

    expect(res.blindSpotFactors).toEqual(["自主与热爱", "城市与家庭关系"]);
    expect(res.summaryText).toContain("⚠️");
    expect(res.summaryText).toContain("自主与热爱");
    expect(res.summaryText).toContain("本场 4 位过来人中仅有 0 位真正提及");
    expect(res.suggestedPrompt).toContain("自主与热爱");
    expect(res.suggestedPrompt).toContain("聊得很少");
  });

  it("changes seatScores ordering deterministically without NaN when weights shift", () => {
    const moneyAndGrowthFirst = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资现金流", weight: 5 },
        { factor: "职业成长上限", weight: 5 },
        { factor: "稳定与风险", weight: 1 },
        { factor: "生活作息与健康", weight: 1 },
      ],
    });

    const stabilityAndHealthFirst = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资现金流", weight: 1 },
        { factor: "职业成长上限", weight: 1 },
        { factor: "稳定与风险", weight: 5 },
        { factor: "生活作息与健康", weight: 5 },
      ],
    });

    expect(moneyAndGrowthFirst.blindSpotFactors).toEqual([]);
    expect(stabilityAndHealthFirst.blindSpotFactors).toEqual([]);

    expect(moneyAndGrowthFirst.seatScores[0].seatId).toBe("seat_bigtech_pos");
    expect(stabilityAndHealthFirst.seatScores[0].seatId).toBe("seat_soe_pos");
    expect(stabilityAndHealthFirst.topSeatIds).toEqual(["seat_soe_pos", "seat_bigtech_regret"]);

    // Strict determinism on repeated execution
    const repeatRun = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资现金流", weight: 5 },
        { factor: "职业成长上限", weight: 5 },
        { factor: "稳定与风险", weight: 1 },
        { factor: "生活作息与健康", weight: 1 },
      ],
    });
    expect(repeatRun).toEqual(moneyAndGrowthFirst);

    // Valid numeric bounds, zero NaN, and no pseudo-precision pointer properties
    expect("balancePercent" in moneyAndGrowthFirst).toBe(false);
    expect("dominantDirection" in moneyAndGrowthFirst).toBe(false);
    for (const s of [...moneyAndGrowthFirst.seatScores, ...stabilityAndHealthFirst.seatScores]) {
      expect(Number.isNaN(s.relevanceScore)).toBe(false);
      expect(Number.isNaN(s.coverageRatio)).toBe(false);
      expect(s.relevanceScore).toBeGreaterThanOrEqual(0);
      expect(s.relevanceScore).toBeLessThanOrEqual(100);
      expect(s.coverageRatio).toBeGreaterThanOrEqual(0);
      expect(s.coverageRatio).toBeLessThanOrEqual(1);
    }

    // Honest non-blind-spot recommendation copy
    expect(moneyAndGrowthFirst.summaryText).toContain("建议优先细听");
    expect(moneyAndGrowthFirst.summaryText).toContain("补齐反面视角");
    expect(moneyAndGrowthFirst.suggestedPrompt).toContain("薪资现金流");
  });

  it("prevents cross-domain saturation so each seat only covers dimensions it genuinely discusses", () => {
    const res = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资现金流", weight: 3 },
        { factor: "稳定与风险", weight: 3 },
        { factor: "职业成长上限", weight: 3 },
        { factor: "生活作息与健康", weight: 3 },
      ],
    });

    const bySeat = new Map(res.seatScores.map((s) => [s.seatId, s]));
    // seat_bigtech_regret focuses on overtime/health, not salary or growth despite its stanceTag
    expect(bySeat.get("seat_bigtech_regret")?.matchedFactors).toEqual(["生活作息与健康"]);
    // seat_bigtech_pos focuses on salary & growth, not stability or health
    expect(bySeat.get("seat_bigtech_pos")?.matchedFactors.sort()).toEqual(
      ["薪资现金流", "职业成长上限"].sort()
    );
    // No factor should falsely saturate all 4 seats
    for (const fc of res.factorCoverages) {
      expect(fc.coveredSeatIds.length).toBeLessThan(4);
    }
  });

  it("degrades gracefully with zero NaN and relevanceScore === 0 when no keywords match", () => {
    const res = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "火星移民气候", weight: 3 },
        { factor: "量子引力系数", weight: 2 },
      ],
    });

    expect(res.blindSpotFactors).toEqual([]);
    expect(res.topSeatIds).toEqual([]);
    expect(res.seatScores).toHaveLength(SAMPLE_SEATS.length);
    expect(res.seatScores.map((s) => s.seatId)).toEqual(SAMPLE_SEATS.map((s) => s.seatId));

    for (const s of res.seatScores) {
      expect(Number.isNaN(s.relevanceScore)).toBe(false);
      expect(Number.isNaN(s.coverageRatio)).toBe(false);
      expect(s.relevanceScore).toBe(0);
      expect(s.coverageRatio).toBe(0);
      expect(s.matchedFactors).toEqual([]);
    }
  });

  it("handles extreme/NaN weights and empty seats without crashing or producing NaN", () => {
    const res = evaluateFocusLens({
      breakdown: SAMPLE_BREAKDOWN,
      seats: [],
      weights: [{ factor: "薪资现金流", weight: Number.NaN }],
    });

    expect(res.seatScores).toEqual([]);
    expect(res.topSeatIds).toEqual([]);
    expect(res.factorCoverages).toHaveLength(1);
    expect(res.factorCoverages[0].weight).toBe(3);
    expect(res.factorCoverages[0].isBlindSpot).toBe(false);
  });

  it("ranks the sole seat covering a 5/5 core-bottom-line factor first with isPriority === true", () => {
    const regressionSeats: RoundtableSeat[] = [
      {
        seatId: "seat_broad_1",
        label: "全职上岸·省直单位",
        stanceTag: "继续考公",
        outcomeTag: "觉得值得",
        personaSummary: "稳定无裁员风险，准点下班作息健康，晋升和成长节奏清晰",
        experiences: [
          {
            sourceId: "r_1",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "继续考公",
            outcomeSentiment: "positive",
            backgroundTag: "上岸省直",
            keyTakeaway: "体制内稳定、作息好、成长稳健",
            quote:
              "考公上岸进体制后非常稳定没有裁员焦虑，每天准点下班双休身体健康不加班，平台履历和晋升能力也有保障。",
            credibilityScore: 0.9,
            source: {
              sourceId: "r_1",
              title: "考公上岸体验",
              url: "https://www.zhihu.com/question/10",
              authorName: "答主1",
              voteUpCount: 300,
              commentCount: 20,
              authorityLevel: "2",
              excerpt:
                "考公上岸进体制后非常稳定没有裁员焦虑，每天准点下班双休身体健康不加班，平台履历和晋升能力也有保障。",
            },
          },
        ],
      },
      {
        seatId: "seat_broad_2",
        label: "转行进厂·稳住履历",
        stanceTag: "直接就业",
        outcomeTag: "觉得值得",
        personaSummary: "放弃备考后专注技术和简历打磨，作息也逐步稳住",
        experiences: [
          {
            sourceId: "r_2",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "直接就业",
            outcomeSentiment: "positive",
            backgroundTag: "转行就业",
            keyTakeaway: "成长上限和抗风险能力并重",
            quote:
              "直接就业三年攒下技术能力和跳槽简历，虽然偶尔加班但整体作息和心态稳健，也没那么怕失业风险。",
            credibilityScore: 0.88,
            source: {
              sourceId: "r_2",
              title: "转行就业复盘",
              url: "https://www.zhihu.com/question/11",
              authorName: "答主2",
              voteUpCount: 240,
              commentCount: 18,
              authorityLevel: "2",
              excerpt:
                "直接就业三年攒下技术能力和跳槽简历，虽然偶尔加班但整体作息和心态稳健，也没那么怕失业风险。",
            },
          },
        ],
      },
      {
        seatId: "seat_broad_3",
        label: "国企过渡·边干边考",
        stanceTag: "在职备考",
        outcomeTag: "利弊参半",
        personaSummary: "先找稳定兜底再慢节奏提升能力，兼顾健康作息",
        experiences: [
          {
            sourceId: "r_3",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "在职备考",
            outcomeSentiment: "mixed",
            backgroundTag: "在职考公",
            keyTakeaway: "有退路、作息可控、能力不掉队",
            quote:
              "进了国企保底稳妥无失业焦虑，准点下班保证休息精力，同时保持学习提升个人竞争力。",
            credibilityScore: 0.86,
            source: {
              sourceId: "r_3",
              title: "在职备考实录",
              url: "https://www.zhihu.com/question/12",
              authorName: "答主3",
              voteUpCount: 180,
              commentCount: 12,
              authorityLevel: "2",
              excerpt:
                "进了国企保底稳妥无失业焦虑，准点下班保证休息精力，同时保持学习提升个人竞争力。",
            },
          },
        ],
      },
      {
        seatId: "seat_sole_family",
        label: "考公三年未果·家庭压力",
        stanceTag: "止损转就业",
        outcomeTag: "提醒止损",
        personaSummary: "脱产三年后才直面父母期待落空带来的现实拉扯",
        experiences: [
          {
            sourceId: "r_4",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "止损转就业",
            outcomeSentiment: "regret",
            backgroundTag: "脱产三年未上岸",
            keyTakeaway: "家庭期望压力是最容易被低估的隐形成本",
            quote: "备考三年没上岸，最难扛的是家里父母的催促和期待。",
            credibilityScore: 0.91,
            source: {
              sourceId: "r_4",
              title: "考公三年未果的真实感受",
              url: "https://www.zhihu.com/question/13",
              authorName: "答主4",
              voteUpCount: 410,
              commentCount: 64,
              authorityLevel: "2",
              excerpt: "备考三年没上岸，最难扛的是家里父母的催促和期待。",
            },
          },
        ],
      },
    ];

    const res = evaluateFocusLens({
      breakdown: {
        ...SAMPLE_BREAKDOWN,
        options: ["继续考公", "止损就业"],
        keyFactors: ["稳定与风险", "职业成长上限", "生活作息与健康", "家庭期望与陪伴"],
      },
      seats: regressionSeats,
      weights: [
        { factor: "稳定与风险", weight: 3 },
        { factor: "职业成长上限", weight: 3 },
        { factor: "生活作息与健康", weight: 3 },
        { factor: "家庭期望与陪伴", weight: 5 },
      ],
    });

    const familyCoverage = res.factorCoverages.find((fc) => fc.factor === "家庭期望与陪伴");
    expect(familyCoverage?.coveredSeatIds).toEqual(["seat_sole_family"]);
    expect(familyCoverage?.isBlindSpot).toBe(true);

    expect(res.seatScores[0].seatId).toBe("seat_sole_family");
    expect(res.seatScores[0].isPriority).toBe(true);
    expect(res.topSeatIds[0]).toBe("seat_sole_family");
  });

  it("frames summaryText and suggestedPrompt naturally for public_debate without personal-choice phrasing or duplicate factor names", () => {
    const debateBreakdown: DilemmaBreakdown = {
      ...SAMPLE_BREAKDOWN,
      topicKind: "public_debate",
      options: ["严格限薪监管", "尊重市场定价"],
      keyFactors: ["自主与热爱", "城市与家庭关系", "薪资现金流"],
    };

    const withBlindSpot = evaluateFocusLens({
      breakdown: debateBreakdown,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "自主与热爱", weight: 5 },
        { factor: "城市与家庭关系", weight: 4 },
        { factor: "薪资现金流", weight: 2 },
      ],
    });

    expect(withBlindSpot.summaryText).not.toContain("过来人");
    expect(withBlindSpot.summaryText).not.toContain("选哪条路");
    expect(withBlindSpot.suggestedPrompt).not.toContain("过来人");
    expect(withBlindSpot.suggestedPrompt).not.toContain("亲历");
    // Ensure primary blind spot factor is not duplicated verbatim in summaryText
    expect(withBlindSpot.summaryText.split("「自主与热爱」").length - 1).toBe(1);

    const withoutBlindSpot = evaluateFocusLens({
      breakdown: debateBreakdown,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资现金流", weight: 5 },
        { factor: "职业成长上限", weight: 4 },
      ],
    });

    expect(withoutBlindSpot.summaryText).toContain("建议优先细听");
    expect(withoutBlindSpot.summaryText).not.toContain("过来人");
    expect(withoutBlindSpot.summaryText).not.toContain("亲历");
    expect(withoutBlindSpot.suggestedPrompt).not.toContain("过来人");
    expect(withoutBlindSpot.suggestedPrompt).not.toContain("选哪条路");
  });

  it("matches open-domain public_debate AI/tech and market-competition factors without false blind spots", () => {
    const aiDebateSeats: RoundtableSeat[] = [
      {
        seatId: "ai_1",
        label: "算力全栈派",
        stanceTag: "看好效率红利",
        outcomeTag: "一线观察",
        personaSummary: "资深架构师分析 AI 编程工具与 TPU 算力生态红利。",
        experiences: [
          {
            sourceId: "s_ai_1",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "看好效率红利",
            outcomeSentiment: "positive",
            backgroundTag: "架构师",
            keyTakeaway: "AI 编程工具大幅提升代码交付效率，底层算力和开源生态决定长期壁垒。",
            quote: "团队接入 AI 编程工具后基础代码效率提升明显，TPU 算力成本与开源模型生态正在形成复利。",
            credibilityScore: 0.9,
            source: {
              sourceId: "s_ai_1",
              title: "AI 编程与算力生态观察",
              url: "https://www.zhihu.com/question/1001/answer/1",
              authorName: "一线架构师",
              voteUpCount: 320,
              commentCount: 20,
              authorityLevel: "3",
              excerpt: "AI 编程效率与算力生态",
            },
          },
        ],
      },
      {
        seatId: "ai_2",
        label: "工程审慎派",
        stanceTag: "警惕泡沫与监管",
        outcomeTag: "一线观察",
        personaSummary: "关注商业化落地、市场价格战与数据隐私合规边界。",
        experiences: [
          {
            sourceId: "s_ai_2",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "警惕泡沫与监管",
            outcomeSentiment: "regret",
            backgroundTag: "研发总监",
            keyTakeaway: "大模型价格战压缩利润，AI 编程生成代码的合规审计与隐私监管不容忽视。",
            quote: "现在行业卷价格战和商业化落地，AI 生成代码的伦理合规、隐私监管与维护成本还没算清。",
            credibilityScore: 0.88,
            source: {
              sourceId: "s_ai_2",
              title: "大模型商业化与合规隐患",
              url: "https://www.zhihu.com/question/1001/answer/2",
              authorName: "研发总监",
              voteUpCount: 260,
              commentCount: 18,
              authorityLevel: "3",
              excerpt: "价格战、合规监管与 AI 代码维护",
            },
          },
        ],
      },
    ];

    const res = evaluateFocusLens({
      breakdown: {
        ...SAMPLE_BREAKDOWN,
        topicKind: "public_debate",
        options: ["看好效率红利", "警惕泡沫与监管"],
        keyFactors: ["AI编程效率与算力生态", "价格战与合规监管"],
      },
      seats: aiDebateSeats,
      weights: [
        { factor: "AI编程效率与算力生态", weight: 5 },
        { factor: "价格战与合规监管", weight: 5 },
      ],
    });

    const aiCov = res.factorCoverages.find((f) => f.factor === "AI编程效率与算力生态");
    const marketCov = res.factorCoverages.find((f) => f.factor === "价格战与合规监管");
    expect(aiCov?.coveredSeatIds).toEqual(["ai_1", "ai_2"]);
    expect(aiCov?.isBlindSpot).toBe(false);
    expect(marketCov?.coveredSeatIds).toContain("ai_2");
  });

  it("uses alphanumeric boundaries for short ASCII terms so AI/EV never match email/detail/review/level", () => {
    const seats: RoundtableSeat[] = [
      {
        seatId: "seat_english_noise",
        label: "流程沟通派",
        stanceTag: "重视协同",
        outcomeTag: "一线观察",
        personaSummary: "日常通过 email 同步 detail，定期做 code review 和 level 校准。",
        experiences: [
          {
            sourceId: "s_noise",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "重视协同",
            outcomeSentiment: "mixed",
            backgroundTag: "研发经理",
            keyTakeaway: "写清楚 email detail 和 review 节奏很重要。",
            quote: "团队沟通靠 email detail，每季度做 level review 就能减少扯皮。",
            credibilityScore: 0.85,
            source: {
              sourceId: "s_noise",
              title: "团队协作与 review 经验",
              url: "https://www.zhihu.com/question/2001/answer/1",
              authorName: "协同答主",
              voteUpCount: 120,
              commentCount: 10,
              authorityLevel: "2",
              excerpt: "email detail review level",
            },
          },
        ],
      },
      {
        seatId: "seat_real_ai_ev",
        label: "智能电车实战派",
        stanceTag: "拥抱新技术",
        outcomeTag: "一线观察",
        personaSummary: "一线工程师分享 AI编程 提效与 EV车 续航实战。",
        experiences: [
          {
            sourceId: "s_real",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "拥抱新技术",
            outcomeSentiment: "positive",
            backgroundTag: "智驾工程师",
            keyTakeaway: "AI编程辅助研发，EV车冬季续航仍需实测。",
            quote: "我们用 AI编程 做原型，同时对比了三款 EV车 的真实补能体验。",
            credibilityScore: 0.9,
            source: {
              sourceId: "s_real",
              title: "AI编程与EV车一线实测",
              url: "https://www.zhihu.com/question/2001/answer/2",
              authorName: "智驾答主",
              voteUpCount: 220,
              commentCount: 15,
              authorityLevel: "2",
              excerpt: "AI编程 与 EV车 实战",
            },
          },
        ],
      },
    ];

    const res = evaluateFocusLens({
      breakdown: {
        ...SAMPLE_BREAKDOWN,
        topicKind: "public_debate",
        options: ["重视协同", "拥抱新技术"],
        keyFactors: ["AI", "EV"],
      },
      seats,
      weights: [
        { factor: "AI", weight: 5 },
        { factor: "EV", weight: 5 },
      ],
    });

    const aiCov = res.factorCoverages.find((f) => f.factor === "AI");
    const evCov = res.factorCoverages.find((f) => f.factor === "EV");
    expect(aiCov?.coveredSeatIds).toEqual(["seat_real_ai_ev"]);
    expect(evCov?.coveredSeatIds).toEqual(["seat_real_ai_ev"]);
  });

  it("does not credit a generic AI-transition promo post with age, degree, or outsourcing constraint dimensions", () => {
    const seats: RoundtableSeat[] = [
      {
        seatId: "seat_promo_only",
        label: "AI转行分享者",
        stanceTag: "转行AI",
        outcomeTag: "过程分享",
        personaSummary: "聊聊转行AI岗位门槛、简历准备与技术成长。",
        experiences: [
          {
            sourceId: "s_promo_2votes",
            isFirstPerson: true,
            hasOutcome: false,
            chosenOption: "转行AI",
            outcomeSentiment: "positive",
            backgroundTag: "转行分享",
            keyTakeaway: "转行AI专项班可以帮你快速入门技术与优化简历门槛。",
            quote: "我报了转行AI专项班，老师带做项目提升技术和能力，帮你优化简历跨过岗位门槛。",
            credibilityScore: 0.4,
            source: {
              sourceId: "s_promo_2votes",
              title: "转行AI专项班到底值不值",
              url: "https://zhuanlan.zhihu.com/p/9990001",
              authorName: "某机构号",
              voteUpCount: 2,
              commentCount: 0,
              authorityLevel: "社区参考",
              excerpt: "转行AI专项班帮你提升技术能力和简历包装，轻松跨过岗位门槛。",
            },
          },
        ],
      },
      {
        seatId: "seat_real_constraints",
        label: "大龄双非外包过来人",
        stanceTag: "理性评估",
        outcomeTag: "提醒避坑",
        personaSummary: "29岁双非本科外包测试转AI应用的真实踩坑复盘。",
        experiences: [
          {
            sourceId: "s_real_280votes",
            isFirstPerson: true,
            hasOutcome: true,
            chosenOption: "理性评估",
            outcomeSentiment: "mixed",
            backgroundTag: "29岁双非外包",
            keyTakeaway: "29岁双非本科带外包经历投AI算法岗几乎过不了初筛。",
            quote:
              "我29岁，双非本科出身，之前有三年外包经历。实话说AI核心算法岗对学历卡得很死，基本只要985硕士，外包履历在社招也会被压级，超过30岁年龄门槛更明显。",
            credibilityScore: 0.92,
            source: {
              sourceId: "s_real_280votes",
              title: "28岁外包测试想转AI应用开发，现实吗？",
              url: "https://www.zhihu.com/question/888001/answer/1",
              authorName: "一线老兵",
              voteUpCount: 280,
              commentCount: 42,
              authorityLevel: "超高权威",
              excerpt: "29岁双非本科带外包经历转AI，真实分享年龄、学历与外包简历认可度。",
            },
          },
        ],
      },
    ];

    const res = evaluateFocusLens({
      breakdown: {
        ...SAMPLE_BREAKDOWN,
        options: ["转行AI", "理性评估"],
        keyFactors: ["28岁转行年龄门槛", "AI岗位真实学历要求", "外包经历简历认可度"],
      },
      seats,
      weights: [
        { factor: "28岁转行年龄门槛", weight: 5 },
        { factor: "AI岗位真实学历要求", weight: 5 },
        { factor: "外包经历简历认可度", weight: 4 },
      ],
    });

    for (const factor of ["28岁转行年龄门槛", "AI岗位真实学历要求", "外包经历简历认可度"]) {
      const cov = res.factorCoverages.find((f) => f.factor === factor);
      expect(cov?.coveredSeatIds).not.toContain("seat_promo_only");
      expect(cov?.coveredSeatIds).toContain("seat_real_constraints");
    }

    const promoScore = res.seatScores.find((r) => r.seatId === "seat_promo_only");
    expect(promoScore?.matchedFactors).toEqual([]);
    expect(promoScore?.relevanceScore).toBe(0);
  });
});
