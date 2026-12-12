import { describe, expect, it, vi } from "vitest";
import { buildDecisionReviewIcs, foldIcsLine } from "../ics";
import type { DecisionCard } from "../types";

describe("buildDecisionReviewIcs", () => {
  it("generates a valid RFC-5545 ICS calendar event with <=75-octet UTF-8 folding, alarm, and escaped fields", () => {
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

    // Every physical line must respect RFC 5545 Section 3.1 (<= 75 UTF-8 octets)
    const encoder = new TextEncoder();
    const physicalLines = ics.split("\r\n").filter((l) => l.length > 0);
    for (const line of physicalLines) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }

    // Unfolded content must preserve all escaped Chinese fields intact without broken surrogates
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("BEGIN:VCALENDAR\r\n");
    expect(unfolded).toContain("BEGIN:VEVENT\r\n");
    expect(unfolded).toContain("BEGIN:VALARM\r\n");
    expect(unfolded).toContain("SUMMARY:【纠结圆桌 · 7日复盘】大厂高薪加班 vs 国企稳定");
    expect(unfolded).toContain("今晚联系一位目标部门前辈聊15分钟");
    expect(unfolded).toContain("健康\\,精力");
    expect(unfolded).toContain("把选择权握在自己手里\\;不焦虑。");
    expect(unfolded).toContain("END:VCALENDAR\r\n");
  });

  it.each([
    // Nuuk skips 23:00–23:59 on March 28, but 20:00 still exists that evening.
    ["America/Nuuk", "2026-03-21T23:30:00", "20260328T220000Z", "20260328T223000Z"],
    ["America/New_York", "2026-03-01T12:00:00", "20260309T000000Z", "20260309T003000Z"],
    ["America/New_York", "2026-10-25T12:00:00", "20261102T010000Z", "20261102T013000Z"],
    ["Asia/Shanghai", "2026-12-25T00:10:00", "20270101T120000Z", "20270101T123000Z"],
  ])("keeps the 20:00 review seven local days ahead in %s (%s)", (tz, localTime, start, end) => {
    vi.stubEnv("TZ", tz);
    try {
      const now = new Date(localTime);
      const card: DecisionCard = {
        dilemmaTitle: "复盘",
        topFactors: [],
        optionFits: [],
        commonPitfalls: [],
        hostNote: "",
        sources: [],
        generatedAt: now.toISOString(),
      };
      const ics = buildDecisionReviewIcs(card, { now });
      expect(ics).toContain(`DTSTART:${start}\r\n`);
      expect(ics).toContain(`DTEND:${end}\r\n`);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("foldIcsLine never splits multi-byte CJK characters or emoji", () => {
    const longLine = `SUMMARY:${"考研工作平衡🎯".repeat(12)}`;
    const folded = foldIcsLine(longLine);
    const encoder = new TextEncoder();
    for (const part of folded.split("\r\n")) {
      expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(longLine);
  });

  it("generates distinct deterministic UIDs for different cards exported at the same time and escapes standalone CR", () => {
    const now = new Date("2026-11-26T00:00:00.000Z");
    const baseCard: DecisionCard = {
      dilemmaTitle: "大厂高薪加班 vs 国企稳定",
      topFactors: ["薪资", "健康"],
      optionFits: [{ option: "去大厂", bestFor: "能扛高压的人" }],
      commonPitfalls: ["忽略健康透支"],
      hostNote: "第一行\r第二行",
      sources: [],
      generatedAt: "2026-11-26T00:00:00.000Z",
    };
    const otherCard: DecisionCard = {
      ...baseCard,
      dilemmaTitle: "脱产考研 vs 直接就业",
    };

    const icsA1 = buildDecisionReviewIcs(baseCard, { daysAhead: 7, now });
    const icsA2 = buildDecisionReviewIcs(baseCard, { daysAhead: 7, now });
    const icsB = buildDecisionReviewIcs(otherCard, { daysAhead: 7, now });

    const extractUid = (ics: string) =>
      ics.replace(/\r\n /g, "").match(/^UID:(.+)$/m)?.[1] ?? "";

    const uidA1 = extractUid(icsA1);
    const uidA2 = extractUid(icsA2);
    const uidB = extractUid(icsB);

    expect(uidA1).toMatch(/^jiujie-review-\d+-[0-9a-f]{8}@jiujie-roundtable\.zhihu$/);
    expect(uidB).toMatch(/^jiujie-review-\d+-[0-9a-f]{8}@jiujie-roundtable\.zhihu$/);
    expect(uidA1).toBe(uidA2);
    expect(uidA1).not.toBe(uidB);

    // Standalone CR must be escaped as literal \n rather than breaking ICS line structure
    const unfoldedA = icsA1.replace(/\r\n /g, "");
    expect(unfoldedA).toContain("第一行\\n第二行");
    expect(icsA1.replace(/\r\n/g, "")).not.toContain("\r");
  });
});
