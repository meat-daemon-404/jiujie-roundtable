import { describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import {
  hasOnlyValidZhihuUrls,
  signRoundtableSeats,
  verifyRoundtableSeatsSignature,
} from "../seat-token";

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
});
