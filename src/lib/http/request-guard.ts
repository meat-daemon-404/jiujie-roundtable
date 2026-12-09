import type {
  DilemmaBreakdown,
  LeaningMilestone,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";
import { extractZhihuQuestionUrl } from "@/lib/roundtable/url";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
} as const;

export type ReadJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string };

const PAYLOAD_TOO_LARGE_ERROR = "请求体过大，请精简输入后重试。";
const INVALID_JSON_OBJECT_ERROR = "请求体必须是合法 JSON 对象。";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const UTF8_ENCODER = new TextEncoder();

/**
 * Reads and parses a JSON object request body with strict byte-size enforcement.
 * Checks both declared Content-Length and actual UTF-8 byte length while streaming
 * via native Web `TextDecoder` (zero Node Buffer copies on Cloudflare Workers).
 */
export async function readJsonWithLimit<T>(
  request: Request,
  maxBytes: number
): Promise<ReadJsonResult<T>> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, status: 413, error: PAYLOAD_TOO_LARGE_ERROR };
    }
  }

  let text = "";
  let totalBytes = 0;
  let streamed = false;
  try {
    if (request.body && typeof request.body.getReader === "function") {
      streamed = true;
      const reader = request.body.getReader();
      const decoder = new TextDecoder("utf-8");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, status: 413, error: PAYLOAD_TOO_LARGE_ERROR };
        }
        text += decoder.decode(value, { stream: true });
      }

      text += decoder.decode();
    } else {
      text = await request.text();
    }
  } catch {
    return { ok: false, status: 400, error: INVALID_JSON_OBJECT_ERROR };
  }

  if (!streamed && UTF8_ENCODER.encode(text).byteLength > maxBytes) {
    return { ok: false, status: 413, error: PAYLOAD_TOO_LARGE_ERROR };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, error: INVALID_JSON_OBJECT_ERROR };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, status: 400, error: INVALID_JSON_OBJECT_ERROR };
  }

  return { ok: true, data: parsed as T };
}

/**
 * Validates and bounds roundtable history turns (max 30 recent turns,
 * content <= 1000 chars, speakerName <= 80 chars).
 */
export function sanitizeHistoryInput(
  raw: unknown
): { ok: true; history: RoundtableTurn[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, history: [] };
  }

  if (!Array.isArray(raw)) {
    return { ok: false, error: "history 字段格式无效。" };
  }

  const recent = raw.slice(-30);
  const history: RoundtableTurn[] = [];

  for (let idx = 0; idx < recent.length; idx += 1) {
    const item = recent[idx];
    if (!isPlainObject(item)) {
      continue;
    }

    const speakerType: RoundtableTurn["speakerType"] =
      item.speakerType === "host" || item.speakerType === "seat" || item.speakerType === "user"
        ? item.speakerType
        : "seat";

    const turnId =
      typeof item.turnId === "string" && item.turnId.trim().length > 0
        ? item.turnId.trim().slice(0, 80)
        : `turn-${idx + 1}`;

    const speakerName =
      typeof item.speakerName === "string" ? item.speakerName.trim().slice(0, 80) : "";

    const content = typeof item.content === "string" ? item.content.trim().slice(0, 1000) : "";

    if (!content && !speakerName) {
      continue;
    }

    const seatId =
      typeof item.seatId === "string" && item.seatId.trim().length > 0
        ? item.seatId.trim().slice(0, 64)
        : undefined;

    const originSeatId =
      typeof item.originSeatId === "string" && item.originSeatId.trim().length > 0
        ? item.originSeatId.trim().slice(0, 64)
        : undefined;

    const citedSourceIds = Array.isArray(item.citedSourceIds)
      ? item.citedSourceIds
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .slice(0, 12)
          .map((id) => id.trim().slice(0, 64))
      : [];

    const turn: RoundtableTurn = {
      turnId,
      speakerType,
      ...(seatId ? { seatId } : {}),
      ...(originSeatId ? { originSeatId } : {}),
      speakerName,
      content,
      citedSourceIds,
      ...(typeof item.downgradedToSpeculation === "boolean"
        ? { downgradedToSpeculation: item.downgradedToSpeculation }
        : {}),
      ...(typeof item.repairedFromDraft === "boolean"
        ? { repairedFromDraft: item.repairedFromDraft }
        : {}),
    };

    history.push(turn);
  }

  return { ok: true, history };
}

