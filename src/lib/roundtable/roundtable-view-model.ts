import type { KanshanMood } from "@/components/KanshanHost";
import { CITATION_SPLIT } from "./constants";
import type { RoundtableStageKey } from "./roundtable-reducer";
import type { DilemmaBreakdown, RoundtableTurn } from "./types";

export function deriveSpokenSeatIds(
  turns: readonly RoundtableTurn[],
  streamingTurnId: string | null
): Set<string> {
  const ids = new Set<string>();
  for (const item of turns) {
    const sid = item.seatId ?? item.originSeatId;
    if (sid && item.turnId !== streamingTurnId) {
      ids.add(sid);
    }
  }
  return ids;
}

export function derivePromptChips(breakdown: DilemmaBreakdown | null): string[] {
  if (!breakdown) {
    return [
      "你当时最难熬的瞬间是什么？",
      "如果重来一次，你会怎么调整选择？",
      "普通人最容易忽略什么隐性代价？",
    ];
  }
  const opt0 = breakdown.options[0] || "第一条路";
  const opt1 = breakdown.options[1] || "另一条路";
  const factor0 = breakdown.keyFactors[0] || "长期成本";
  if (breakdown.topicKind === "public_debate") {
    return [
      `支持「${opt0}」与质疑「${opt1}」的真正分歧焦点在哪？`,
      `关于「${factor0}」，一线从业者最容易忽略什么前提？`,
      "把时间拉长到三年后，哪种判断更可能被现实证伪？",
    ];
  }
  return [
    `先走「${opt0}」再转「${opt1}」，现实可行吗？`,
    `关于「${factor0}」，最容易忽略什么隐性代价？`,
    "如果时光倒流，你会给自己设什么止损线？",
  ];
}

export function deriveKanshanMood(params: {
  loadingText: string | null;
  isConvening: boolean;
  streamingTurnId: string | null;
  speakingSeatId: string | null;
  stage: RoundtableStageKey;
  isCardDrafting?: boolean;
}): KanshanMood {
  const { loadingText, isConvening, streamingTurnId, speakingSeatId, stage, isCardDrafting } =
    params;
  if (isCardDrafting) return "dribble";
  if (loadingText || isConvening) return "laptop";
  if (streamingTurnId) return speakingSeatId ? "idle" : "sway";
  if (stage === "input") return "wave";
  if (stage === "breakdown") return "idle";
  if (stage === "card") return "dribble";
  return "sway";
}

export function deriveActiveQuote(turns: readonly RoundtableTurn[]): string | undefined {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const content = turns[i]?.content;
    if (content && content.trim().length > 0) {
      const stripped = content.replace(CITATION_SPLIT, "").trim();
      return stripped.length > 48 ? `${stripped.slice(0, 48)}…` : stripped;
    }
  }
  return undefined;
}
