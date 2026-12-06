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
  mentionedYear?: number;
  isOlderCycle?: boolean;
  notes: string[];
}

export type CredibilityAudit = SourceCredibilityAudit;

const MIN_VALID_YEAR = 2015;
const MAX_VALID_YEAR = 2026;
export const OLDER_CYCLE_MAX_YEAR = 2022;

const AUTHORITY_CODE_TO_LABEL: Record<string, string> = {
  "4": "超高权威",
  "3": "高权威",
  "2": "中权威",
  "1": "社区分享",
};

const KNOWN_AUTHORITY_LABELS = new Set([
  "超高权威",
  "高权威",
  "中权威",
  "社区参考",
  "社区分享",
]);

/**
 * Normalizes and caps a Zhihu source's authorityLevel by real community vote count
 * so low-vote posts can never carry inflated "超高权威" or "高权威" labels:
 * - voteUpCount < 50: cannot be "超高权威" or "高权威" (capped to "中权威" if >= 10, else "社区参考")
 * - voteUpCount < 200: cannot be "超高权威" (capped to "高权威")
 */
export function normalizeAuthorityLevel(
  rawLevel: string | undefined,
  voteUpCount: number
): string {
  const trimmed = (rawLevel ?? "").trim();
  if (!trimmed) return "";
  const canonical =
    AUTHORITY_CODE_TO_LABEL[trimmed] ??
    (KNOWN_AUTHORITY_LABELS.has(trimmed) ? trimmed : trimmed);
  const safeVotes = Number.isFinite(voteUpCount) ? Math.max(0, voteUpCount) : 0;

  if (canonical === "超高权威") {
    if (safeVotes < 50) return safeVotes >= 10 ? "中权威" : "社区参考";
    if (safeVotes < 200) return "高权威";
    return "超高权威";
  }
  if (canonical === "高权威") {
    if (safeVotes < 50) return safeVotes >= 10 ? "中权威" : "社区参考";
    return "高权威";
  }
  return canonical;
}

const YEAR_WITH_SUFFIX_RE =
  /(?<!\d)(20(?:1[5-9]|2[0-6]))\s*(?:年|届|级|秋招|春招|校招|社招|考研|考公|国考|省考|高考|毕业|入职|入学|读研|读博|裸辞|跳槽|辞职|买房|上岸|疫情|上半年|下半年|初|底|夏|冬|春|秋|[-./](?:0?[1-9]|1[0-2])(?!\d))/g;
const YEAR_RANGE_RE = /(?<!\d)(20(?:1[5-9]|2[0-6]))\s*[-~～至到]\s*(20(?:1[5-9]|2[0-6]))(?!\d)/g;
const YEAR_WITH_PREFIX_RE =
  /(?:在|于|从|自|截至|截止|直到|回看|早在)\s*(20(?:1[5-9]|2[0-6]))(?![\d元块万千人赞次条页分秒米斤kKwW%名])/g;

/**
 * Extracts explicit year clues (2015..2026) from a Zhihu post title/excerpt
 * such as "2019年", "2020届", "2021秋招", "2020考研", "2019-06", "2018-2021".
 * Returns the latest valid year mentioned, or undefined if no clear year cue exists.
 */
export function extractMentionedYear(text: string): number | undefined {
  if (!text) return undefined;
  let latest: number | undefined;

  const consider = (raw: string | undefined) => {
    if (!raw) return;
    const y = Number(raw);
    if (Number.isInteger(y) && y >= MIN_VALID_YEAR && y <= MAX_VALID_YEAR) {
      if (latest === undefined || y > latest) latest = y;
    }
  };

  for (const match of text.matchAll(YEAR_WITH_SUFFIX_RE)) {
    consider(match[1]);
  }
  for (const match of text.matchAll(YEAR_RANGE_RE)) {
    consider(match[1]);
    consider(match[2]);
  }
  for (const match of text.matchAll(YEAR_WITH_PREFIX_RE)) {
    consider(match[1]);
  }

  return latest;
}

export const FIRST_PERSON_RE =
  /(我当年|我(?:20\d{2}[年届]?)?(?:毕业|工作|辞职|考研|读博|裸辞|上岸)|我后悔|我庆幸|我放弃了|亲身|过来人|后来我|我自己|我花了|三年后|五年后|两年后|我当时|我选了|我目前)/;
