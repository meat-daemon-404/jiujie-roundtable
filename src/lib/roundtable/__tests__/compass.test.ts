import { describe, expect, it } from "vitest";
import { evaluateDecisionCompass } from "../compass";
import type { DilemmaBreakdown, RoundtableSeat } from "../types";

const SAMPLE_BREAKDOWN: DilemmaBreakdown = {
  rawInput: "应届拿到互联网大厂高薪加班 offer 和国企低薪稳定 offer，怎么选？",
  summary: "大厂高薪成长 vs 国企稳定生活之间的权衡",
  options: ["互联网大厂高薪", "国企低薪稳定"],
  keyFactors: ["薪资收入与存款", "工作稳定与风险", "职业成长与学历上限", "生活健康与加班时间"],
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
    personaSummary: "三年年薪翻倍，靠大厂平台和高薪攒下第一桶金与跳槽履历",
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
        quote: "在大厂天天加班到十一点，身体失眠严重完全没有生活时间，家里也照顾不上，后悔没早止损。",
        credibilityScore: 0.88,
        source: {
          sourceId: "src_2",
          title: "大厂加班后悔记录",
          url: "https://www.zhihu.com/question/2",
          authorName: "过来人B",
          voteUpCount: 210,
          commentCount: 31,
          authorityLevel: "2",
          excerpt: "在大厂天天加班到十一点，身体失眠严重完全没有生活时间，家里也照顾不上，后悔没早止损。",
        },
      },
    ],
  },
  {
    seatId: "seat_soe_pos",
    label: "国企稳健·准点下班",
    stanceTag: "选了国企低薪稳定",
    outcomeTag: "不后悔",
    personaSummary: "体制内稳定无裁员焦虑，准点下班兼顾健康与家庭生活",
    experiences: [
      {
        sourceId: "src_3",
        isFirstPerson: true,
        hasOutcome: true,
        chosenOption: "国企低薪稳定",
        outcomeSentiment: "positive",
        backgroundTag: "应届进国企",
        keyTakeaway: "稳定抗风险且生活节奏舒服",
        quote: "进了国企体制内，虽然工资不高但极其稳定没有35岁裁员风险，每天准点下班陪家人很踏实。",
        credibilityScore: 0.92,
        source: {
          sourceId: "src_3",
          title: "国企稳定工作五年感受",
          url: "https://www.zhihu.com/question/3",
          authorName: "过来人C",
          voteUpCount: 410,
          commentCount: 55,
          authorityLevel: "3",
          excerpt: "进了国企体制内，虽然工资不高但极其稳定没有35岁裁员风险，每天准点下班陪家人很踏实。",
        },
      },
    ],
  },
  {
    seatId: "seat_soe_regret",
    label: "国企慢节奏·成长受限",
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
        quote: "在国企待了三年想跳槽发现核心技术成长太慢，晋升上限低，简历很难通过大厂面试。",
        credibilityScore: 0.85,
        source: {
          sourceId: "src_4",
          title: "国企待三年后想跳槽",
          url: "https://www.zhihu.com/question/4",
          authorName: "过来人D",
          voteUpCount: 180,
          commentCount: 28,
          authorityLevel: "2",
          excerpt: "在国企待了三年想跳槽发现核心技术成长太慢，晋升上限低，简历很难通过大厂面试。",
        },
      },
    ],
  },
];

