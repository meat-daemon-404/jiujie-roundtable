import { describe, expect, it } from "vitest";
import {
  auditSourceCredibility,
  extractMentionedYear,
  normalizeAuthorityLevel,
  segmentCredibilityExcerpt,
} from "../credibility";
import {
  buildEvidenceAudit,
  questionAnswersToRecords,
  scoreAndClassifyHeuristic,
  toSourceReference,
} from "../pipeline/shared";
import type { RoundtableSeat } from "../types";

describe("auditSourceCredibility", () => {
  it("identifies calm, grounded first-hand accounts with concrete data", () => {
    const res = auditSourceCredibility(
      "我当年双非毕业直接进了小厂，工作三年后涨薪到 25 万，个人经历仅供参考，前提是得看行业周期。"
    );
    expect(res.isFirstPerson).toBe(true);
    expect(res.hasConcreteData).toBe(true);
    expect(res.hedgedCount).toBeGreaterThanOrEqual(2);
    expect(res.absoluteCount).toBe(0);
    expect(res.verdict).toBe("亲历扎实");
    expect(res.toneLabel).toBe("冷静克制");
  });

  it("flags absolute and high-emotion takes without first-hand experience", () => {
    const res = auditSourceCredibility(
      "千万别去！绝对后悔！现在选这条路肯定会彻底废了，永远没有出路！！！"
    );
    expect(res.isFirstPerson).toBe(false);
    expect(res.absoluteCount).toBeGreaterThanOrEqual(3);
    expect(res.toneLabel).toBe("情绪较强");
    expect(res.verdict).toBe("观点型 · 建议核对");
  });

  it("does not count calm single question marks as high emotion while still counting repeated question marks", () => {
    const calmQuestions = auditSourceCredibility(
      "我当年也在纠结这件事，你算过三年的机会成本吗？如果行情下行有退路吗？家里能接受这个波动吗？"
    );
    expect(calmQuestions.emotionalPunctCount).toBe(0);
    expect(calmQuestions.toneLabel).toBe("冷静克制");

    const emphaticQuestions = auditSourceCredibility(
      "这也能信？？你确定没看错吗？？真敢去吗？？"
    );
    expect(emphaticQuestions.emotionalPunctCount).toBe(3);
    expect(emphaticQuestions.toneLabel).toBe("情绪较强");
  });

  it("does not misclassify negated or hedged forms of 一定/绝对 as absolute tone and stays aligned with highlights", () => {
    const hedged = auditSourceCredibility("不一定适合所有人，换行业也不一定能复制");
    expect(hedged.absoluteCount).toBe(0);
    expect(hedged.hedgedCount).toBe(2);
    expect(hedged.toneLabel).toBe("冷静克制");

    const hedgedSegments = segmentCredibilityExcerpt("不一定适合所有人，换行业也不一定能复制");
    expect(hedgedSegments.filter((s) => s.kind === "absolute")).toHaveLength(0);
    expect(hedgedSegments.filter((s) => s.kind === "hedge")).toHaveLength(hedged.hedgedCount);

    const degreeRisk = auditSourceCredibility("一定程度上有风险，未必绝对稳妥，但有退路可兜底。");
    expect(degreeRisk.absoluteCount).toBe(0);
    expect(degreeRisk.toneLabel).toBe("冷静克制");

    const genuineAbsolute = auditSourceCredibility("一定后悔，绝对不要盲目裸辞！");
    expect(genuineAbsolute.absoluteCount).toBe(2);
  });
});

describe("segmentCredibilityExcerpt", () => {
  it("reconstructs original text verbatim and tags first_person, data, hedge, and absolute segments", () => {
    const input =
      "  我当年双非毕业进大厂，三年后涨薪到 25 万，个人经历仅供参考，不一定适合所有人，但千万别盲目裸辞否则绝对后悔 100%！ ";
    const segments = segmentCredibilityExcerpt(input);

    // Lossless verbatim reconstruction (including leading/trailing whitespace)
    expect(segments.map((s) => s.text).join("")).toBe(input);

    // Every segment is non-empty
    expect(segments.every((s) => s.text.length > 0)).toBe(true);

    // Accurately tags all four credibility cue categories
    const byKind = (kind: (typeof segments)[number]["kind"]) =>
      segments.filter((s) => s.kind === kind).map((s) => s.text);

    expect(byKind("first_person")).toEqual(expect.arrayContaining(["我当年", "三年后"]));
    expect(byKind("data")).toEqual(expect.arrayContaining(["双非", "大厂", "25 万"]));
    expect(byKind("hedge")).toEqual(expect.arrayContaining(["个人经历", "仅供参考", "不一定"]));
    expect(byKind("absolute")).toEqual(expect.arrayContaining(["千万别", "绝对", "100%"]));
  });

  it("handles empty and plain-only strings without crashing", () => {
    expect(segmentCredibilityExcerpt("")).toEqual([]);

    const plain = "这是一段没有特定触发词的普通描述。";
    const segments = segmentCredibilityExcerpt(plain);
    expect(segments).toEqual([{ text: plain, kind: "plain" }]);
    expect(segments.map((s) => s.text).join("")).toBe(plain);
  });
});

