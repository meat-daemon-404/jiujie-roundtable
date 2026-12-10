import { getRuntimeEnv, type RuntimeContext } from "@/server/runtime";
import { getPresetById } from "./presets";
import type {
  DilemmaBreakdown,
  ExperienceRecord,
  RoundtableSeat,
  SourceReference,
} from "./types";
import { isAllowedZhihuUrl } from "./url";

export { isAllowedZhihuUrl };

const UTF8_ENCODER = new TextEncoder();
const SEAT_SIG_V2_PREFIX = "v2.";

const globalForSeatSecret = globalThis as unknown as {
  __jiujieEphemeralSeatSecret?: string;
};

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  const bytesA = UTF8_ENCODER.encode(a);
  const bytesB = UTF8_ENCODER.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", UTF8_ENCODER.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacSha256Base64Url(secret: string, payload: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    UTF8_ENCODER.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, UTF8_ENCODER.encode(payload));
  return bytesToBase64Url(new Uint8Array(sig));
}

function getSigningSecret(secretOverride?: string, rt?: RuntimeContext): string {
  if (secretOverride && secretOverride.trim().length > 0) {
    return secretOverride.trim();
  }
  // Never reuse ZHIHU_ACCESS_SECRET for seat HMAC signing
  const configured =
    getRuntimeEnv("APP_SESSION_SECRET", rt)?.trim() ||
    getRuntimeEnv("SESSION_SECRET", rt)?.trim() ||
    getRuntimeEnv("ROUNDTABLE_SIGNING_SECRET", rt)?.trim() ||
    getRuntimeEnv("ZHIHU_OAUTH_APP_KEY", rt)?.trim();
  if (configured) {
    return configured;
  }
  if (getRuntimeEnv("NODE_ENV", rt) === "production") {
    if (!globalForSeatSecret.__jiujieEphemeralSeatSecret) {
      const rand = new Uint8Array(32);
      globalThis.crypto.getRandomValues(rand);
      globalForSeatSecret.__jiujieEphemeralSeatSecret = bytesToHex(rand);
      console.warn(
        "[roundtable/seat-token] No signing secret configured in production; generated an ephemeral per-isolate secret. Set APP_SESSION_SECRET or SESSION_SECRET for cross-isolate verification."
      );
    }
    return globalForSeatSecret.__jiujieEphemeralSeatSecret;
  }
  return "jiujie-roundtable-local-dev-seat-key";
}