describe("evaluateDecisionCompass", () => {
  it("changes seatScores ordering and balancePercent deterministically when factor weights shift", () => {
    const moneyAndGrowthFirst = evaluateDecisionCompass({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资收入与存款", weight: 5 },
        { factor: "职业成长与学历上限", weight: 5 },
        { factor: "工作稳定与风险", weight: 1 },
        { factor: "生活健康与加班时间", weight: 1 },
      ],
    });

    const stabilityAndLifeFirst = evaluateDecisionCompass({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资收入与存款", weight: 1 },
        { factor: "职业成长与学历上限", weight: 1 },
        { factor: "工作稳定与风险", weight: 5 },
        { factor: "生活健康与加班时间", weight: 5 },
      ],
    });

    // Ordering changes based on user weights
    expect(moneyAndGrowthFirst.seatScores[0].seatId).toBe("seat_bigtech_pos");
    expect(stabilityAndLifeFirst.seatScores[0].seatId).not.toBe("seat_bigtech_pos");
    expect(stabilityAndLifeFirst.topSeatIds).toContain("seat_soe_pos");

    // Balance shifts from optionA (left, < 50) toward optionB (right, > 50)
    expect(moneyAndGrowthFirst.balancePercent).toBeLessThan(50);
    expect(moneyAndGrowthFirst.dominantDirection).toBe("left");
    expect(stabilityAndLifeFirst.balancePercent).toBeGreaterThan(50);
    expect(stabilityAndLifeFirst.dominantDirection).toBe("right");

    // Scores remain in 0..100 and strictly deterministic on repeated runs
    const repeatRun = evaluateDecisionCompass({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资收入与存款", weight: 5 },
        { factor: "职业成长与学历上限", weight: 5 },
        { factor: "工作稳定与风险", weight: 1 },
        { factor: "生活健康与加班时间", weight: 1 },
      ],
    });
    expect(repeatRun).toEqual(moneyAndGrowthFirst);
    for (const s of moneyAndGrowthFirst.seatScores) {
      expect(s.relevanceScore).toBeGreaterThanOrEqual(0);
      expect(s.relevanceScore).toBeLessThanOrEqual(100);
      expect(Number.isNaN(s.relevanceScore)).toBe(false);
    }
  });

  it("degrades gracefully with zero NaN when no factor keywords match any seat", () => {
    const res = evaluateDecisionCompass({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "火星移民气候", weight: 5 },
        { factor: "量子引力系数", weight: 4 },
      ],
    });

    expect(Number.isNaN(res.balancePercent)).toBe(false);
    expect(res.balancePercent).toBe(50);
    expect(res.dominantDirection).toBe("balanced");
    expect(res.seatScores).toHaveLength(SAMPLE_SEATS.length);
    for (const s of res.seatScores) {
      expect(Number.isNaN(s.relevanceScore)).toBe(false);
      expect(s.relevanceScore).toBe(0);
      expect(s.matchedFactors).toEqual([]);
    }
    expect(res.topSeatIds).toHaveLength(2);
    expect(res.summaryText).toContain("参考");
    expect(res.summaryText).toContain("拍板");
  });

  it("generates a suggestedPrompt containing the highest-weight factors and an honest summaryText", () => {
    const res = evaluateDecisionCompass({
      breakdown: SAMPLE_BREAKDOWN,
      seats: SAMPLE_SEATS,
      weights: [
        { factor: "薪资收入与存款", weight: 2 },
        { factor: "生活健康与加班时间", weight: 5 },
        { factor: "工作稳定与风险", weight: 4 },
        { factor: "职业成长与学历上限", weight: 1 },
      ],
    });

    expect(res.suggestedPrompt).toContain("生活健康与加班时间");
    expect(res.suggestedPrompt).toContain("工作稳定与风险");
    expect(res.suggestedPrompt).not.toContain("职业成长与学历上限");
    expect(res.summaryText).toContain("知乎样本");
    expect(res.summaryText).toContain("不替你拍板");
    expect(res.optionA).toBe("互联网大厂高薪");
    expect(res.optionB).toBe("国企低薪稳定");
  });

  it("handles regret sentiment as a cautionary counter-pull against the regretted option", () => {
    // Only give high weight to a factor matching bigtech_regret (and no positive bigtech match)
    const onlyRegretSeat: RoundtableSeat[] = [SAMPLE_SEATS[1]];
    const res = evaluateDecisionCompass({
      breakdown: SAMPLE_BREAKDOWN,
      seats: onlyRegretSeat,
      weights: [{ factor: "生活健康与加班时间", weight: 5 }],
    });

    // Regretting optionA ("互联网大厂高薪") should nudge balance away from optionA (> 50)
    expect(res.balancePercent).toBeGreaterThan(50);
    expect(res.dominantDirection).toBe("right");
    expect(res.topSeatIds).toEqual(["seat_bigtech_regret"]);
  });
});
