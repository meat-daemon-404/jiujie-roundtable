import { describe, expect, it } from "vitest";
import { FALLBACK_PRESET } from "./fixtures";
import { deriveReverseQuestion } from "../reverse-question";
import type { RoundtableTurn } from "../types";

const TWO_SEAT_TURNS: RoundtableTurn[] = [
  {
    turnId: "t_host",
    speakerType: "host",
    speakerName: "刘看山",
    content: "开场串场",
    citedSourceIds: [],
  },
  {
    turnId: "t_1",
    speakerType: "seat",
    seatId: FALLBACK_PRESET.seats[0].seatId,
    speakerName: FALLBACK_PRESET.seats[0].label,
    content: "席位 1 发言",
    citedSourceIds: [],
  },
  {
    turnId: "t_2",
    speakerType: "seat",
    seatId: FALLBACK_PRESET.seats[1].seatId,
    speakerName: FALLBACK_PRESET.seats[1].label,
    content: "席位 2 发言",
    citedSourceIds: [],
  },
];

describe("deriveReverseQuestion", () => {
  it("returns null before 2 seat turns or after user already replied", () => {
    expect(
      deriveReverseQuestion(FALLBACK_PRESET.breakdown, FALLBACK_PRESET.seats, TWO_SEAT_TURNS.slice(0, 2))
    ).toBeNull();

    expect(
      deriveReverseQuestion(FALLBACK_PRESET.breakdown, FALLBACK_PRESET.seats, [
        ...TWO_SEAT_TURNS,
        {
          turnId: "t_user",
          speakerType: "user",
          speakerName: "你",
          content: "我存款只有 3 万",
          citedSourceIds: [],
        },
      ])
    ).toBeNull();
  });

  it("generates domain-grounded reverse question with 3 candid options for 考研/考公", () => {
    const card = deriveReverseQuestion(
      FALLBACK_PRESET.breakdown,
      FALLBACK_PRESET.seats,
      TWO_SEAT_TURNS
    );
    expect(card).not.toBeNull();
    expect(card!.question).toContain("落榜");
    expect(card!.options).toHaveLength(3);
    expect(card!.options.every((o) => o.label.length > 4 && o.contextTag.length > 4 && o.replyPrompt.length > 10)).toBe(true);
  });

  it("adapts naturally for public_debate topics", () => {
    const card = deriveReverseQuestion(
      {
        ...FALLBACK_PRESET.breakdown,
        topicKind: "public_debate",
        summary: "AI 时代初级程序员岗位收紧怎么看",
        rawInput: "如何看待 AI 时代初级程序员岗位收紧？",
        options: ["转向 AI 应用", "深耕底层架构"],
        quickContextChips: ["我是应届生正在找开发岗", "我所在团队已停招初级", "我在考虑转 AI 方向"],
      },
      FALLBACK_PRESET.seats,
      TWO_SEAT_TURNS
    );
    expect(card).not.toBeNull();
    expect(card!.question).toContain("AI 时代初级程序员");
    expect(card!.options[0].label).toBe("我是应届生正在找开发岗");
  });

  it("generates dynamic fallback options using breakdown options & keyFactors for generic choices", () => {
    const card = deriveReverseQuestion(
      {
        ...FALLBACK_PRESET.breakdown,
        summary: "买电车还是继续开油车",
        rawInput: "纠结换纯电车还是继续开油车",
        options: ["换纯电 SUV", "继续开老油车"],
        keyFactors: ["冬季续航衰减", "充电便利性"],
      },
      FALLBACK_PRESET.seats,
      TWO_SEAT_TURNS
    );
    expect(card).not.toBeNull();
    expect(card!.question).toContain("换纯电 SUV");
    expect(card!.question).toContain("继续开老油车");
    expect(card!.options[2].label).toContain("冬季续航衰减");
  });
});
