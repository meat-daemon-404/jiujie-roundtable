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
 * - Seat utterances with invalid/missing citations OR surviving unsupported quantitative claims
 *   are downgraded to unverified seat speculation (`downgradedToSpeculation: true`, `citedSourceIds: []`)
 *   while preserving the seat's real `speakerName` and `speakerType: "seat"` so first-person text
 *   is never misattributed to Liu Kanshan.
 */
export function enforceTurnGrounding(
  turn: RoundtableTurn,
  allowedSourceIds: ReadonlySet<string>,
  options?: { unsupportedClaims?: string[] }
): RoundtableTurn {
  if (turn.speakerType !== "seat") {
    return turn;
  }

  const check = verifyCitations(turn.content, allowedSourceIds);
  const survivingUnsupported = options?.unsupportedClaims ?? [];
  if (check.isGrounded && survivingUnsupported.length === 0) {
    return {
      ...turn,
      citedSourceIds: check.validSourceIds,
      downgradedToSpeculation: false,
    };
  }

  const cleanedContent = turn.content.replace(CITATION_REGEX, "").trim();
  const reasonPrefix =
    survivingUnsupported.length > 0
      ? `（注：以下发言包含原帖未提及的量化细节「${survivingUnsupported.slice(0, 3).join("、")}」，已自动降级提醒，请以知乎原帖为准）`
      : "（注：以下内容未匹配到对应知乎原帖出处，仅供参考）";
  return {
    ...turn,
    speakerType: "seat",
    seatId: turn.seatId,
    originSeatId: turn.seatId,
    speakerName: turn.speakerName,
    content: `${reasonPrefix}${cleanedContent}`,
    citedSourceIds: [],
    downgradedToSpeculation: true,
  };
}

const STRIP_CITATION_REGEX = /\[(?:来源|SRC):[^\]]+\]/gi;

const CN_NUM_UNIT_PART =
  "(?:[一二两三四五六七八九]百(?:[一二三四五六七八九]十[一二三四五六七八九]?|零[一二三四五六七八九])?|[二三四五六七八九]十[一二三四五六七八九]?|十[一二三四五六七八九]?|[一二两三四五六七八九]{1,2})";

const CN_APPROX_NUM_PART =
  "(?:[一二两三四五六七八九]百(?:[一二三四五六七八九]十[一二三四五六七八九]?|零[一二三四五六七八九])?|[二三四五六七八九]十[一二三四五六七八九]?|十[一二三四五六七八九]?)";

const QUANTITATIVE_CLAIM_REGEX = new RegExp(
  `(?:\\d+(?:\\.\\d+)?(?:\\s*[多余几来])?\\s*(?:千万|百万|万|亿|千|元|块|[wk](?![a-z]))|\\d+(?:\\.\\d+)?%|百分之(?:${CN_NUM_UNIT_PART}|\\d+(?:\\.\\d+)?)|(?<![一二两三四五六七八九十百])[二两三四五六七八九]成(?![功长熟本就为员立效绩果交都不型])|\\d+(?:\\.\\d+)?(?:\\s*[多余几来])?\\s*(?:年|个月|小时|岁|薪|倍|分(?!钟))|(?<![一二两三四五六七八九十百])${CN_APPROX_NUM_PART}[多余几来](?:千万|百万|万|亿|千|元|块|年|个月|小时|岁|薪|倍|分(?!钟))|(?<![一二两三四五六七八九十百])${CN_NUM_UNIT_PART}(?:千万|百万|万|亿|千|元|块|年|个月|小时|岁|薪|倍|分(?!钟))|(?<![0-9])985(?:(?![0-9])|(?=211(?![0-9])))|(?<![0-9])211(?![0-9])|(?<=(?<![0-9])985)211(?![0-9])|(?<![a-z0-9])c9(?![a-z0-9]))`,
  "gi"
);

const EXEMPT_CHINESE_KUAI_RE = /^[一两二三四]块$/;