function compareCanonical(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export async function canonicalSeatDigest(seats: RoundtableSeat[]): Promise<string> {
  const canonicalSeats = seats
    .map((s) => {
      const experiences = (Array.isArray(s?.experiences) ? s.experiences : [])
        .map((e) => ({
          sourceId: String(e?.sourceId ?? ""),
          url: String(e?.source?.url ?? ""),
          title: String(e?.source?.title ?? ""),
          authorName: String(e?.source?.authorName ?? ""),
          voteUpCount:
            typeof e?.source?.voteUpCount === "number" && Number.isFinite(e.source.voteUpCount)
              ? e.source.voteUpCount
              : String(e?.source?.voteUpCount ?? ""),
          excerpt: String(e?.source?.excerpt ?? ""),
          quote: String(e?.quote ?? ""),
        }))
        .sort(
          (a, b) =>
            compareCanonical(a.sourceId, b.sourceId) ||
            compareCanonical(a.url, b.url) ||
            compareCanonical(a.title, b.title) ||
            compareCanonical(a.authorName, b.authorName) ||
            compareCanonical(String(a.voteUpCount), String(b.voteUpCount)) ||
            compareCanonical(a.excerpt, b.excerpt) ||
            compareCanonical(a.quote, b.quote)
        );

      return {
        seatId: String(s?.seatId ?? ""),
        label: String(s?.label ?? ""),
        stanceTag: String(s?.stanceTag ?? ""),
        outcomeTag: String(s?.outcomeTag ?? ""),
        experiences,
      };
    })
    .sort(
      (a, b) =>
        compareCanonical(a.seatId, b.seatId) ||
        compareCanonical(a.label, b.label) ||
        compareCanonical(a.stanceTag, b.stanceTag) ||
        compareCanonical(a.outcomeTag, b.outcomeTag)
    );

  return sha256Hex(JSON.stringify(canonicalSeats));
}

export type BreakdownDigestInput = Pick<
  DilemmaBreakdown,
  "rawInput" | "summary" | "options" | "topicKind" | "keyFactors" | "sourceQuestionUrl"
>;

/**
 * Canonical SHA-256 digest of the breakdown fields used in prompts, topic framing, and
 * quantitative whitelists. Always bound into v2 seat signatures cross-isolate.
 */
export async function canonicalBreakdownDigest(breakdown: BreakdownDigestInput): Promise<string> {
  const canonical = {
    rawInput: String(breakdown?.rawInput ?? "").trim().slice(0, 1200),
    summary: String(breakdown?.summary ?? "").trim().slice(0, 200),
    options: (Array.isArray(breakdown?.options) ? breakdown.options : [])
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .slice(0, 4)
      .map((x) => x.trim().slice(0, 40)),
    topicKind: breakdown?.topicKind === "public_debate" ? "public_debate" : "personal_choice",
    keyFactors: (Array.isArray(breakdown?.keyFactors) ? breakdown.keyFactors : [])
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .slice(0, 6)
      .map((x) => x.trim().slice(0, 40)),
    sourceQuestionUrl:
      typeof breakdown?.sourceQuestionUrl === "string"
        ? breakdown.sourceQuestionUrl.trim().slice(0, 200)
        : "",
  };
  return sha256Hex(JSON.stringify(canonical));
}

/**
 * Produces a v2-only Web Crypto HMAC-SHA256 signature binding server-convened seats
 * and the authoritative breakdown digest (`rawInput`, `summary`, `options`, `topicKind`,
 * `keyFactors`, `sourceQuestionUrl`).
 */
export async function signRoundtableSeats(
  seats: RoundtableSeat[],
  breakdown: BreakdownDigestInput,
  secretOverride?: string,
  rt?: RuntimeContext
): Promise<string> {
  const [seatDigest, bdDigest] = await Promise.all([
    canonicalSeatDigest(seats),
    canonicalBreakdownDigest(breakdown),
  ]);
  const mac = await hmacSha256Base64Url(
    getSigningSecret(secretOverride, rt),
    `${seatDigest}:${bdDigest}`
  );
  return `${SEAT_SIG_V2_PREFIX}${mac}`;
}

/**
 * Verifies a v2 seat signature in constant time using Web Crypto.
 * Rejects legacy v1 (non-`v2.`) signatures unconditionally.
 */
export async function verifyRoundtableSeatsSignature(
  seats: RoundtableSeat[],
  signature: string | undefined,
  breakdown: BreakdownDigestInput | undefined,
  secretOverride?: string,
  rt?: RuntimeContext
): Promise<boolean> {
  if (
    !signature ||
    !signature.startsWith(SEAT_SIG_V2_PREFIX) ||
    !breakdown ||
    !Array.isArray(seats) ||
    seats.length === 0
  ) {
    return false;
  }
  const expected = await signRoundtableSeats(seats, breakdown, secretOverride, rt);
  return constantTimeEqualStrings(expected, signature);
}

/**
 * Validates that every seat source URL is a legitimate Zhihu domain.
 */
export function hasOnlyValidZhihuUrls(seats: RoundtableSeat[]): boolean {
  if (!Array.isArray(seats)) return false;
  return seats.every(
    (s) =>
      Boolean(s) &&
      typeof s === "object" &&
      Array.isArray(s.experiences) &&
      s.experiences.length > 0 &&
      s.experiences.every(
        (e) =>
          Boolean(e) &&
          typeof e === "object" &&
          Boolean(e.source) &&
          typeof e.source === "object" &&
          isAllowedZhihuUrl(e.source.url)
      )
  );
}

const VALID_OUTCOME_SENTIMENTS = new Set<ExperienceRecord["outcomeSentiment"]>([
  "positive",
  "mixed",
  "regret",
]);
const VALID_SOURCE_ORIGINS = new Set<NonNullable<SourceReference["origin"]>>([
  "direct_question",
  "search_supplement",
]);
const VALID_MATCH_TIERS = new Set<NonNullable<RoundtableSeat["matchTier"]>>(["high", "medium"]);

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  const chars = Array.from(trimmed);
  return chars.length <= maxLen ? trimmed : chars.slice(0, maxLen).join("");
}

function clampFiniteInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/**
 * Rebuilds clean RoundtableSeat / ExperienceRecord / SourceReference objects on the
 * stateless v2 HMAC path so unsigned fields cannot be tampered with.
 */
export function sanitizeVerifiedClientSeats(seats: RoundtableSeat[]): RoundtableSeat[] {
  return seats
    .filter((s): s is RoundtableSeat => Boolean(s) && typeof s === "object")
    .map((s): RoundtableSeat => {
      const rawExps = Array.isArray(s.experiences) ? s.experiences : [];
      const experiences: ExperienceRecord[] = rawExps
        .filter((e): e is ExperienceRecord => Boolean(e) && typeof e === "object")
        .map((e): ExperienceRecord => {
          const sourceId = typeof e.sourceId === "string" ? e.sourceId : String(e.sourceId ?? "");
          const rawSource =
            e.source && typeof e.source === "object" ? e.source : ({} as SourceReference);

          const origin =
            typeof rawSource.origin === "string" &&
            VALID_SOURCE_ORIGINS.has(rawSource.origin as NonNullable<SourceReference["origin"]>)
              ? (rawSource.origin as SourceReference["origin"])
              : undefined;

          const mentionedYear =
            typeof rawSource.mentionedYear === "number" && Number.isFinite(rawSource.mentionedYear)
              ? Math.min(2026, Math.max(2015, Math.floor(rawSource.mentionedYear)))
              : undefined;

          const source: SourceReference = {
            sourceId,
            title:
              typeof rawSource.title === "string" ? rawSource.title : String(rawSource.title ?? ""),
            url: typeof rawSource.url === "string" ? rawSource.url : String(rawSource.url ?? ""),
            authorName:
              typeof rawSource.authorName === "string"
                ? rawSource.authorName
                : String(rawSource.authorName ?? ""),
            voteUpCount: clampFiniteInt(rawSource.voteUpCount, 0, 10_000_000, 0),
            commentCount: clampFiniteInt(rawSource.commentCount, 0, 10_000_000, 0),
            authorityLevel: clampText(rawSource.authorityLevel, 32),
            excerpt:
              typeof rawSource.excerpt === "string"
                ? rawSource.excerpt
                : String(rawSource.excerpt ?? ""),
            ...(origin ? { origin } : {}),
            ...(mentionedYear !== undefined ? { mentionedYear } : {}),
          };

          const outcomeSentiment: ExperienceRecord["outcomeSentiment"] =
            typeof e.outcomeSentiment === "string" &&
            VALID_OUTCOME_SENTIMENTS.has(
              e.outcomeSentiment as ExperienceRecord["outcomeSentiment"]
            )
              ? (e.outcomeSentiment as ExperienceRecord["outcomeSentiment"])
              : "mixed";

          const credibilityScore =
            typeof e.credibilityScore === "number" && Number.isFinite(e.credibilityScore)
              ? Math.min(100, Math.max(0, e.credibilityScore))
              : 0;

          return {
            sourceId,
            isFirstPerson: Boolean(e.isFirstPerson),
            hasOutcome: Boolean(e.hasOutcome),
            chosenOption: clampText(e.chosenOption, 80),
            outcomeSentiment,
            backgroundTag: clampText(e.backgroundTag, 60),
            keyTakeaway: clampText(e.keyTakeaway, 240),
            quote: typeof e.quote === "string" ? e.quote : String(e.quote ?? ""),
            credibilityScore,
            source,
          };
        });

      const matchTier =
        typeof s.matchTier === "string" &&
        VALID_MATCH_TIERS.has(s.matchTier as NonNullable<RoundtableSeat["matchTier"]>)
          ? (s.matchTier as RoundtableSeat["matchTier"])
          : undefined;
      const matchReason = clampText(s.matchReason, 120);

      return {
        seatId: typeof s.seatId === "string" ? s.seatId : String(s.seatId ?? ""),
        label: typeof s.label === "string" ? s.label : String(s.label ?? ""),
        stanceTag: typeof s.stanceTag === "string" ? s.stanceTag : String(s.stanceTag ?? ""),
        outcomeTag: typeof s.outcomeTag === "string" ? s.outcomeTag : String(s.outcomeTag ?? ""),
        personaSummary: clampText(s.personaSummary, 240),
        experiences,
        ...(matchTier ? { matchTier } : {}),
        ...(matchReason ? { matchReason } : {}),
      };
    });
}

