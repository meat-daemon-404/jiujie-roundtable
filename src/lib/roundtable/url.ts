const ZHIHU_QUESTION_URL_RE =
  /https?:\/\/(?:www\.|m\.)?zhihu\.com\/question\/(\d+)(?:\/answer\/\d+)?(?:[/?#][^\s]*)?/i;

const ZHIHU_QUESTION_URL_GLOBAL_RE =
  /https?:\/\/(?:www\.|m\.)?zhihu\.com\/question\/(\d+)(?:\/answer\/\d+)?(?:[/?#][^\s]*)?/gi;

const ALLOWED_ZHIHU_URL_RE = /^https:\/\/(?:www\.|zhuanlan\.|m\.)?zhihu\.com\//;

/**
 * Pure-JS validation that a single URL belongs to a legitimate Zhihu HTTPS origin.
 * Kept free of Node built-ins (no `node:crypto`) so client bundles stay lean.
 */
export function isAllowedZhihuUrl(url: string | undefined | null): boolean {
  return typeof url === "string" && ALLOWED_ZHIHU_URL_RE.test(url);
}

/**
 * Extracts and canonicalizes a Zhihu question URL from arbitrary user text.
 * Always normalizes to `https://www.zhihu.com/question/<id>` so the Zhihu
 * Open Platform `question_answers` API receives a clean canonical URL.
 */
export function extractZhihuQuestionUrl(input: string): string | null {
  const match = input.match(ZHIHU_QUESTION_URL_RE);
  if (!match?.[1]) return null;
  return `https://www.zhihu.com/question/${match[1]}`;
}

/**
 * Extracts the numeric question ID from a Zhihu question URL or text.
 */
export function extractZhihuQuestionId(input: string): string | null {
  const match = input.match(ZHIHU_QUESTION_URL_RE);
  return match?.[1] ?? null;
}

/**
 * Removes raw Zhihu URLs from user input to inspect any surrounding natural-language note.
 */
export function stripZhihuUrls(input: string): string {
  return input.replace(ZHIHU_QUESTION_URL_GLOBAL_RE, " ").replace(/\s+/g, " ").trim();
}