const CN_DIGIT_MAP: Readonly<Record<string, number>> = {
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function parseChineseNumeral(cn: string): string {
  if (cn === "十") return "10";
  if (cn.length === 1 && cn in CN_DIGIT_MAP) {
    return String(CN_DIGIT_MAP[cn]);
  }
  const hundredIdx = cn.indexOf("百");
  if (hundredIdx !== -1) {
    const hundredsPart = cn.slice(0, hundredIdx);
    const rest = cn.slice(hundredIdx + 1);
    const hundreds = hundredsPart ? CN_DIGIT_MAP[hundredsPart] : 1;
    if (hundreds !== undefined) {
      if (!rest) return String(hundreds * 100);
      if (rest.startsWith("零")) {
        const ones = CN_DIGIT_MAP[rest.slice(1)];
        if (ones !== undefined) return String(hundreds * 100 + ones);
      } else if (rest.length === 1 && rest in CN_DIGIT_MAP) {
        return String(hundreds * 100 + CN_DIGIT_MAP[rest] * 10);
      } else {
        const sub = Number(parseChineseNumeral(rest));
        if (Number.isFinite(sub)) return String(hundreds * 100 + sub);
      }
    }
  }
  const tenIdx = cn.indexOf("十");
  if (tenIdx !== -1) {
    const tensPart = cn.slice(0, tenIdx);
    const onesPart = cn.slice(tenIdx + 1);
    const tens = tensPart ? CN_DIGIT_MAP[tensPart] : 1;
    const ones = onesPart ? CN_DIGIT_MAP[onesPart] : 0;
    if (tens !== undefined && ones !== undefined) {
      return String(tens * 10 + ones);
    }
  }
  return cn;
}

export function normalizeQuantitativeCorpus(raw: string): string {
  let text = raw.toLowerCase();

  // Split fused university tier shorthand like "985211" into separate tokens
  text = text.replace(/(?<![0-9])985211(?![0-9])/g, "985 211");

  // Collapse whitespace strictly between numbers, optional approximators, and quantitative units
  text = text.replace(
    /([0-9十百])\s+([多余几来])(?=\s*(?:千万|百万|万|亿|千|元|块|[wk](?![a-z])|年|个月|小时|岁|薪|倍|分(?!钟)))/g,
    "$1$2"
  );
  text = text.replace(
    /([0-9一二两三四五六七八九十百]|(?<=[0-9十百])[多余几来])\s+(千万|百万|万|亿|千|元|块|[wk](?![a-z])|%|年|个月|小时|岁|薪|倍|分(?!钟))/g,
    "$1$2"
  );

  // Strip optional approximators ("30多万" -> "30万", "10多年" -> "10年", "二十余万" -> "二十万", "十来年" -> "十年")
  // Deliberately scoped to [0-9十百] so discourse connectors like "一来千万别…" / "二来分析…" are never mangled.
  text = text.replace(
    /([0-9十百])[多余几来](千万|百万|万|亿|千|元|块|[wk](?![a-z])|年|个月|小时|岁|薪|倍|分(?!钟))/g,
    "$1$2"
  );

  // Normalize Chinese percentage phrasing ("百分之三十" / "百分之80" / "四成" -> "30%" / "80%" / "40%")
  text = text.replace(
    /百分之([一二两三四五六七八九]百(?:[一二三四五六七八九]十[一二三四五六七八九]?|零[一二三四五六七八九])?|[二三四五六七八九]十[一二三四五六七八九]?|十[一二三四五六七八九]?|[一二两三四五六七八九]|\d+(?:\.\d+)?)/g,
    (_, num: string) => `${/^\d/.test(num) ? num : parseChineseNumeral(num)}%`
  );
  text = text.replace(
    /(?<![一二两三四五六七八九十百])([二两三四五六七八九])成(?![功长熟本就为员立效绩果交都不型])/g,
    (_, cn: string) => `${Number(parseChineseNumeral(cn)) * 10}%`
  );

  // Expand Chinese approximate numeral ranges before units ("三五年" -> "3年 5年", "一两年" -> "1年 2年")
  text = text.replace(
    /(?<![一二两三四五六七八九十百])([一二两三四五六七八九])([一二两三四五六七八九])(千万|百万|万|亿|千|元|块|年|个月|小时|岁|薪|倍|分(?!钟))/g,
    (_, a: string, b: string, unit: string) =>
      `${parseChineseNumeral(a)}${unit} ${parseChineseNumeral(b)}${unit}`
  );

  // Convert Chinese numerals (1-999, including 一二两三四五六七八九十百) before units into Arabic digits,
  // preserving non-monetary classifier phrases like "(这/那)一两三四块" (without "钱") and adverb "十分".
  text = text.replace(
    /(?<![一二两三四五六七八九十百])([一二两三四五六七八九]百(?:[一二三四五六七八九]十[一二三四五六七八九]?|零[一二三四五六七八九])?|[二三四五六七八九]十[一二三四五六七八九]?|十[一二三四五六七八九]?|[一二两三四五六七八九])(千万|百万|万|亿|千|元|块|年|个月|小时|岁|薪|倍|分(?!钟))(钱)?/g,
    (full: string, cn: string, unit: string, qian: string | undefined) => {
      if (unit === "块" && !qian && /^[一两二三四]$/.test(cn)) {
        return full;
      }
      if (unit === "分" && cn === "十") {
        return full;
      }
      return `${parseChineseNumeral(cn)}${unit}${qian ?? ""}`;
    }
  );

  // Canonicalize equivalent quantitative units (w <-> 万, k <-> 千, 千万 <-> *1000万, 百万 <-> *100万, 块 <-> 元, 千 <-> /10万, 元>=1000 <-> /10000万)
  text = text.replace(/(\d+(?:\.\d+)?)w(?![a-z])/g, "$1万");
  text = text.replace(/(\d+(?:\.\d+)?)k(?![a-z])/g, "$1千");
  text = text.replace(/(\d+(?:\.\d+)?)千万/g, (_, num: string) => {
    const scaled = Math.round(Number(num) * 1000 * 1e6) / 1e6;
    return `${scaled}万`;
  });
  text = text.replace(/(\d+(?:\.\d+)?)百万/g, (_, num: string) => {
    const scaled = Math.round(Number(num) * 100 * 1e6) / 1e6;
    return `${scaled}万`;
  });
  text = text.replace(/(\d+(?:\.\d+)?)块/g, "$1元");
  text = text.replace(/(\d+(?:\.\d+)?)千(?!万)/g, (_, num: string) => {
    const scaled = Math.round((Number(num) / 10) * 1e6) / 1e6;
    return `${scaled}万`;
  });
  text = text.replace(/(\d+(?:\.\d+)?)元/g, (full: string, num: string) => {
    const val = Number(num);
    if (val >= 1000) {
      const scaled = Math.round((val / 10000) * 1e6) / 1e6;
      return `${scaled}万`;
    }
    return full;
  });

  return text;
}

const C9_BOUNDARY_RE = /(?<![a-z0-9])c9(?![a-z0-9])/;
const U985_BOUNDARY_RE = /(?<![0-9])985(?![0-9])/;
const U211_BOUNDARY_RE = /(?<![0-9])211(?![0-9])/;

function isDigitOrDot(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (code >= 48 && code <= 57) || code === 46;
}

function isClaimSupportedInCorpus(canonicalClaim: string, normalizedCorpus: string): boolean {
  if (!canonicalClaim) return true;

  if (canonicalClaim === "c9") {
    return C9_BOUNDARY_RE.test(normalizedCorpus);
  }
  if (canonicalClaim === "985") {
    return U985_BOUNDARY_RE.test(normalizedCorpus);
  }
  if (canonicalClaim === "211") {
    return U211_BOUNDARY_RE.test(normalizedCorpus);
  }

  const forbidWan = canonicalClaim.endsWith("千") || canonicalClaim.endsWith("百");
  const forbidZhong = canonicalClaim.endsWith("分");
  const claimLen = canonicalClaim.length;

  let searchFrom = 0;
  while (searchFrom <= normalizedCorpus.length - claimLen) {
    const idx = normalizedCorpus.indexOf(canonicalClaim, searchFrom);
    if (idx === -1) return false;
    const prevChar = idx > 0 ? normalizedCorpus[idx - 1] : undefined;
    const nextChar = normalizedCorpus[idx + claimLen];
    const leftOk = !isDigitOrDot(prevChar);
    const rightOk = !(forbidWan && nextChar === "万") && !(forbidZhong && nextChar === "钟");
    if (leftOk && rightOk) return true;
    searchFrom = idx + 1;
  }
  return false;
}

/**
 * Deterministic zero-latency gatekeeper that detects concrete quantitative or
 * threshold claims (money, percentages, durations/ages, pay months/multipliers/scores, 985/211/C9)
 * appearing in generated content that are NOT backed by retrieved source quotes, user context,
 * or verified peer-seat sources/turns in the same roundtable session.
 */
export function findUnsupportedQuantitativeClaims(
  content: string,
  sourceQuotes: string[],
  userContext?: string,
  peerVerifiedTexts?: string[],
  preNormalizedEvidenceCorpus?: string
): string[] {
  const cleanedContent = content.replace(STRIP_CITATION_REGEX, " ");
  const evidenceCorpus =
    preNormalizedEvidenceCorpus !== undefined
      ? preNormalizedEvidenceCorpus
      : normalizeQuantitativeCorpus(
          `${sourceQuotes.join(" ")} ${userContext ?? ""} ${
            Array.isArray(peerVerifiedTexts) ? peerVerifiedTexts.join(" ") : ""
          }`
        );

  const unsupported: string[] = [];
  const seenCanonical = new Set<string>();

  for (const match of cleanedContent.matchAll(QUANTITATIVE_CLAIM_REGEX)) {
    const rawClaim = match[0].replace(/\s+/g, "");
    if (!rawClaim || rawClaim === "十分") continue;

    const matchEnd = (match.index ?? 0) + match[0].length;
    const nextChar = cleanedContent[matchEnd] ?? "";
    if (EXEMPT_CHINESE_KUAI_RE.test(rawClaim) && nextChar !== "钱") {
      continue;
    }

    const canonicalInput =
      EXEMPT_CHINESE_KUAI_RE.test(rawClaim) && nextChar === "钱"
        ? `${rawClaim}钱`
        : rawClaim;
    const canonical = normalizeQuantitativeCorpus(canonicalInput).replace(/元钱$/, "元");
    if (seenCanonical.has(canonical)) continue;
    seenCanonical.add(canonical);

    const parts = canonical.split(/\s+/).filter(Boolean);
    const supported =
      parts.length > 1
        ? parts.some((p) => isClaimSupportedInCorpus(p, evidenceCorpus))
        : isClaimSupportedInCorpus(canonical, evidenceCorpus);

    if (!supported) {
      unsupported.push(rawClaim);
    }
  }

  return unsupported;
}
