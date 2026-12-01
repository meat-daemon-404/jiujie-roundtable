import { beforeEach, describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import { signRoundtableSeats } from "../seat-token";
import {
  clearServerRoundtableSessionsForTests,
  getServerRoundtableSession,
  resolveVerifiedRoundtableSeats,
  saveServerRoundtableSession,
} from "../session-store";
import type { RoundtableSeat } from "../types";

describe("session-store & 3-tier verified seat resolution", () => {
  beforeEach(() => {
    clearServerRoundtableSessionsForTests();
  });

  it("resolves static preset packs in 0ms with authoritative breakdown without client seats or HMAC signature", () => {
    const res = resolveVerifiedRoundtableSeats({ presetId: "ky-vs-work" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.trustSource).toBe("preset");
    expect(res.seats.length).toBe(4);
    expect(res.authoritativeBreakdown?.summary).toBeTruthy();
    expect(res.authoritativeBreakdown?.rawInput).not.toContain("年薪500万");
  });

  it("saves and resolves live sessions with authoritative seats + breakdown via server sessionId", () => {
    const pack = getPresetById("bigtech-vs-soe");
    expect(pack).toBeTruthy();
    if (!pack) return;

    const sessionId = saveServerRoundtableSession(pack.seats, pack.breakdown);
    expect(sessionId.startsWith("rt_s_")).toBe(true);
    expect(getServerRoundtableSession(sessionId)?.seats.length).toBe(4);
    expect(getServerRoundtableSession(sessionId)?.breakdown?.summary).toBe(pack.breakdown.summary);

    const res = resolveVerifiedRoundtableSeats({ sessionId });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.trustSource).toBe("session");
    expect(res.seats.length).toBe(4);
    expect(res.authoritativeBreakdown?.summary).toBe(pack.breakdown.summary);
  });

  it("rejects evil non-Zhihu URLs with 400 even when presetId or sessionId is supplied", () => {
    const pack = getPresetById("ky-vs-work");
    if (!pack) return;
    const sessionId = saveServerRoundtableSession(pack.seats);

    const evilSeats = structuredClone(pack.seats);
    evilSeats[0].experiences[0].source.url = "https://evil.example.com/phish";

    const res1 = resolveVerifiedRoundtableSeats({
      presetId: "ky-vs-work",
      seats: evilSeats,
    });
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.status).toBe(400);

    const res2 = resolveVerifiedRoundtableSeats({
      sessionId,
      seats: evilSeats,
    });
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.status).toBe(400);
  });

  it("rejects tampered quote content with 403 even when valid presetId or sessionId is supplied", () => {
    const pack = getPresetById("ky-vs-work");
    if (!pack) return;
    const sessionId = saveServerRoundtableSession(pack.seats);

    const tampered = structuredClone(pack.seats);
    tampered[0].experiences[0].quote = "伪造的知乎原话";

    const resPreset = resolveVerifiedRoundtableSeats({
      presetId: "ky-vs-work",
      seats: tampered,
    });
    expect(resPreset.ok).toBe(false);
    if (!resPreset.ok) expect(resPreset.status).toBe(403);

    const resSession = resolveVerifiedRoundtableSeats({
      sessionId,
      seats: tampered,
    });
    expect(resSession.ok).toBe(false);
    if (!resSession.ok) expect(resSession.status).toBe(403);
  });

  it("falls back cleanly to stateless HMAC verification after session cache miss", () => {
    const pack = getPresetById("sz-vs-hometown");
    if (!pack) return;
    const sig = signRoundtableSeats(pack.seats);

    const res = resolveVerifiedRoundtableSeats({
      sessionId: "rt_s_expired_after_restart",
      seats: pack.seats,
      seatSignature: sig,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.trustSource).toBe("hmac");
  });

  it("returns explicit 403 SESSION_EXPIRED when sessionId misses cache without fallback seats", () => {
    const res = resolveVerifiedRoundtableSeats({
      sessionId: "rt_s_expired_after_restart",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.code).toBe("SESSION_EXPIRED");
    }
  });

  it("returns 400 cleanly for null seats or null experiences instead of throwing", () => {
    const resNullSeat = resolveVerifiedRoundtableSeats({
      seats: [null as unknown as RoundtableSeat],
    });
    expect(resNullSeat.ok).toBe(false);
    if (!resNullSeat.ok) expect(resNullSeat.status).toBe(400);

    const pack = getPresetById("ky-vs-work");
    if (!pack) return;
    const nullExpSeats = structuredClone(pack.seats);
    nullExpSeats[0].experiences = [null as unknown as (typeof nullExpSeats)[0]["experiences"][0]];
    const resNullExp = resolveVerifiedRoundtableSeats({
      seats: nullExpSeats,
    });
    expect(resNullExp.ok).toBe(false);
    if (!resNullExp.ok) expect(resNullExp.status).toBe(400);
  });

  it("sanitizes unsigned fields and strips unknown keys on the stateless HMAC path", () => {
    const pack = getPresetById("sz-vs-hometown");
    if (!pack) return;
    const sig = signRoundtableSeats(pack.seats);

    const mutated = structuredClone(pack.seats) as Array<
      RoundtableSeat & Record<string, unknown>
    >;
    const firstSeat = mutated[0];
    const firstExp = firstSeat.experiences[0] as (typeof firstSeat.experiences)[0] &
      Record<string, unknown>;
    const firstSource = firstExp.source as (typeof firstExp.source) & Record<string, unknown>;

    // Tamper unsigned fields without altering signed digest fields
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

    const res = resolveVerifiedRoundtableSeats({
      seats: mutated,
      seatSignature: sig,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.trustSource).toBe("hmac");

    const cleanSeat = res.seats[0] as RoundtableSeat & Record<string, unknown>;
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
});