/**
 * Validates and bounds a DilemmaBreakdown payload from client requests.
 * Returns null if the object is malformed or missing valid summary/rawInput strings.
 */
export function sanitizeBreakdownInput(raw: unknown): DilemmaBreakdown | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const summary = typeof raw.summary === "string" ? raw.summary.trim().slice(0, 200) : "";
  const rawInput = typeof raw.rawInput === "string" ? raw.rawInput.trim().slice(0, 1200) : "";

  if (summary.length < 2 || rawInput.length === 0) {
    return null;
  }

  const options = Array.isArray(raw.options)
    ? raw.options
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 4)
        .map((x) => x.trim().slice(0, 40))
    : [];

  const keyFactors = Array.isArray(raw.keyFactors)
    ? raw.keyFactors
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 6)
        .map((x) => x.trim().slice(0, 40))
    : [];

  const rawProfile = isPlainObject(raw.userProfile) ? raw.userProfile : {};
  const userProfile: DilemmaBreakdown["userProfile"] = {
    ...(typeof rawProfile.stage === "string" && rawProfile.stage.trim().length > 0
      ? { stage: rawProfile.stage.trim().slice(0, 40) }
      : {}),
    ...(typeof rawProfile.background === "string" && rawProfile.background.trim().length > 0
      ? { background: rawProfile.background.trim().slice(0, 120) }
      : {}),
    ...(Array.isArray(rawProfile.constraints)
      ? {
          constraints: rawProfile.constraints
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .slice(0, 5)
            .map((x) => x.trim().slice(0, 40)),
        }
      : {}),
  };

  const searchQueries = Array.isArray(raw.searchQueries)
    ? raw.searchQueries
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 3)
        .map((x) => x.trim().slice(0, 80))
    : [];

  const followUpQuestions = Array.isArray(raw.followUpQuestions)
    ? raw.followUpQuestions
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 3)
        .map((x) => x.trim().slice(0, 100))
    : [];

  const sourceQuestionUrl =
    typeof raw.sourceQuestionUrl === "string"
      ? (extractZhihuQuestionUrl(raw.sourceQuestionUrl) ?? undefined)
      : undefined;

  const topicKind =
    raw.topicKind === "public_debate" || raw.topicKind === "personal_choice"
      ? raw.topicKind
      : undefined;

  const quickContextChips = Array.isArray(raw.quickContextChips)
    ? raw.quickContextChips
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 4)
        .map((x) => x.trim().slice(0, 24))
    : undefined;

  const shockScenarios = Array.isArray(raw.shockScenarios)
    ? raw.shockScenarios
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 3)
        .map((x) => x.trim().slice(0, 80))
    : undefined;

  return {
    rawInput,
    summary,
    options: options.length > 0 ? options : ["方案 A", "方案 B"],
    keyFactors: keyFactors.length > 0 ? keyFactors : ["长期发展空间", "经济与时间成本"],
    userProfile,
    searchQueries,
    followUpQuestions,
    ...(sourceQuestionUrl ? { sourceQuestionUrl } : {}),
    ...(topicKind ? { topicKind } : {}),
    ...(quickContextChips && quickContextChips.length > 0 ? { quickContextChips } : {}),
    ...(shockScenarios && shockScenarios.length > 0 ? { shockScenarios } : {}),
  };
}

/**
 * Validates and bounds a client-supplied UserLeaningSnapshot so arbitrary long strings
 * or NaN/non-finite numbers cannot pollute LLM prompts or DecisionCard exports.
 */
