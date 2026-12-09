import type { DecisionCard, DilemmaBreakdown } from "./types";
import type { RoundtableStageKey } from "./roundtable-reducer";

/**
 * Copies text to the system clipboard with a clean hidden-textarea fallback
 * for restricted webviews or non-HTTPS local preview origins.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea selection
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.readOnly = true;
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.width = "1px";
    area.style.height = "1px";
    area.style.opacity = "0";
    area.style.fontSize = "16px";
    area.style.pointerEvents = "none";
    document.body.appendChild(area);
    area.focus({ preventScroll: true });
    area.select();
    try {
      area.setSelectionRange(0, text.length);
    } catch {
      // Ignore selection range errors on unsupported webviews
    }
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Builds a reproducible roundtable deep-link URL for sharing on Zhihu Ideas / WeChat.
 * Archived cards (stage === "card" with cleared breakdown/starterId) always link to their own title.
 */
export function buildShareDeepLink(params: {
  origin: string;
  stage: RoundtableStageKey;
  selectedStarterId?: string;
  breakdown: DilemmaBreakdown | null;
  card: DecisionCard | null;
}): string | undefined {
  const { origin, stage, selectedStarterId, breakdown, card } = params;
  if (!origin) return undefined;
  try {
    const shareUrl = new URL(origin);
    if (stage === "card" && card && !breakdown && !selectedStarterId) {
      shareUrl.searchParams.set("q", card.dilemmaTitle);
      return shareUrl.toString();
    }
    if (selectedStarterId) {
      shareUrl.searchParams.set("starter", selectedStarterId);
      return shareUrl.toString();
    }
    if (breakdown?.sourceQuestionUrl) {
      shareUrl.searchParams.set("q", breakdown.sourceQuestionUrl);
      return shareUrl.toString();
    }
    const topic = card?.dilemmaTitle || breakdown?.summary;
    if (topic) {
      shareUrl.searchParams.set("q", topic);
      return shareUrl.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
