import { describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import {
  canonicalSeatDigest,
  hasOnlyValidZhihuUrls,
  resolveVerifiedRoundtableSeats,
  signRoundtableSeats,
  verifyRoundtableSeatsSignature,
} from "../seat-token";
import type { RoundtableSeat } from "../types";

describe("seat-token Web Crypto v2 HMAC integrity & stateless seat resolution", () => {
  it("signs and verifies v2 seats, rejects legacy v1 and detects topicKind/sourceQuestionUrl/keyFactors tampering", async () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const breakdown = {
      rawInput: "要不要辞职去读研？",
      summary: "辞职读研权衡",
      options: ["辞职读研", "继续工作"],
      topicKind: "personal_choice" as const,
      keyFactors: ["存款", "年龄"],
      sourceQuestionUrl: "https://www.zhihu.com/question/272058469",
    };

    const sig = await signRoundtableSeats(pack.seats, breakdown);
    expect(sig.startsWith("v2.")).toBe(true);
    expect(await verifyRoundtableSeatsSignature(pack.seats, sig, breakdown)).toBe(true);
    expect(hasOnlyValidZhihuUrls(pack.seats)).toBe(true);

    // Flipping topicKind, sourceQuestionUrl, keyFactors, or rawInput must fail
    expect(
      await verifyRoundtableSeatsSignature(pack.seats, sig, {
        ...breakdown,
        topicKind: "public_debate",
      })
    ).toBe(false);
    expect(
      await verifyRoundtableSeatsSignature(pack.seats, sig, {
        ...breakdown,
        sourceQuestionUrl: "https://www.zhihu.com/question/999999999",
      })
    ).toBe(false);
    expect(
      await verifyRoundtableSeatsSignature(pack.seats, sig, {
        ...breakdown,
        keyFactors: ["存款", "年薪500万"],
      })
    ).toBe(false);
    expect(
      await verifyRoundtableSeatsSignature(pack.seats, sig, {
        ...breakdown,
        rawInput: `${breakdown.rawInput} 年薪500万 985`,
      })
    ).toBe(false);

    // Legacy v1 prefix-less signature or omitted breakdown must be rejected
    expect(await verifyRoundtableSeatsSignature(pack.seats, sig.slice(3), breakdown)).toBe(false);
    expect(await verifyRoundtableSeatsSignature(pack.seats, sig, undefined)).toBe(false);

    // Tampered source URL must fail
    const tampered = structuredClone(pack.seats);
    tampered[0].experiences[0].source.url = "https://evil.example.com/fake";
    expect(await verifyRoundtableSeatsSignature(tampered, sig, breakdown)).toBe(false);
    expect(hasOnlyValidZhihuUrls(tampered)).toBe(false);
  });

  it("rejects tampered experience quote, excerpt, voteUpCount, or authorName", async () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    const sig = await signRoundtableSeats(pack.seats, pack.breakdown);
    expect(await verifyRoundtableSeatsSignature(pack.seats, sig, pack.breakdown)).toBe(true);

    const tamperedQuote = structuredClone(pack.seats);
    tamperedQuote[0].experiences[0].quote = `${tamperedQuote[0].experiences[0].quote}!`;
    expect(await verifyRoundtableSeatsSignature(tamperedQuote, sig, pack.breakdown)).toBe(false);

    const tamperedExcerpt = structuredClone(pack.seats);
    tamperedExcerpt[0].experiences[0].source.excerpt = `${tamperedExcerpt[0].experiences[0].source.excerpt}。`;
    expect(await verifyRoundtableSeatsSignature(tamperedExcerpt, sig, pack.breakdown)).toBe(false);

    const tamperedVotes = structuredClone(pack.seats);
    tamperedVotes[0].experiences[0].source.voteUpCount += 1;
    expect(await verifyRoundtableSeatsSignature(tamperedVotes, sig, pack.breakdown)).toBe(false);

    const tamperedAuthor = structuredClone(pack.seats);
    tamperedAuthor[0].experiences[0].source.authorName = `${tamperedAuthor[0].experiences[0].source.authorName}_fake`;
    expect(await verifyRoundtableSeatsSignature(tamperedAuthor, sig, pack.breakdown)).toBe(false);
  });

  it("safely rejects null/non-object seats or experiences and never signs matchTier/matchReason", async () => {
    const pack = getPresetById("ky-vs-work");
    expect(pack).toBeDefined();
    if (!pack) return;

    expect(hasOnlyValidZhihuUrls([null as unknown as RoundtableSeat])).toBe(false);
    expect(hasOnlyValidZhihuUrls(["bad" as unknown as RoundtableSeat])).toBe(false);

    const nullExpSeat = structuredClone(pack.seats);
    nullExpSeat[0].experiences = [null as unknown as (typeof nullExpSeat)[0]["experiences"][0]];
    expect(hasOnlyValidZhihuUrls(nullExpSeat)).toBe(false);

    await expect(canonicalSeatDigest([null as unknown as RoundtableSeat])).resolves.toMatch(/^[0-9a-f]{64}$/);
    await expect(canonicalSeatDigest(nullExpSeat)).resolves.toMatch(/^[0-9a-f]{64}$/);

    const sig = await signRoundtableSeats(pack.seats, pack.breakdown);
    const withMatchMeta = structuredClone(pack.seats);
    withMatchMeta[0].matchTier = "high";
    withMatchMeta[0].matchReason = "背景高度相似";
    expect(await canonicalSeatDigest(withMatchMeta)).toBe(await canonicalSeatDigest(pack.seats));
    expect(await verifyRoundtableSeatsSignature(withMatchMeta, sig, pack.breakdown)).toBe(true);
  });

  it("resolves preset packs in 0ms and sanitizes unsigned fields on stateless v2 HMAC path", async () => {
    const presetRes = await resolveVerifiedRoundtableSeats({ presetId: "ky-vs-work" });
    expect(presetRes.ok).toBe(true);
    if (!presetRes.ok) return;
    expect(presetRes.source).toBe("preset");
    expect(presetRes.seats.length).toBe(4);
    expect(presetRes.authoritativeBreakdown?.summary).toBeTruthy();

    const pack = getPresetById("sz-vs-hometown");
    if (!pack) return;
    const sig = await signRoundtableSeats(pack.seats, pack.breakdown);

    const mutated = structuredClone(pack.seats) as Array<RoundtableSeat & Record<string, unknown>>;
    const firstSeat = mutated[0];
    const firstExp = firstSeat.experiences[0] as (typeof firstSeat.experiences)[0] &
      Record<string, unknown>;
    const firstSource = firstExp.source as (typeof firstExp.source) & Record<string, unknown>;

    const originalSourceId = firstExp.sourceId;
    firstSource.sourceId = "spoofed_source_id";
    firstSource.commentCount = 999_999_999;
    firstSource.mentionedYear = 2099;
    firstSource.origin = "evil_origin" as unknown as typeof firstSource.origin;
    firstSource.extraSourceKey = "should_be_stripped";
    firstExp.outcomeSentiment = "evil_sentiment" as unknown as typeof firstExp.outcomeSentiment;
    firstExp.extraExpKey = "should_be_stripped";
    firstSeat.personaSummary = "P".repeat(400);
    firstSeat.matchTier = "ultra" as unknown as typeof firstSeat.matchTier;
    firstSeat.matchReason = "R".repeat(200);
    firstSeat.extraSeatKey = "should_be_stripped";

    const hmacRes = await resolveVerifiedRoundtableSeats({
      seats: mutated,
      seatSignature: sig,
      breakdown: pack.breakdown,
    });
    expect(hmacRes.ok).toBe(true);
    if (!hmacRes.ok) return;
    expect(hmacRes.source).toBe("hmac_v2");

    const cleanSeat = hmacRes.seats[0] as RoundtableSeat & Record<string, unknown>;
    const cleanExp = cleanSeat.experiences[0] as (typeof cleanSeat.experiences)[0] &
      Record<string, unknown>;
    const cleanSource = cleanExp.source as (typeof cleanExp.source) & Record<string, unknown>;
    expect(cleanSource.sourceId).toBe(originalSourceId);
    expect(cleanSource.commentCount).toBe(10_000_000);
    expect(cleanSource.mentionedYear).toBe(2026);
    expect(cleanSource.origin).toBeUndefined();
    expect("extraSourceKey" in cleanSource).toBe(false);
    expect(cleanExp.outcomeSentiment).toBe("mixed");
    expect("extraExpKey" in cleanExp).toBe(false);
    expect(cleanSeat.personaSummary.length).toBe(240);
    expect(cleanSeat.matchTier).toBeUndefined();
    expect(cleanSeat.matchReason?.length).toBe(120);
    expect("extraSeatKey" in cleanSeat).toBe(false);
  });

  it("rejects evil non-Zhihu URLs (400), tampered preset seats (403), and legacy sessionId-only requests (403 SESSION_EXPIRED)", async () => {
    const pack = getPresetById("ky-vs-work");
    if (!pack) return;

    const evilSeats = structuredClone(pack.seats);
    evilSeats[0].experiences[0].source.url = "https://evil.example.com/phish";
    const evilRes = await resolveVerifiedRoundtableSeats({
      presetId: "ky-vs-work",
      seats: evilSeats,
    });
    expect(evilRes.ok).toBe(false);
    if (!evilRes.ok) expect(evilRes.status).toBe(400);

    const tampered = structuredClone(pack.seats);
    tampered[0].experiences[0].quote = "伪造的知乎原话";
    const tamperedRes = await resolveVerifiedRoundtableSeats({
      presetId: "ky-vs-work",
      seats: tampered,
    });
    expect(tamperedRes.ok).toBe(false);
    if (!tamperedRes.ok) expect(tamperedRes.status).toBe(403);

    const expiredRes = await resolveVerifiedRoundtableSeats({
      sessionId: "rt_s_expired_after_restart",
    });
    expect(expiredRes.ok).toBe(false);
    if (!expiredRes.ok) {
      expect(expiredRes.status).toBe(403);
      expect(expiredRes.code).toBe("SESSION_EXPIRED");
    }
  });
});
