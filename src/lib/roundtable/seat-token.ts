import crypto from "node:crypto";
import type { RoundtableSeat } from "./types";

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.ROUNDTABLE_SIGNING_SECRET?.trim() ||
    process.env.ZHIHU_OAUTH_APP_KEY?.trim() ||
    process.env.ZHIHU_ACCESS_SECRET?.trim() ||
    "jiujie-roundtable-local-dev-seat-key"
  );
}

function canonicalSeatDigest(seats: RoundtableSeat[]): string {
  const compact = seats.map((s) => ({
    seatId: s.seatId,
    label: s.label,
    sources: s.experiences.map((e) => ({
      sourceId: e.sourceId,
      url: e.source.url,
    })),
  }));
  return JSON.stringify(compact);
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
  if (!signature || seats.length === 0) return false;
  const expected = signRoundtableSeats(seats);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Validates that every seat source URL is a legitimate Zhihu domain.
 */
export function hasOnlyValidZhihuUrls(seats: RoundtableSeat[]): boolean {
  return seats.every(
    (s) =>
      Array.isArray(s.experiences) &&
      s.experiences.length > 0 &&
      s.experiences.every((e) =>
        /^https:\/\/(?:www\.|zhuanlan\.|m\.)?zhihu\.com\//.test(e.source?.url || "")
      )
  );
}
