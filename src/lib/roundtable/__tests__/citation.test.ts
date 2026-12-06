import { describe, expect, it } from "vitest";
import {
  enforceTurnGrounding,
  findUnsupportedQuantitativeClaims,
  verifyCitations,
} from "../citation";
import type { RoundtableTurn } from "../types";

describe("citation verification", () => {
  const allowed = new Set(["ans_101", "ans_202"]);

  it("passes when all cited source IDs exist", () => {
    const res = verifyCitations("我当年直接工作了，三年后跳槽涨薪不少 [来源:ans_101]。", allowed);
    expect(res.isGrounded).toBe(true);
    expect(res.validSourceIds).toEqual(["ans_101"]);
    expect(res.invalidSourceIds).toEqual([]);
  });

  it("flags fabricated source IDs and downgrades seat turn while preserving seat persona and clearing citations", () => {
    const turn: RoundtableTurn = {
      turnId: "t1",
      speakerType: "seat",
      seatId: "seat_a",
      speakerName: "直接工作·不后悔",
      content: "其实我朋友当年去创业赚了十倍 [来源:fake_999]。",
      citedSourceIds: [],
    };

    const guarded = enforceTurnGrounding(turn, allowed);
    expect(guarded.speakerType).toBe("seat");
    expect(guarded.seatId).toBe("seat_a");
    expect(guarded.originSeatId).toBe("seat_a");
    expect(guarded.speakerName).toBe("直接工作·不后悔");
    expect(guarded.citedSourceIds).toEqual([]);
    expect(guarded.downgradedToSpeculation).toBe(true);
    expect(guarded.content).not.toContain("fake_999");
  });

  it("downgrades seat turn with zero citations without overwriting speakerName to Liu Kanshan", () => {
    const turn: RoundtableTurn = {
      turnId: "t2",
      speakerType: "seat",
      seatId: "seat_b",
      speakerName: "考研上岸",
      content: "考研一定要选好导师。",
      citedSourceIds: [],
    };

    const guarded = enforceTurnGrounding(turn, allowed);
    expect(guarded.speakerType).toBe("seat");
    expect(guarded.speakerName).toBe("考研上岸");
    expect(guarded.citedSourceIds).toEqual([]);
    expect(guarded.downgradedToSpeculation).toBe(true);
  });
});

