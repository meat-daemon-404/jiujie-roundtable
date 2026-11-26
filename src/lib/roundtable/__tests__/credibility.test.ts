import { describe, expect, it } from "vitest";
import { auditSourceCredibility, segmentCredibilityExcerpt } from "../credibility";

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