describe("extractMentionedYear", () => {
  it("extracts explicit year clues across common Zhihu career/exam formats and returns the latest valid year", () => {
    expect(extractMentionedYear("我是2019届双非本科，毕业直接进厂")).toBe(2019);
    expect(extractMentionedYear("2021秋招拿了三个offer")).toBe(2021);
    expect(extractMentionedYear("2020考研二战上岸，现在已经毕业")).toBe(2020);
    expect(extractMentionedYear("2016年毕业，2019年跳槽，2024年依然在岗")).toBe(2024);
    expect(extractMentionedYear("2018-2022年在上海做研发")).toBe(2022);
    expect(extractMentionedYear("2026年最新行业观察")).toBe(2026);
    expect(extractMentionedYear("2015年入行到现在")).toBe(2015);
  });

  it("ignores out-of-range years and non-year numbers like salary or rent", () => {
    expect(extractMentionedYear("2014年毕业，当时房价还低")).toBeUndefined();
    expect(extractMentionedYear("预计2027年才会落地")).toBeUndefined();
    expect(extractMentionedYear("房租每月 2020 元，交通费 2019 块")).toBeUndefined();
    expect(extractMentionedYear("这是一段没有年份的普通经历分享")).toBeUndefined();
  });
});

describe("auditSourceCredibility temporal cross-cycle reminder", () => {
  it("flags older cycles (<= 2022) and appends a restrained note", () => {
    const res = auditSourceCredibility(
      "我2019年双非毕业直接进了大厂，当时年薪 25 万，个人经历仅供参考。"
    );
    expect(res.mentionedYear).toBe(2019);
    expect(res.isOlderCycle).toBe(true);
    expect(res.notes).toHaveLength(1);
    expect(res.notes[0]).toContain("2019");
    expect(res.notes[0]).toContain("最新行情");
  });

  it("does not flag recent years (>= 2023) as older cycles", () => {
    const res = auditSourceCredibility(
      "我2024秋招拿到了国企offer，年薪 18 万，个人经历仅供参考。"
    );
    expect(res.mentionedYear).toBe(2024);
    expect(res.isOlderCycle).toBe(false);
    expect(res.notes).toEqual([]);
  });

  it("handles posts with no mentioned year cleanly", () => {
    const res = auditSourceCredibility("我当年辞职读研，花了三年时间转行成功。");
    expect(res.mentionedYear).toBeUndefined();
    expect(res.isOlderCycle).toBe(false);
    expect(res.notes).toEqual([]);
  });
});

