import crypto from "node:crypto";
import type { DilemmaBreakdown, RoundtableSeat } from "./types";
import { isAllowedZhihuUrl } from "./url";

export { isAllowedZhihuUrl };

const globalForSeatSecret = globalThis as unknown as {
  __jiujieEphemeralSeatSecret?: string;
};

function getSigningSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() ||
    process.env.ROUNDTABLE_SIGNING_SECRET?.trim() ||
    process.env.ZHIHU_OAUTH_APP_KEY?.trim() ||
    process.env.ZHIHU_ACCESS_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    if (!globalForSeatSecret.__jiujieEphemeralSeatSecret) {
      globalForSeatSecret.__jiujieEphemeralSeatSecret = crypto.randomBytes(32).toString("hex");
      console.warn(
        "[roundtable/seat-token] No signing secret configured in production; generated an ephemeral per-process secret. Set SESSION_SECRET or ROUNDTABLE_SIGNING_SECRET for multi-instance verification."
      );
    }
    return globalForSeatSecret.__jiujieEphemeralSeatSecret;
  }
  return "jiujie-roundtable-local-dev-seat-key";
}

function compareCanonical(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function canonicalSeatDigest(seats: RoundtableSeat[]): string {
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

  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalSeats), "utf8")
    .digest("hex");
}

export type BreakdownDigestInput = Pick<DilemmaBreakdown, "rawInput" | "summary" | "options">;

const SEAT_SIG_V2_PREFIX = "v2.";

/**
 * Canonical SHA-256 digest of the breakdown fields used in prompts and quantitative whitelists.
 * Binding this into v2 seat signatures prevents cross-isolate breakdown spoofing.
 */
export function canonicalBreakdownDigest(breakdown: BreakdownDigestInput): string {
  const canonical = {
    rawInput: String(breakdown?.rawInput ?? "").trim().slice(0, 1200),
    summary: String(breakdown?.summary ?? "").trim().slice(0, 200),
    options: (Array.isArray(breakdown?.options) ? breakdown.options : [])
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .slice(0, 4)
      .map((x) => x.trim().slice(0, 40)),
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical), "utf8")
    .digest("hex");
}

function hmacSign(payload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
}

/**
 * Produces an HMAC-SHA256 signature binding server-convened seats (and, when supplied,
 * the authoritative breakdown digest in `v2.` format) so clients cannot forge Zhihu
 * attributions or spoof `breakdown.rawInput` to poison quantitative whitelists cross-isolate.
 */
export function signRoundtableSeats(
  seats: RoundtableSeat[],
  breakdown?: BreakdownDigestInput
): string {
  const seatDigest = canonicalSeatDigest(seats);
  if (breakdown) {
    const bdDigest = canonicalBreakdownDigest(breakdown);
    return `${SEAT_SIG_V2_PREFIX}${hmacSign(`${seatDigest}:${bdDigest}`)}`;
  }
  return hmacSign(seatDigest);
}

/**
 * Verifies a seat signature in constant time.
 * - `v2.` signatures bind both `seats` and `breakdown` (requires matching `breakdown`).
 * - Legacy v1 signatures remain supported for backward compatibility with in-flight clients.
 */
export function verifyRoundtableSeatsSignature(
  seats: RoundtableSeat[],
  signature: string | undefined,
  breakdown?: BreakdownDigestInput
): boolean {
  if (!signature || !Array.isArray(seats) || seats.length === 0) return false;
  let expected: string;
  if (signature.startsWith(SEAT_SIG_V2_PREFIX)) {
    if (!breakdown) return false;
    expected = signRoundtableSeats(seats, breakdown);
  } else {
    expected = signRoundtableSeats(seats);
  }
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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
