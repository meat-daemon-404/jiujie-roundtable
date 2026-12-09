import { describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import {
  canonicalSeatDigest,
  hasOnlyValidZhihuUrls,
  signRoundtableSeats,
  verifyRoundtableSeatsSignature,
} from "../seat-token";
import type { RoundtableSeat } from "../types";

describe("seat-token HMAC integrity", () => {
  it("signs and verifies valid seats, and rejects tampered source URLs", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const sig = signRoundtableSeats(pack.seats);
    expect(verifyRoundtableSeatsSignature(pack.seats, sig)).toBe(true);
    expect(hasOnlyValidZhihuUrls(pack.seats)).toBe(true);

    const tampered = structuredClone(pack.seats);
    tampered[0].experiences[0].source.url = "https://evil.example.com/fake";
    expect(verifyRoundtableSeatsSignature(tampered, sig)).toBe(false);
    expect(hasOnlyValidZhihuUrls(tampered)).toBe(false);
  });

  it("rejects tampered experience quote even when sourceId and url remain unchanged", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const sig = signRoundtableSeats(pack.seats);
    expect(verifyRoundtableSeatsSignature(pack.seats, sig)).toBe(true);

    const tamperedQuote = structuredClone(pack.seats);
    tamperedQuote[0].experiences[0].quote = `${tamperedQuote[0].experiences[0].quote}!`;
    expect(verifyRoundtableSeatsSignature(tamperedQuote, sig)).toBe(false);

    const tamperedExcerpt = structuredClone(pack.seats);
    tamperedExcerpt[0].experiences[0].source.excerpt = `${tamperedExcerpt[0].experiences[0].source.excerpt}。`;
    expect(verifyRoundtableSeatsSignature(tamperedExcerpt, sig)).toBe(false);
  });

  it("rejects tampered source voteUpCount or authorName", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const sig = signRoundtableSeats(pack.seats);
    expect(verifyRoundtableSeatsSignature(pack.seats, sig)).toBe(true);

    const tamperedVotes = structuredClone(pack.seats);
    tamperedVotes[0].experiences[0].source.voteUpCount += 1;
    expect(verifyRoundtableSeatsSignature(tamperedVotes, sig)).toBe(false);

    const tamperedAuthor = structuredClone(pack.seats);
    tamperedAuthor[0].experiences[0].source.authorName = `${tamperedAuthor[0].experiences[0].source.authorName}_fake`;
    expect(verifyRoundtableSeatsSignature(tamperedAuthor, sig)).toBe(false);
  });

  it("safely rejects null/non-object seats or experiences without throwing and never signs matchTier/matchReason", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    expect(hasOnlyValidZhihuUrls([null as unknown as RoundtableSeat])).toBe(false);
    expect(hasOnlyValidZhihuUrls(["bad" as unknown as RoundtableSeat])).toBe(false);

    const nullExpSeat = structuredClone(pack.seats);
    nullExpSeat[0].experiences = [null as unknown as (typeof nullExpSeat)[0]["experiences"][0]];
    expect(hasOnlyValidZhihuUrls(nullExpSeat)).toBe(false);

    expect(() => canonicalSeatDigest([null as unknown as RoundtableSeat])).not.toThrow();
    expect(() => canonicalSeatDigest(nullExpSeat)).not.toThrow();

    // Invariant #1: matchTier and matchReason must never affect canonicalSeatDigest / signature
    const sig = signRoundtableSeats(pack.seats);
    const withMatchMeta = structuredClone(pack.seats);
    withMatchMeta[0].matchTier = "high";
    withMatchMeta[0].matchReason = "背景高度相似";
    expect(canonicalSeatDigest(withMatchMeta)).toBe(canonicalSeatDigest(pack.seats));
    expect(verifyRoundtableSeatsSignature(withMatchMeta, sig)).toBe(true);
  });

  it("issues v2 HMAC binding breakdown digest and rejects spoofed rawInput/summary cross-isolate", () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const v2Sig = signRoundtableSeats(pack.seats, pack.breakdown);
    expect(v2Sig.startsWith("v2.")).toBe(true);
    expect(verifyRoundtableSeatsSignature(pack.seats, v2Sig, pack.breakdown)).toBe(true);
    // Must reject when breakdown is omitted or tampered (blocks quantitative whitelist poisoning)
    expect(verifyRoundtableSeatsSignature(pack.seats, v2Sig)).toBe(false);
    expect(
      verifyRoundtableSeatsSignature(pack.seats, v2Sig, {
        ...pack.breakdown,
        rawInput: `${pack.breakdown.rawInput} 年薪500万 985`,
      })
    ).toBe(false);
  });
});
