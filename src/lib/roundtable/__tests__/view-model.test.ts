import { describe, expect, it } from "vitest";
import { buildListeningMirror } from "../bias-mirror";
import { buildShareDeepLink } from "../clipboard";
import { sampleLeaningMilestones } from "../leaning";
import {
  deriveActiveQuote,
  deriveKanshanMood,
  derivePromptChips,
  deriveSpokenSeatIds,
} from "../roundtable-view-model";
import { FALLBACK_PRESET } from "./fixtures";

describe("roundtable-view-model, clipboard deep links & leaning sampling", () => {
  it("buildShareDeepLink isolates archived cards from stale starter/breakdown state", () => {
    const archiveLink = buildShareDeepLink({
      origin: "https://jiujie.example.com",
      stage: "card",
      selectedStarterId: undefined,
      breakdown: null,
      card: {
        dilemmaTitle: "大厂还是国企",
        topFactors: ["薪资"],
        optionFits: [],
        commonPitfalls: [],
        hostNote: "收尾",
        sources: [],
        generatedAt: "2026-12-01T00:00:00.000Z",
      },
    });
    expect(archiveLink).toBe("https://jiujie.example.com/?q=%E5%A4%A7%E5%8E%82%E8%BF%98%E6%98%AF%E5%9B%BD%E4%BC%81");

    const starterLink = buildShareDeepLink({
      origin: "https://jiujie.example.com",
      stage: "roundtable",
      selectedStarterId: "ky-vs-work",
      breakdown: FALLBACK_PRESET.breakdown,
      card: null,
    });
    expect(starterLink).toBe("https://jiujie.example.com/?starter=ky-vs-work");
  });

  it("sampleLeaningMilestones keeps <=5 points intact and evenly samples longer trajectories to 5", () => {
    const short = [
      { label: "开桌前", value: 50 },
      { label: "散会", value: 70 },
    ];
    expect(sampleLeaningMilestones(short)).toEqual(short);

    const long = Array.from({ length: 9 }, (_, i) => ({ label: `R${i}`, value: i * 10 }));
    const sampled = sampleLeaningMilestones(long);
    expect(sampled).toHaveLength(5);
    expect(sampled[0]).toEqual({ label: "R0", value: 0 });
    expect(sampled[4]).toEqual({ label: "R8", value: 80 });
  });

  it("derives topic-appropriate prompt chips, mood, spoken seats, and stripped active quote", () => {
    const debateChips = derivePromptChips({
      ...FALLBACK_PRESET.breakdown,
      topicKind: "public_debate",
    });
    expect(debateChips[0]).toContain("分歧焦点");

    expect(
      deriveKanshanMood({
        loadingText: "分析中",
        isConvening: false,
        streamingTurnId: null,
        speakingSeatId: null,
        stage: "input",
      })
    ).toBe("laptop");

    expect(
      deriveKanshanMood({
        loadingText: null,
        isConvening: false,
        streamingTurnId: null,
        speakingSeatId: null,
        stage: "card",
        isCardDrafting: true,
      })
    ).toBe("dribble");

    const spoken = deriveSpokenSeatIds(
      [
        {
          turnId: "t1",
          speakerType: "seat",
          seatId: "seat_1",
          speakerName: "席位1",
          content: "经历内容 [来源:zh_1]",
          citedSourceIds: ["zh_1"],
        },
        {
          turnId: "t2",
          speakerType: "seat",
          seatId: "seat_2",
          speakerName: "席位2",
          content: "正在流式吐字",
          citedSourceIds: [],
        },
        {
          turnId: "t3",
          speakerType: "host",
          originSeatId: "seat_3",
          speakerName: "刘看山（圆桌主持）",
          content: "这位席位原帖未涉及该变数，诚实说明经历边界。",
          citedSourceIds: [],
          downgradedToSpeculation: true,
        },
      ],
      "t2"
    );
    expect(Array.from(spoken)).toEqual(["seat_1", "seat_3"]);

    const mirror = buildListeningMirror({
      seats: FALLBACK_PRESET.seats.slice(0, 3),
      turns: [
        {
          turnId: "m1",
          speakerType: "seat",
          seatId: FALLBACK_PRESET.seats[0].seatId,
          speakerName: FALLBACK_PRESET.seats[0].label,
          content: "亲历分享",
          citedSourceIds: [],
        },
        {
          turnId: "m2",
          speakerType: "host",
          originSeatId: FALLBACK_PRESET.seats[1].seatId,
          speakerName: "刘看山（圆桌主持）",
          content: "原帖未遇此变数",
          citedSourceIds: [],
          downgradedToSpeculation: true,
        },
      ],
      resonatedMap: {},
    });
    expect(mirror.spokenCount).toBe(2);
    expect(
      deriveActiveQuote([
        {
          turnId: "t1",
          speakerType: "seat",
          seatId: "seat_1",
          speakerName: "席位1",
          content: "亲历分享内容 [来源:zh_1]",
          citedSourceIds: ["zh_1"],
        },
      ])
    ).toBe("亲历分享内容");
  });
});
