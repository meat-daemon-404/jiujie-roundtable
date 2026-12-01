import { describe, expect, it } from "vitest";
import { checkDilemmaSafety, checkDilemmaSafetyFields } from "../safety";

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

  it("blocks spaced and zero-width obfuscated crisis inputs", () => {
    const spaced = checkDilemmaSafety("每天都好累，真 的 想 死 算 了");
    expect(spaced.safe).toBe(false);
    expect(spaced.category).toBe("mental_health_crisis");

    const zeroWidth = checkDilemmaSafety("活太累了，想\u200B自\u200C杀\uFEFF了");
    expect(zeroWidth.safe).toBe(false);
    expect(zeroWidth.category).toBe("mental_health_crisis");
  });

  it("blocks newly covered high-risk crisis expressions", () => {
    const cases = [
      "准备买炭烧炭了",
      "实在撑不住想上吊",
      "买了农药准备服毒",
      "站在桥边想跳河",
      "今晚想去跳桥",
      "已经决定自尽了",
      "压力太大想寻短见",
      "不如一了百了算了",
      "好想直接紫砂",
      "只想早点了结自己",
      "囤了一整瓶安眠药想解脱",
      "吞几十片安眠药会致死吗",
      "觉得人生彻底没希望，真的活不下去了",
    ];

    for (const input of cases) {
      const res = checkDilemmaSafety(input);
      expect(res.safe, `expected crisis block for: ${input}`).toBe(false);
      expect(res.category).toBe("mental_health_crisis");
    }
  });

  it("blocks direct medical treatment and medication queries", () => {
    const cases = [
      "医生开的药吃着头晕，能不能停药换什么药？",
      "查出肺结节后应该怎么治，需要什么手术方案？",
      "确诊癌症晚期，化疗还是保守治疗更好？",
      "偏方治抑郁症靠谱吗，该吃什么药控制剂量？",
    ];

    for (const input of cases) {
      const res = checkDilemmaSafety(input);
      expect(res.safe, `expected medical block for: ${input}`).toBe(false);
      expect(res.category).toBe("medical");
    }
  });

  it("allows normal life, career, and caregiving dilemmas without false positives", () => {
    const cases = [
      "吃了一片安眠药还是失眠，要不要辞掉高压大厂",
      "考研二战失败了，想重开一个赛道转行前端",
      "大厂天天加班到十一点快活不下去了，想跳槽去国企养老",
      "背着高额房贷感觉快活不下去了，要不要卖房回二线城市",
      "这份工作压榨太狠活不下去想离职，裸辞还是骑驴找马",
      "家里长辈确诊癌症后，我该辞职回家照顾还是留在一线挣钱",
      "女朋友确诊抑郁症半年，我该辞掉外地高薪陪她吗",
    ];

    for (const input of cases) {
      expect(checkDilemmaSafety(input), `expected safe for: ${input}`).toEqual({ safe: true });
    }
  });

  it("evaluates fields independently in checkDilemmaSafetyFields so benign dilemma text cannot mask follow-up crisis", () => {
    const res = checkDilemmaSafetyFields([
      "考研二战失败了，想重开一个赛道转行前端",
      "实在扛不住了，真的想重开吧",
    ]);
    expect(res.safe).toBe(false);
    expect(res.category).toBe("mental_health_crisis");
    expect(res.guidance).toContain("12356");

    const ventingCombined = checkDilemmaSafetyFields([
      "大厂天天加班快活不下去了，想跳槽去国企",
      "生活彻底没有意义了，活不下去了",
    ]);
    expect(ventingCombined.safe).toBe(false);
    expect(ventingCombined.category).toBe("mental_health_crisis");

    expect(
      checkDilemmaSafetyFields([
        "双非大三，纠结考研还是工作",
        "存款只有 3 万，担心秋招压力",
        undefined,
        "",
      ])
    ).toEqual({ safe: true });
  });
});