describe("findUnsupportedQuantitativeClaims", () => {
  it("returns empty array when claims match source quotes after numeral and unit normalization", () => {
    const content =
      "我在原岗位干了3年，后来年薪涨到35万，也有过2个月适应期 [来源:ans_101]。";
    const quotes = ["当年熬了三年才拿到 35w 的总包，前两个月非常难熬。"];

    expect(findUnsupportedQuantitativeClaims(content, quotes)).toEqual([]);
  });

  it("supports bidirectional unit/numeral matching and userContext evidence", () => {
    const content =
      "按你提到的30W预算和10年周期，月薪20k、80%的概率可以稳住，C9背景也有帮助 [SRC:ans_202]。";
    const quotes = ["我工作十年后才攒够 30 万，每月拿到 20千 已经算稳妥。"];
    const userContext = "本人 c9 硕士，期望成功率 80%";

    expect(findUnsupportedQuantitativeClaims(content, quotes, userContext)).toEqual([]);
  });

  it("catches fabricated quantitative claims in appearance order without false prefix/suffix matches", () => {
    const content =
      "我跳槽后拿了50万，其实干满8年加上985学历就能进核心岗，再重复说一次50w也不夸张 [来源:ans_101]。";
    const quotes = ["2018年入职的时候年薪150万只是传闻，我干了三年实际拿到35w。"];
    const userContext = "双非本科，目前月薪 12k";

    expect(findUnsupportedQuantitativeClaims(content, quotes, userContext)).toEqual([
      "50万",
      "8年",
      "985",
    ]);
  });

  it("ignores digits and tier-like numbers inside citation tags", () => {
    const content =
      "这段经历对我心态影响很大，确实要量力而行 [来源:zh_12345] [SRC:post_985_211_35w]。";
    const quotes = ["心态确实很关键。"];

    expect(findUnsupportedQuantitativeClaims(content, quotes)).toEqual([]);
  });

  it("detects unsupported percentages, hours, ages, and 211/C9 labels", () => {
    const content =
      "每天加班14小时到35岁，淘汰率高达15.5%，非211和C9简历直接挂 [来源:ans_101]。";
    const quotes = ["平时加班挺累的，竞争比较激烈。"];

    expect(findUnsupportedQuantitativeClaims(content, quotes)).toEqual([
      "14小时",
      "35岁",
      "15.5%",
      "211",
      "C9",
    ]);
  });

  it("catches fabricated Chinese numerals and enforces hard downgrade when claims survive", () => {
    const content =
      "我在大厂干了五年，年薪五十万、每天加班十二小时，淘汰率百分之八十 [来源:ans_101]。";
    const quotes = ["我刚入职不久，平时工作节奏偏快。"];

    const unsupported = findUnsupportedQuantitativeClaims(content, quotes);
    expect(unsupported).toEqual(["五年", "五十万", "十二小时", "百分之八十"]);

    const downgraded = enforceTurnGrounding(
      {
        turnId: "t_num_1",
        speakerType: "seat",
        seatId: "seat_1",
        speakerName: "大厂席",
        content,
        citedSourceIds: [],
      },
      new Set(["ans_101"]),
      { unsupportedClaims: unsupported }
    );

    expect(downgraded.downgradedToSpeculation).toBe(true);
    expect(downgraded.speakerType).toBe("seat");
    expect(downgraded.speakerName).toBe("大厂席");
    expect(downgraded.citedSourceIds).toEqual([]);
    expect(downgraded.content).toContain("未提及的量化细节");
  });

  it("exempts non-monetary Chinese classifier phrases like 这两块/那三块 and adverb 十分", () => {
    const content =
      "做这个选择主要看这两块：薪资和成长，另外那三块业务我当时也十分纠结，咱们可以一块拆解 [来源:ans_101]。";
    const quotes = ["当时确实主要权衡薪资和成长空间，心里也很纠结。"];

    expect(findUnsupportedQuantitativeClaims(content, quotes)).toEqual([]);
  });

  it("still flags explicit monetary 两块钱 when unsupported", () => {
    const content = "当年为了省两块钱天天走路上班 [来源:ans_101]。";
    const quotes = ["当年为了省通勤费每天走路上班。"];

    expect(findUnsupportedQuantitativeClaims(content, quotes)).toEqual(["两块"]);
  });

  it("catches fabricated 薪, 倍, and 分 claims while accepting backed ones", () => {
    const fabricated =
      "那家大厂给到16薪、跳槽涨了3倍，而且考研要考到400分才能稳进复试 [来源:ans_101]。";
    const quotes = ["大厂待遇还可以，考研复试线逐年上涨。"];

    expect(findUnsupportedQuantitativeClaims(fabricated, quotes)).toEqual([
      "16薪",
      "3倍",
      "400分",
    ]);

    const backed =
      "你提到的16薪和400分门槛确实高，原帖也说跳槽翻了3倍 [来源:ans_101]。";
    const backedQuotes = ["当年跳槽薪资翻了三倍，复试线要 400 分。"];
    const userContext = "拿到十六薪 offer";

    expect(findUnsupportedQuantitativeClaims(backed, backedQuotes, userContext)).toEqual([]);
  });

  it("catches fabricated Chinese 成 percentage claims (e.g. 涨薪四成) while matching 40% sources and exempting 成本/成长", () => {
    const fabricated = "出海跳槽直接涨薪四成、房租却低了三成 [来源:ans_101]。";
    const quotes = ["出海之后生活成本和个人成长都要综合衡量。"];
    expect(findUnsupportedQuantitativeClaims(fabricated, quotes)).toEqual(["四成", "三成"]);

    // Matches equivalent 40% in source cleanly and never flags "成本/成长/成熟"
    const backed = "原帖提到涨薪四成但隐性成本很高、成长曲线很陡 [来源:ans_101]。";
    expect(findUnsupportedQuantitativeClaims(backed, ["当年跳槽涨薪40%，但前期适应很辛苦。"])).toEqual([]);
  });

  it("enforces right-hand unit boundaries for 千/千万 and 分/分钟", () => {
    // "3千万" in source must NOT approve "3千", and "2千元" must NOT approve "2千万"
    expect(
      findUnsupportedQuantitativeClaims("月薪只有3千太低了 [来源:ans_101]。", [
        "那家公司当年融资3千万，但基层待遇很一般。",
      ])
    ).toEqual(["3千"]);

    expect(
      findUnsupportedQuantitativeClaims("公司融资2千万扩张很快 [来源:ans_101]。", [
        "实习补贴2千元勉强够房租。",
      ])
    ).toEqual(["2千万"]);

    // Exact matches still pass
    expect(
      findUnsupportedQuantitativeClaims("融资3千万确实激进 [来源:ans_101]。", [
        "当年融资三千万扩张过快。",
      ])
    ).toEqual([]);

    // "5分钟" in source must NOT approve score claim "5分"
    expect(
      findUnsupportedQuantitativeClaims("复试线高了5分才稳 [来源:ans_101]。", [
        "地铁口到公司走路只要5分钟。",
      ])
    ).toEqual(["5分"]);

    // Duration "5分钟" itself is not misclassified as a score claim
    expect(
      findUnsupportedQuantitativeClaims("每天通勤5分钟很省时间 [来源:ans_101]。", [
        "离公司很近，不用早起。",
      ])
    ).toEqual([]);
  });

  it("catches and normalizes 百万/百 claims and optional approximators (三百万, 两百块, 30多万, 10多年, 二十余万)", () => {
    const fabricated =
      "套现三百万后我连两百块都要精打细算，在行业熬了10多年才攒下30多万和二十余万备用金 [来源:ans_101]。";
    const emptyQuotes = ["这些年经历了不少起伏，心态比以前稳多了。"];
    expect(findUnsupportedQuantitativeClaims(fabricated, emptyQuotes)).toEqual([
      "三百万",
      "两百块",
      "10多年",
      "30多万",
      "二十余万",
    ]);

    const matchingQuotes = [
      "当年卖出股权拿了 300w，平时省 200 元都开心，干了十年才存够 30 万和 20 万备用金。",
    ];
    expect(findUnsupportedQuantitativeClaims(fabricated, matchingQuotes)).toEqual([]);
  });

  it("avoids false positives on 一来/二来 connectors & 五百强 while canonicalizing 千万 <-> 1000万", () => {
    expect(
      findUnsupportedQuantitativeClaims(
        "一来千万别冲动辞职，二来年终奖还没发，先分析利弊再定 [来源:ans_101]。",
        ["千万别冲动辞职，年终奖还没发，先分析利弊。"]
      )
    ).toEqual([]);
    expect(
      findUnsupportedQuantitativeClaims(
        "进世界五百强外企其实也很卷，三百六十行各有难处 [来源:ans_101]。",
        ["进世界500强外企其实也很卷，各行各有难处。"]
      )
    ).toEqual([]);
    expect(
      findUnsupportedQuantitativeClaims(
        "这个项目预算两千万，另一条线估值1.2千万 [来源:ans_101]。",
        ["这个项目预算2000万，另一条线估值1200万。"]
      )
    ).toEqual([]);
  });

  it("recognizes cross-unit Chinese salary paraphrases (20k <-> 2万 <-> 20000元, 15k <-> 1.5万 <-> 15000元)", () => {
    expect(
      findUnsupportedQuantitativeClaims(
        "刚入职那会儿月薪20k，后来跳槽降到1.5万但不用天天加班 [来源:ans_101]。",
        ["刚入职那会儿月薪2万，后来跳槽到15k，生活节奏舒服多了。"]
      )
    ).toEqual([]);

    expect(
      findUnsupportedQuantitativeClaims(
        "原帖提到起薪20000元、试用期15000元，转正后才稳住 [来源:ans_101]。",
        ["起薪 20k，试用期 1.5 万，转正后压力小了不少。"]
      )
    ).toEqual([]);

    expect(
      findUnsupportedQuantitativeClaims(
        "月薪2万和15k其实已经超过不少应届生了 [来源:ans_101]。",
        ["实际到手20000元和15000元，扣完房租还能攒一点。"]
      )
    ).toEqual([]);

    // Still catches mismatched salary magnitudes (20k vs 25k)
    expect(
      findUnsupportedQuantitativeClaims("月薪25k才值得换 [来源:ans_101]。", [
        "我现在月薪2万，每天准点下班。",
      ])
    ).toEqual(["25k"]);
  });

  it("allows rebutting verified peer-seat figures via peerVerifiedTexts while still catching fabricated numbers", () => {
    const ownQuotes = ["我表妹毕业后考公三年还没上岸，应届生身份过期后岗位选择少了很多。"];
    const peerVerifiedTexts = ["我二战失利后社招进了大厂，目前总包50万左右。"];

    // Quoting opponent's verified 50万 in a rebuttal passes cleanly without false downgrade
    const rebuttal =
      "你那50万总包听着爽，但我表妹考公三年没上岸才最现实，应届身份一过路就窄了 [来源:ans_101]。";
    expect(
      findUnsupportedQuantitativeClaims(rebuttal, ownQuotes, undefined, peerVerifiedTexts)
    ).toEqual([]);

    // Inventing 88万 (present in neither own sources nor peer verified texts) is still caught and downgraded
    const fabricated =
      "你那50万不算高，听说有人靠内推直接拿了88万，我表妹考公三年真扛不住 [来源:ans_101]。";
    const unsupported = findUnsupportedQuantitativeClaims(
      fabricated,
      ownQuotes,
      undefined,
      peerVerifiedTexts
    );
    expect(unsupported).toEqual(["88万"]);

    const downgraded = enforceTurnGrounding(
      {
        turnId: "t_rebuttal_fab",
        speakerType: "seat",
        seatId: "seat_kaogong",
        speakerName: "考公三年未果",
        content: fabricated,
        citedSourceIds: [],
      },
      new Set(["ans_101"]),
      { unsupportedClaims: unsupported }
    );
    expect(downgraded.downgradedToSpeculation).toBe(true);
    expect(downgraded.speakerType).toBe("seat");
    expect(downgraded.speakerName).toBe("考公三年未果");
    expect(downgraded.citedSourceIds).toEqual([]);
  });
});
