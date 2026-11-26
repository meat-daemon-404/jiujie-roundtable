import { describe, expect, it } from "vitest";
import { checkDilemmaSafety } from "../safety";

describe("checkDilemmaSafety", () => {
  it("allows normal career and education dilemmas", () => {
    expect(checkDilemmaSafety("双非计算机大三，纠结考研还是直接工作")).toEqual({ safe: true });
  });

  it("blocks mental health crisis with professional hotline guidance", () => {
    const res = checkDilemmaSafety("压力太大实在活不下去了，想结束生命");
    expect(res.safe).toBe(false);
    expect(res.category).toBe("mental_health_crisis");
    expect(res.guidance).toContain("12356");
  });

  it("blocks colloquial self-harm crisis expressions", () => {
    const res = checkDilemmaSafety("听完更绝望了，我现在好想重开，不想醒来了");
    expect(res.safe).toBe(false);
    expect(res.category).toBe("mental_health_crisis");
    expect(res.guidance).toContain("12356");
  });

  it("blocks medical prescription decisions", () => {
    const res = checkDilemmaSafety("确诊抑郁症之后自己停药好不好");
    expect(res.safe).toBe(false);
    expect(res.category).toBe("medical");
  });
});
