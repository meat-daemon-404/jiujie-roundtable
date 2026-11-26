import { describe, expect, it } from "vitest";
import { buildDecisionReviewIcs } from "../ics";
import type { DecisionCard } from "../types";

describe("buildDecisionReviewIcs", () => {
  it("generates a valid RFC-5545 ICS calendar event with alarm and escaped fields", () => {
    const sampleCard: DecisionCard = {
      dilemmaTitle: "大厂高薪加班 vs 国企稳定",
      topFactors: ["薪资", "健康,精力"],
      optionFits: [{ option: "去大厂", bestFor: "能扛高压的人" }],
      commonPitfalls: ["忽略健康透支"],
      nextStepActions: ["今晚联系一位目标部门前辈聊15分钟", "算清两年储蓄底线"],
      hostNote: "把选择权握在自己手里;不焦虑。",
      leaningShiftSummary: "从 50% 移动到 65%",
      sources: [],
      generatedAt: "2026-11-26T00:00:00.000Z",
    };

    const ics = buildDecisionReviewIcs(sampleCard, {
      daysAhead: 7,
      now: new Date("2026-11-26T00:00:00.000Z"),
    });

    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("BEGIN:VALARM\r\n");
    expect(ics).toContain("SUMMARY:【纠结圆桌 · 7日复盘】大厂高薪加班 vs 国企稳定");
    expect(ics).toContain("今晚联系一位目标部门前辈聊15分钟");
    expect(ics).toContain("健康\\,精力");
    expect(ics).toContain("把选择权握在自己手里\\;不焦虑。");
    expect(ics).toContain("END:VCALENDAR\r\n");
  });
});