const CONCRETE_DATA_RE =
  /(\d+\s*(?:万|千|块|元|k|K|年|个月|岁|%|小时|点|倍|offer|Offer)|985|211|双非|大厂|国企|研一|研二|大三|大四)/;
const HEDGED_RE =
  /(可能|也许|取决于|看个人|因人而异|不一定|对我来说|个人经历|仅供参考|前提是|分情况|至少|如果)/g;
const ABSOLUTE_RE =
  /((?<!不|非|未|未必)绝对|(?<!不|非|未|未必)一定(?!程度|比例|范围|风险|阶段|时间|基础|帮助|空间|影响|意义|作用)|必然|千万别|肯定会|毫无意义|彻底废了|永远|百分之百|100%|只能|唯一出路)/g;
const EMOTIONAL_PUNCT_RE = /[！!]{1,}|[？?]{2,}/g;

export interface CredibilitySegment {
  text: string;
  kind: "plain" | "first_person" | "data" | "hedge" | "absolute";
}

type HighlightKind = Exclude<CredibilitySegment["kind"], "plain">;

interface MatchCandidate {
  start: number;
  end: number;
  kind: HighlightKind;
  priority: number;
}

const SEGMENT_RULES: ReadonlyArray<{
  kind: HighlightKind;
  pattern: RegExp;
  priority: number;
}> = [
  { kind: "absolute", pattern: ABSOLUTE_RE, priority: 4 },
  { kind: "first_person", pattern: FIRST_PERSON_RE, priority: 3 },
  { kind: "hedge", pattern: HEDGED_RE, priority: 2 },
  { kind: "data", pattern: CONCRETE_DATA_RE, priority: 1 },
];

/**
 * Deterministic tokenizer that splits a Zhihu source excerpt into non-overlapping
 * segments using the exact same objective linguistic rules as auditSourceCredibility.
 * Always reconstructs the original text verbatim: segments.map(s => s.text).join("") === text.
 */
export function segmentCredibilityExcerpt(text: string): CredibilitySegment[] {
  if (text.length === 0) return [];

  const candidates: MatchCandidate[] = [];

  for (const rule of SEGMENT_RULES) {
    const flags = rule.pattern.flags.includes("g")
      ? rule.pattern.flags
      : `${rule.pattern.flags}g`;
    const regex = new RegExp(rule.pattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      candidates.push({
        start: match.index,
        end: match.index + match[0].length,
        kind: rule.kind,
        priority: rule.priority,
      });
    }
  }

  if (candidates.length === 0) {
    return [{ text, kind: "plain" }];
  }

  // Earliest start first; longer span wins ties; higher priority wins identical spans
  candidates.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return b.priority - a.priority;
  });

  const segments: CredibilitySegment[] = [];
  let cursor = 0;

  for (const cand of candidates) {
    if (cand.start < cursor) continue;
    if (cand.start > cursor) {
      segments.push({ text: text.slice(cursor, cand.start), kind: "plain" });
    }
    segments.push({ text: text.slice(cand.start, cand.end), kind: cand.kind });
    cursor = cand.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), kind: "plain" });
  }

  return segments;
}

/**
 * Deterministic, zero-LLM objective credibility check on a Zhihu source excerpt.
 * Counts verifiable linguistic cues so users can tell calm first-hand accounts
 * apart from absolute or purely emotional takes.
 */
export function auditSourceCredibility(text: string): SourceCredibilityAudit {
  const normalized = text.trim();
  const segments = segmentCredibilityExcerpt(normalized);
  const isFirstPerson = FIRST_PERSON_RE.test(normalized);
  const hasConcreteData = CONCRETE_DATA_RE.test(normalized);
  const hedgedCount = segments.filter((s) => s.kind === "hedge").length;
  const absoluteCount = segments.filter((s) => s.kind === "absolute").length;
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

  const mentionedYear = extractMentionedYear(normalized);
  const isOlderCycle = mentionedYear !== undefined ? mentionedYear <= OLDER_CYCLE_MAX_YEAR : false;
  const notes: string[] = [];
  if (isOlderCycle && mentionedYear !== undefined) {
    notes.push(`文中提及 ${mentionedYear} 年经历，请注意结合当前最新行情对照看`);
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
    ...(mentionedYear !== undefined ? { mentionedYear } : {}),
    isOlderCycle,
    notes,
  };
}