export function sanitizeLeaningInput(raw: unknown): UserLeaningSnapshot | undefined {
  if (!isPlainObject(raw)) {
    return undefined;
  }

  const leftOption = typeof raw.leftOption === "string" ? raw.leftOption.trim().slice(0, 40) : "";
  const rightOption =
    typeof raw.rightOption === "string" ? raw.rightOption.trim().slice(0, 40) : "";
  if (!leftOption || !rightOption) {
    return undefined;
  }

  const clampScore = (val: unknown, fallback: number): number => {
    const num = typeof val === "number" ? val : Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(100, Math.round(num)));
  };

  const initialValue = clampScore(raw.initialValue, 50);
  const currentValue = clampScore(raw.currentValue, initialValue);

  let history: LeaningMilestone[] | undefined;
  if (Array.isArray(raw.history)) {
    const cleanHistory: LeaningMilestone[] = [];
    for (const item of raw.history.slice(-20)) {
      if (!isPlainObject(item)) continue;
      const label = typeof item.label === "string" ? item.label.trim().slice(0, 24) : "";
      if (!label) continue;
      cleanHistory.push({
        label,
        value: clampScore(item.value, currentValue),
      });
    }
    if (cleanHistory.length > 0) {
      history = cleanHistory;
    }
  }

  return {
    initialValue,
    currentValue,
    leftOption,
    rightOption,
    ...(history ? { history } : {}),
  };
}

function parseHttpOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "null") {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname &&
      parsed.origin !== "null"
    ) {
      return parsed.origin.toLowerCase();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Checks whether Origin or Referer matches the current request's origin/host.
 * Allows requests with neither header (e.g., headless scripts / CLI checks),
 * but rejects cross-origin or malformed Origin/Referer values.
 */
export function isSameOriginRequest(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");

  if (!originHeader && !refererHeader) {
    return true;
  }

  const allowedOrigins = new Set<string>();
  let requestProto = "http:";
  try {
    const reqUrl = new URL(request.url);
    requestProto = reqUrl.protocol;
    const reqOrigin = parseHttpOrigin(reqUrl.origin);
    if (reqOrigin) {
      allowedOrigins.add(reqOrigin);
    }
  } catch {
    // Ignore malformed request.url and rely on Host/Forwarded headers
  }

  for (const configured of [
    process.env.APP_PUBLIC_ORIGIN,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.ZHIHU_OAUTH_REDIRECT_URI,
  ]) {
    if (!configured) continue;
    const parsedOrigin = parseHttpOrigin(configured);
    if (parsedOrigin) {
      allowedOrigins.add(parsedOrigin);
    }
  }

  const forwardedProtoRaw = request.headers
    .get("x-forwarded-proto")
    ?.split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .at(-1);
  const forwardedProto =
    forwardedProtoRaw === "http" || forwardedProtoRaw === "https"
      ? `${forwardedProtoRaw}:`
      : null;

  const hostHeader = request.headers.get("host")?.split(",")[0]?.trim();
  if (hostHeader) {
    const directOrigin = parseHttpOrigin(`${requestProto}//${hostHeader}`);
    if (directOrigin) allowedOrigins.add(directOrigin);
    if (forwardedProto) {
      const proxiedOrigin = parseHttpOrigin(`${forwardedProto}//${hostHeader}`);
      if (proxiedOrigin) allowedOrigins.add(proxiedOrigin);
    }
  }

  if (process.env.TRUST_PROXY_HEADERS === "1") {
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .at(-1);
    if (forwardedHost) {
      const proto = forwardedProto ?? requestProto;
      const forwardedOrigin = parseHttpOrigin(`${proto}//${forwardedHost}`);
      if (forwardedOrigin) allowedOrigins.add(forwardedOrigin);
    }
  }

  if (allowedOrigins.size === 0) {
    return false;
  }

  if (originHeader !== null) {
    const candidateOrigin = parseHttpOrigin(originHeader);
    return candidateOrigin !== null && allowedOrigins.has(candidateOrigin);
  }

  if (refererHeader !== null) {
    const candidateRefererOrigin = parseHttpOrigin(refererHeader);
    return candidateRefererOrigin !== null && allowedOrigins.has(candidateRefererOrigin);
  }

  return true;
}
