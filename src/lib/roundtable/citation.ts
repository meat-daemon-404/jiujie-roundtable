import type { RoundtableTurn } from "./types";

const CITATION_REGEX = /\[(?:来源|SRC):([A-Za-z0-9_-]+)\]/g;

export interface CitationVerificationResult {
  validSourceIds: string[];
  invalidSourceIds: string[];
  isGrounded: boolean;
}

/**
 * Extracts `[来源:ID]` / `[SRC:ID]` markers from a generated turn and verifies
 * every referenced source ID actually exists in the seat's retrieved Zhihu sources.
 */
export function verifyCitations(
  content: string,
  allowedSourceIds: ReadonlySet<string>
): CitationVerificationResult {
  const valid = new Set<string>();
  const invalid = new Set<string>();

  for (const match of content.matchAll(CITATION_REGEX)) {
    const id = match[1];
    if (allowedSourceIds.has(id)) {
      valid.add(id);
    } else {
      invalid.add(id);
    }
  }

  return {
    validSourceIds: [...valid],
    invalidSourceIds: [...invalid],
    isGrounded: valid.size > 0 && invalid.size === 0,
  };
}

/**
 * Enforces the project's anti-fabrication rule:
 * - Seat utterances with invalid or missing citations are downgraded to host speculation.
 */
export function enforceTurnGrounding(
  turn: RoundtableTurn,
  allowedSourceIds: ReadonlySet<string>
): RoundtableTurn {
  if (turn.speakerType !== "seat") {
    return turn;
  }

  const check = verifyCitations(turn.content, allowedSourceIds);
  if (check.isGrounded) {
    return {
      ...turn,
      citedSourceIds: check.validSourceIds,
      downgradedToSpeculation: false,
    };
  }

  const cleanedContent = turn.content.replace(CITATION_REGEX, "").trim();
  return {
    ...turn,
    speakerType: "host",
    seatId: undefined,
    speakerName: "刘看山（补充提示）",
    content: `（注：以下内容未匹配到对应知乎原帖出处，仅供参考）${cleanedContent}`,
    citedSourceIds: check.validSourceIds,
    downgradedToSpeculation: true,
  };
}
