import { describe, expect, it } from "vitest";
import { enforceTurnGrounding, verifyCitations } from "../citation";
import type { RoundtableTurn } from "../types";

describe("citation verification", () => {
  const allowed = new Set(["ans_101", "ans_202"]);

  it("passes when all cited source IDs exist", () => {
    const res = verifyCitations("我当年直接工作了，三年后跳槽涨薪不少 [来源:ans_101]。", allowed);
    expect(res.isGrounded).toBe(true);
    expect(res.validSourceIds).toEqual(["ans_101"]);
    expect(res.invalidSourceIds).toEqual([]);
  });

  it("flags fabricated source IDs and downgrades seat turn to host speculation", () => {
    const turn: RoundtableTurn = {
      turnId: "t1",
      speakerType: "seat",
      seatId: "seat_a",
      speakerName: "直接工作·不后悔",
      content: "其实我朋友当年去创业赚了十倍 [来源:fake_999]。",
      citedSourceIds: [],
    };

    const guarded = enforceTurnGrounding(turn, allowed);
    expect(guarded.speakerType).toBe("host");
    expect(guarded.downgradedToSpeculation).toBe(true);
    expect(guarded.content).not.toContain("fake_999");
  });

  it("downgrades seat turn with zero citations", () => {
    const turn: RoundtableTurn = {
      turnId: "t2",
      speakerType: "seat",
      seatId: "seat_b",
      speakerName: "考研上岸",
      content: "考研一定要选好导师。",
      citedSourceIds: [],
    };

    const guarded = enforceTurnGrounding(turn, allowed);
    expect(guarded.speakerType).toBe("host");
    expect(guarded.downgradedToSpeculation).toBe(true);
  });
});
