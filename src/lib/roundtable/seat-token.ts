import crypto from "node:crypto";
import type { RoundtableSeat } from "./types";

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

/**
 * Produces an HMAC-SHA256 signature binding server-convened seats and their
 * Zhihu source URLs so clients cannot forge fabricated Zhihu attributions.
 */
export function signRoundtableSeats(seats: RoundtableSeat[]): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(canonicalSeatDigest(seats))
    .digest("base64url");
}

/**
 * Verifies a seat signature in constant time.
 */
export function verifyRoundtableSeatsSignature(
  seats: RoundtableSeat[],
  signature: string | undefined
): boolean {
  if (!signature || !Array.isArray(seats) || seats.length === 0) return false;
  const expected = signRoundtableSeats(seats);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const ALLOWED_ZHIHU_URL_RE = /^https:\/\/(?:www\.|zhuanlan\.|m\.)?zhihu\.com\//;

/**
 * Validates that a single URL belongs to a legitimate Zhihu HTTPS origin.
 */
export function isAllowedZhihuUrl(url: string | undefined | null): boolean {
  return typeof url === "string" && ALLOWED_ZHIHU_URL_RE.test(url);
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
