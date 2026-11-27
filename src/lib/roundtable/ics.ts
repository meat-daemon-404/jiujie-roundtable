import type { DecisionCard } from "./types";

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Generates an RFC-5545 compliant `.ics` calendar reminder for a 7-day decision review.
 * Works natively with Apple Calendar, Google Calendar, Outlook, Feishu, and DingTalk.
 */
export function buildDecisionReviewIcs(
  card: DecisionCard,
  options?: { daysAhead?: number; now?: Date }
): string {
  const daysAhead = options?.daysAhead ?? 7;
  const now = options?.now ?? new Date();

  const start = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  // Schedule at 20:00 local evening time for calm reflection
  start.setHours(20, 0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const isDebate = card.topicKind === "public_debate";

  const descriptionLines: string[] = [
    `议题：${card.dilemmaTitle}`,
    card.leaningShiftSummary
      ? `${isDebate ? "当时观点倾向" : "当时内心倾向"}：${card.leaningShiftSummary}`
      : "",
    card.topFactors.length
      ? `${isDebate ? "核心争议维度" : "核心考量维度"}：${card.topFactors.join(" / ")}`
      : "",
    card.nextStepActions?.length
      ? `${isDebate ? "当时记下的延伸验证清单" : "当时定下的 15 分钟验证行动"}：\n${card.nextStepActions.map((a, i) => `${i + 1}. ${a}`).join("\n")}`
      : "",
    card.resonatedPoints?.length
      ? `${isDebate ? "最打动你的各方代表原话" : "最戳中你的过来人原话"}：\n${card.resonatedPoints.map((r) => `- ${r.speakerName}：${r.excerpt}`).join("\n")}`
      : "",
    `刘看山寄语：${card.hostNote}`,
    isDebate
      ? `观点跟踪复盘提示：${daysAhead} 天过去了，行业进展、新证据和你的判断有变化吗？`
      : `决策复盘提示：${daysAhead} 天过去了，你的想法和现实条件有变化吗？`,
  ].filter(Boolean);

  const summaryTitle = isDebate
    ? `【纠结圆桌 · ${daysAhead}日观点跟踪复盘】${card.dilemmaTitle}`
    : `【纠结圆桌 · ${daysAhead}日复盘】${card.dilemmaTitle}`;
  const alarmDesc = isDebate
    ? `纠结圆桌观点跟踪复盘提醒：${card.dilemmaTitle}`
    : `纠结圆桌决策复盘提醒：${card.dilemmaTitle}`;

  const uid = `jiujie-review-${start.getTime()}@jiujie-roundtable.zhihu`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Jiujie Roundtable//Zhihu Hackathon S3//ZH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatUtcTimestamp(now)}`,
    `DTSTART:${formatUtcTimestamp(start)}`,
    `DTEND:${formatUtcTimestamp(end)}`,
    `SUMMARY:${escapeIcsText(summaryTitle)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join("\n\n"))}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(alarmDesc)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.join("\r\n")}\r\n`;
}
