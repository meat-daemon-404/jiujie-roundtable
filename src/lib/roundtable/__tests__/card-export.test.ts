import { describe, expect, it } from "vitest";
import { buildMinutesMarkdown } from "../card-export";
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
    expect(md).toContain("四席共识");
    expect(md).toContain("https://www.zhihu.com/question/12345/answer/67890");
    expect(md).toContain("刘看山（圆桌主持）");
  });
});
