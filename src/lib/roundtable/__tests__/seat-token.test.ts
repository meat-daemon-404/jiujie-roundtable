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
});
