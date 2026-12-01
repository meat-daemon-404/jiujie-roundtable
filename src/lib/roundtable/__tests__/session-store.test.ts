import { beforeEach, describe, expect, it } from "vitest";
import { getPresetById } from "../presets";
import { signRoundtableSeats } from "../seat-token";
import {
  clearServerRoundtableSessionsForTests,
  getServerRoundtableSession,
  resolveVerifiedRoundtableSeats,
  saveServerRoundtableSession,
} from "../session-store";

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
});
