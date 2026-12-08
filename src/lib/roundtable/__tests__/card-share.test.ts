import { describe, expect, it } from "vitest";
import { decodeSharedCardFromHash, encodeSharedCardUrl } from "../card-share";
import type { DecisionCard } from "../types";

const SAMPLE_CARD: DecisionCard = {
  dilemmaTitle: "大厂高薪加班 vs 国企低薪稳定",
  topicKind: "personal_choice",
  topFactors: ["现金流", "工作生活平衡", "长期跳槽壁垒"],
  consensusPoints: ["先算清未来两年家庭刚性支出，再谈理想"],
  coreDivergence: "你更在意短期现金积累，还是可支配的业余时间",
  optionFits: [
    { option: "互联网大厂", bestFor: "能承受高压节奏且希望快速攒首付的人" },
    { option: "国企稳定岗", bestFor: "看重下班时间与长期确定性的人" },
  ],
  commonPitfalls: ["只看年包不看时薪", "低估通勤与隐性消耗"],
  unverifiedGaps: ["目标团队当下的真实加班文化"],
  nextStepActions: ["今晚写下最坏情况兜底线", "找一位该部门前辈深聊 15 分钟"],
  hostNote: "把退路写清楚，选哪边心里都能稳。",
  leaningShiftSummary: "内心倾向从 50% 移动到 35%",
  leaning: {
    leftOption: "互联网大厂",
    rightOption: "国企稳定岗",
    initialValue: 50,
    currentValue: 35,
  },
  sources: [
    {
      sourceId: "zh_1",
      title: "大厂和国企怎么选？",
      url: "https://www.zhihu.com/question/123456/answer/789",
      authorName: "过来人A",
      voteUpCount: 520,
      commentCount: 42,
      authorityLevel: "超高权威",
      excerpt: "完整原帖摘录",
    },
    {
      sourceId: "zh_evil",
      title: "恶意链接",
      url: "https://evil.example/phish",
      authorName: "黑客",
      voteUpCount: 9999,
      commentCount: 0,
      authorityLevel: "社区参考",
      excerpt: "",
    },
  ],
  generatedAt: "2026-12-08T08:00:00.000Z",
};

describe("stateless card-share URL codec", () => {
  it("round-trips a DecisionCard cleanly into #card= hash and strips non-Zhihu URLs", () => {
    const url = encodeSharedCardUrl("https://jiujie.scholarmatrix.cc.cd", SAMPLE_CARD);
    expect(url).toBeTruthy();
    const parsedUrl = new URL(url!);
    expect(parsedUrl.hash.startsWith("#card=")).toBe(true);

    const decoded = decodeSharedCardFromHash(parsedUrl.hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.dilemmaTitle).toBe(SAMPLE_CARD.dilemmaTitle);
    expect(decoded?.optionFits).toEqual(SAMPLE_CARD.optionFits);
    expect(decoded?.leaning).toEqual(SAMPLE_CARD.leaning);
    expect(decoded?.sources).toHaveLength(1);
    expect(decoded?.sources[0]?.url).toBe("https://www.zhihu.com/question/123456/answer/789");
  });

  it("rejects tampered, invalid base64, or phishing-injected hash payloads safely", () => {
    expect(decodeSharedCardFromHash("")).toBeNull();
    expect(decodeSharedCardFromHash("#card=!!!not-base64!!!")).toBeNull();
    const evilPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        t: "测试标题",
        f: [],
        o: [],
        p: [],
        a: [],
        h: "注",
        s: [["钓鱼", "javascript:alert(1)", "坏人", 10]],
        ts: "2026-12-08T08:00:00.000Z",
      })
    ).toString("base64url");
    const decoded = decodeSharedCardFromHash(`#card=${evilPayload}`);
    expect(decoded).not.toBeNull();
    expect(decoded?.sources).toEqual([]);
  });
});
