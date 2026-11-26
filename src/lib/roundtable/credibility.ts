export interface SourceCredibilityAudit {
  isFirstPerson: boolean;
  hasConcreteData: boolean;
  hedgedCount: number;
  absoluteCount: number;
  emotionalPunctCount: number;
  toneLabel: "冷静克制" | "有情绪但带经历" | "情绪较强";
  toneLabelEn: "Calm & Measured" | "Passionate w/ Experience" | "High Emotion";
  verdict: "亲历扎实" | "亲历参考 · 留意前提" | "观点型 · 建议核对";
  verdictEn: "Solid First-Hand" | "First-Hand · Check Context" | "Opinion · Verify Facts";
}

const FIRST_PERSON_RE =
  /(我当年|我毕业|我工作|我辞职|我考研|我读博|我裸辞|我上岸|亲身|过来人|后来我|我自己|我花了|三年后|五年后|两年后|我当时|我选了|我目前)/;
const CONCRETE_DATA_RE =
  /(\d+\s*(?:万|千|块|元|k|K|年|个月|岁|%|小时|点|倍|offer|Offer)|985|211|双非|大厂|国企|研一|研二|大三|大四)/;
const HEDGED_RE =
  /(可能|也许|取决于|看个人|因人而异|不一定|对我来说|个人经历|仅供参考|前提是|分情况|至少|如果)/g;
const ABSOLUTE_RE =
  /(绝对|一定|必然|千万别|肯定会|毫无意义|彻底废了|永远|百分之百|100%|只能|唯一出路)/g;
const EMOTIONAL_PUNCT_RE = /[！!？?]{1,}/g;

/**
 * Deterministic, zero-LLM objective credibility check on a Zhihu source excerpt.
 * Counts verifiable linguistic cues so users can tell calm first-hand accounts
 * apart from absolute or purely emotional takes.
 */
export function auditSourceCredibility(text: string): SourceCredibilityAudit {
  const normalized = text.trim();
  const isFirstPerson = FIRST_PERSON_RE.test(normalized);
  const hasConcreteData = CONCRETE_DATA_RE.test(normalized);
  const hedgedCount = normalized.match(HEDGED_RE)?.length ?? 0;
  const absoluteCount = normalized.match(ABSOLUTE_RE)?.length ?? 0;
  const emotionalPunctCount = normalized.match(EMOTIONAL_PUNCT_RE)?.length ?? 0;

  let toneLabel: SourceCredibilityAudit["toneLabel"] = "冷静克制";
  let toneLabelEn: SourceCredibilityAudit["toneLabelEn"] = "Calm & Measured";
  if (emotionalPunctCount >= 3 || absoluteCount >= 2) {
    if (isFirstPerson && hasConcreteData) {
      toneLabel = "有情绪但带经历";
      toneLabelEn = "Passionate w/ Experience";
    } else {
      toneLabel = "情绪较强";
      toneLabelEn = "High Emotion";
    }
  }

  let verdict: SourceCredibilityAudit["verdict"] = "观点型 · 建议核对";
  let verdictEn: SourceCredibilityAudit["verdictEn"] = "Opinion · Verify Facts";
  if (isFirstPerson && hasConcreteData && absoluteCount <= 1) {
    verdict = "亲历扎实";
    verdictEn = "Solid First-Hand";
  } else if (isFirstPerson || hasConcreteData) {
    verdict = "亲历参考 · 留意前提";
    verdictEn = "First-Hand · Check Context";
  }

  return {
    isFirstPerson,
    hasConcreteData,
    hedgedCount,
    absoluteCount,
    emotionalPunctCount,
    toneLabel,
    toneLabelEn,
    verdict,
    verdictEn,
  };
}
