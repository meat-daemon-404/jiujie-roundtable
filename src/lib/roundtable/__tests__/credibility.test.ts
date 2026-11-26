import { describe, expect, it } from "vitest";
import { auditSourceCredibility } from "../credibility";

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