describe("source lineage and temporal signals in pipeline/shared", () => {
  it("tags origin and mentionedYear and applies gentle -0.08 decay to <=2022 posts", () => {
    const baseItem = {
      Title: "双非本科该不该直接就业 - 知乎",
      Url: "https://www.zhihu.com/question/100/answer/1",
      AuthorName: "匿名过来人",
      AuthorAvatar: "",
      AuthorBadge: "",
      AuthorBadgeText: "互联网从业者",
      AuthorityLevel: "2",
      VoteUpCount: 500,
      CommentCount: 40,
      ContentType: "Answer",
      EditTime: 1700000000,
    };

    const oldRef = toSourceReference({
      ...baseItem,
      ContentID: "old_1",
      ContentText: "我2019年毕业直接进小厂，当时行情还行，工作三年后涨薪不少，个人经历供参考。",
    });
    expect(oldRef.origin).toBe("search_supplement");
    expect(oldRef.mentionedYear).toBe(2019);

    const scored = scoreAndClassifyHeuristic(
      [
        {
          ...baseItem,
          ContentID: "old_1",
          ContentText:
            "我2019年毕业直接进小厂，当时行情还行，工作三年后涨薪不少，庆幸当年没有盲目裸辞，个人经历供参考。",
        },
        {
          ...baseItem,
          ContentID: "new_1",
          ContentText:
            "我2024年毕业直接进小厂，当下行情确实卷，工作一年后稳步成长，庆幸当年没有盲目裸辞，个人经历供参考。",
        },
      ],
      ["直接就业", "脱产考研"]
    );

    expect(scored).toHaveLength(2);
    expect(scored[0].sourceId).toBe("zh_new_1");
    expect(scored[1].sourceId).toBe("zh_old_1");
    expect(Number((scored[0].credibilityScore - scored[1].credibilityScore).toFixed(3))).toBe(0.08);
  });

  it("marks direct question answers and aggregates lineage counts + temporalWarning in buildEvidenceAudit", () => {
    const directRecords = questionAnswersToRecords(
      [
        {
          ContentToken: "ans_1",
          ContentType: "Answer",
          Summary:
            "我2020考研二战上岸，读研三年后找工作发现学历门槛还是涨了不少，庆幸当时稳住心态坚持下来并积累了实习项目，以上个人经历仅供参考。",
          Url: "https://www.zhihu.com/question/999/answer/1",
        },
      ],
      "https://www.zhihu.com/question/999",
      "双非要不要二战考研",
      ["二战考研", "直接就业"]
    );
    expect(directRecords).toHaveLength(1);
    expect(directRecords[0].source.origin).toBe("direct_question");
    expect(directRecords[0].source.mentionedYear).toBe(2020);

    const searchRecords = scoreAndClassifyHeuristic(
      [
        {
          ContentID: "sup_1",
          Title: "2019届过来人聊聊二战踩坑",
          ContentText:
            "我2019届毕业脱产二战落榜，后来进厂从零开始，现在回头看非常后悔把两年时间全押在单一路径上，建议留好退路。",
          Url: "https://www.zhihu.com/question/888/answer/2",
          AuthorName: "答主B",
          AuthorAvatar: "",
          AuthorBadge: "",
          AuthorBadgeText: "知乎答主",
          AuthorityLevel: "2",
          VoteUpCount: 120,
          CommentCount: 15,
          ContentType: "Answer",
          EditTime: 1700000000,
        },
      ],
      ["二战考研", "直接就业"]
    );

    const seats: RoundtableSeat[] = [
      {
        seatId: "seat_1",
        label: "原题正向席",
        stanceTag: "二战考研",
        outcomeTag: "觉得值得",
        personaSummary: "原题答主分享",
        experiences: directRecords,
      },
      {
        seatId: "seat_2",
        label: "延伸避坑席",
        stanceTag: "直接就业",
        outcomeTag: "提醒避坑",
        personaSummary: "站内补充分享",
        experiences: searchRecords,
      },
    ];

    const audit = buildEvidenceAudit(seats, 5, 3, 2, [...directRecords, ...searchRecords]);
    expect(audit.directSourceCount).toBe(1);
    expect(audit.supplementSourceCount).toBe(1);
    expect(audit.temporalWarning).toContain("2 篇原帖");
    expect(audit.temporalWarning).toContain("2019 年");
  });

  it("caps inflated authorityLevel by community voteUpCount so low-vote posts never show 超高权威 or 高权威", () => {
    expect(normalizeAuthorityLevel("4", 2)).toBe("社区参考");
    expect(normalizeAuthorityLevel("超高权威", 2)).toBe("社区参考");
    expect(normalizeAuthorityLevel("3", 2)).toBe("社区参考");
    expect(normalizeAuthorityLevel("高权威", 9)).toBe("社区参考");

    expect(normalizeAuthorityLevel("4", 25)).toBe("中权威");
    expect(normalizeAuthorityLevel("3", 49)).toBe("中权威");

    expect(normalizeAuthorityLevel("4", 50)).toBe("高权威");
    expect(normalizeAuthorityLevel("超高权威", 199)).toBe("高权威");
    expect(normalizeAuthorityLevel("3", 50)).toBe("高权威");

    expect(normalizeAuthorityLevel("4", 200)).toBe("超高权威");
    expect(normalizeAuthorityLevel("超高权威", 350)).toBe("超高权威");
    expect(normalizeAuthorityLevel("2", 5)).toBe("中权威");
    expect(normalizeAuthorityLevel("1", 0)).toBe("社区分享");
    expect(normalizeAuthorityLevel("", 500)).toBe("");
  });
});