export type VerifiedSeatsResolution =
  | {
      ok: true;
      seats: RoundtableSeat[];
      authoritativeBreakdown?: DilemmaBreakdown;
      source: "preset" | "hmac_v2";
    }
  | {
      ok: false;
      status: 400 | 403;
      code?: "SESSION_EXPIRED";
      error: string;
    };

/**
 * Resolves and authenticates roundtable seats across two stateless zero-forgery paths:
 * 1. Static preset fast-path (`presetId` -> authoritative `starters.json` seats + breakdown)
 * 2. Stateless v2 HMAC signature (`seats` + `seatSignature` + `breakdown`)
 */
export async function resolveVerifiedRoundtableSeats(params: {
  seats?: RoundtableSeat[];
  seatSignature?: unknown;
  breakdown?: DilemmaBreakdown;
  presetId?: unknown;
  sessionId?: unknown;
  emptySeatsMessage?: string;
  invalidUrlMessage?: string;
  rt?: RuntimeContext;
}): Promise<VerifiedSeatsResolution> {
  const clientSeats =
    Array.isArray(params.seats) && params.seats.length > 0 ? params.seats.slice(0, 6) : null;

  if (clientSeats && !hasOnlyValidZhihuUrls(clientSeats)) {
    return {
      ok: false,
      status: 400,
      error: params.invalidUrlMessage ?? "席位引用出处校验未通过（仅允许合法知乎链接）。",
    };
  }

  const presetId =
    typeof params.presetId === "string" && params.presetId.trim().length > 0
      ? params.presetId.trim().slice(0, 64)
      : undefined;

  if (presetId) {
    const pack = getPresetById(presetId);
    if (pack && pack.isRealZhihuPack && pack.seats.length > 0) {
      const authoritativeSeats = pack.seats.slice(0, 6);
      if (!clientSeats) {
        return {
          ok: true,
          seats: structuredClone(authoritativeSeats),
          authoritativeBreakdown: structuredClone(pack.breakdown),
          source: "preset",
        };
      }
      const [clientDigest, authDigest] = await Promise.all([
        canonicalSeatDigest(clientSeats),
        canonicalSeatDigest(authoritativeSeats),
      ]);
      if (clientDigest === authDigest) {
        return {
          ok: true,
          seats: structuredClone(authoritativeSeats),
          authoritativeBreakdown: structuredClone(pack.breakdown),
          source: "preset",
        };
      }
      if (
        typeof params.seatSignature === "string" &&
        params.breakdown &&
        (await verifyRoundtableSeatsSignature(
          clientSeats,
          params.seatSignature,
          params.breakdown,
          undefined,
          params.rt
        ))
      ) {
        return {
          ok: true,
          seats: sanitizeVerifiedClientSeats(clientSeats),
          authoritativeBreakdown: params.breakdown,
          source: "hmac_v2",
        };
      }
      return {
        ok: false,
        status: 403,
        error: "席位签名缺失或校验失败，请重新召集圆桌。",
      };
    }
  }

  const sessionId =
    typeof params.sessionId === "string" && params.sessionId.trim().length > 0
      ? params.sessionId.trim().slice(0, 80)
      : undefined;

  if (!clientSeats) {
    if (sessionId) {
      return {
        ok: false,
        status: 403,
        code: "SESSION_EXPIRED",
        error: "当前圆桌会话已过期，请恢复签名或重新召集圆桌。",
      };
    }
    return {
      ok: false,
      status: 400,
      error: params.emptySeatsMessage ?? "圆桌尚未落座，请先召集过来人。",
    };
  }

  if (
    typeof params.seatSignature !== "string" ||
    !params.seatSignature ||
    !params.breakdown ||
    !(await verifyRoundtableSeatsSignature(
      clientSeats,
      params.seatSignature,
      params.breakdown,
      undefined,
      params.rt
    ))
  ) {
    return {
      ok: false,
      status: 403,
      error: "席位签名缺失或校验失败，请重新召集圆桌。",
    };
  }

  return {
    ok: true,
    seats: sanitizeVerifiedClientSeats(clientSeats),
    authoritativeBreakdown: params.breakdown,
    source: "hmac_v2",
  };
}
