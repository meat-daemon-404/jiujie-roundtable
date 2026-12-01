import crypto from "node:crypto";
import { LruTtlCache } from "@/lib/cache/lru";
import { getPresetById } from "./presets";
import {
  canonicalSeatDigest,
  hasOnlyValidZhihuUrls,
  verifyRoundtableSeatsSignature,
} from "./seat-token";
import type { DilemmaBreakdown, RoundtableSeat } from "./types";

const SESSION_ID_PREFIX = "rt_s_";
const SESSION_CACHE_MAX_ENTRIES = 400;
const SESSION_CACHE_TTL_MS = 4 * 60 * 60 * 1000;

export interface ServerRoundtableSessionEntry {
  seats: RoundtableSeat[];
  breakdown?: DilemmaBreakdown;
}

const globalForSessionStore = globalThis as unknown as {
  __jiujieRoundtableSessionCache?: LruTtlCache<ServerRoundtableSessionEntry>;
};

function getSessionCache(): LruTtlCache<ServerRoundtableSessionEntry> {
  if (!globalForSessionStore.__jiujieRoundtableSessionCache) {
    globalForSessionStore.__jiujieRoundtableSessionCache =
      new LruTtlCache<ServerRoundtableSessionEntry>(
        SESSION_CACHE_MAX_ENTRIES,
        SESSION_CACHE_TTL_MS
      );
  }
  return globalForSessionStore.__jiujieRoundtableSessionCache;
}

/**
 * Persists a server-convened roundtable seat + breakdown snapshot in process memory so
 * subsequent turn/card requests can reference `sessionId` instead of echoing ~20-30 KB
 * of signed seat JSON AND cannot spoof `breakdown.rawInput` to poison numeric whitelists.
 */
export function saveServerRoundtableSession(
  seats: RoundtableSeat[],
  breakdown?: DilemmaBreakdown
): string {
  const sessionId = `${SESSION_ID_PREFIX}${crypto.randomBytes(12).toString("base64url")}`;
  getSessionCache().set(sessionId, {
    seats: structuredClone(seats.slice(0, 6)),
    ...(breakdown ? { breakdown: structuredClone(breakdown) } : {}),
  });
  return sessionId;
}

export function getServerRoundtableSession(
  sessionId: string | undefined
): ServerRoundtableSessionEntry | null {
  if (typeof sessionId !== "string" || !sessionId.startsWith(SESSION_ID_PREFIX)) {
    return null;
  }
  const hit = getSessionCache().get(sessionId);
  return hit ? structuredClone(hit) : null;
}

export function clearServerRoundtableSessionsForTests(): void {
  getSessionCache().clear();
}

export type VerifiedSeatsResolution =
  | {
      ok: true;
      seats: RoundtableSeat[];
      authoritativeBreakdown?: DilemmaBreakdown;
      trustSource: "preset" | "session" | "hmac";
    }
  | {
      ok: false;
      status: 400 | 403;
      code?: "SESSION_EXPIRED";
      error: string;
    };

/**
 * Resolves and authenticates roundtable seats (and authoritative breakdown when backed by
 * static preset or server session) across three zero-forgery paths:
 * 1. Static preset fast-path (`presetId` -> authoritative `starters.json` seats + breakdown)
 * 2. Server-side session cache (`sessionId` -> authoritative convened seats + breakdown)
 * 3. Stateless HMAC signature (`seats` + `seatSignature` -> multi-instance / post-restart fallback)
 */
export function resolveVerifiedRoundtableSeats(params: {
  presetId?: unknown;
  sessionId?: unknown;
  seats?: RoundtableSeat[];
  seatSignature?: unknown;
  emptySeatsMessage?: string;
  invalidUrlMessage?: string;
}): VerifiedSeatsResolution {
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
      if (
        !clientSeats ||
        canonicalSeatDigest(clientSeats) === canonicalSeatDigest(authoritativeSeats)
      ) {
        return {
          ok: true,
          seats: structuredClone(authoritativeSeats),
          authoritativeBreakdown: structuredClone(pack.breakdown),
          trustSource: "preset",
        };
      }
      if (
        typeof params.seatSignature === "string" &&
        verifyRoundtableSeatsSignature(clientSeats, params.seatSignature)
      ) {
        return { ok: true, seats: clientSeats, trustSource: "hmac" };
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

  if (sessionId) {
    const cached = getServerRoundtableSession(sessionId);
    if (cached && cached.seats.length > 0) {
      if (
        !clientSeats ||
        canonicalSeatDigest(clientSeats) === canonicalSeatDigest(cached.seats)
      ) {
        return {
          ok: true,
          seats: cached.seats,
          ...(cached.breakdown ? { authoritativeBreakdown: cached.breakdown } : {}),
          trustSource: "session",
        };
      }
      if (
        typeof params.seatSignature === "string" &&
        verifyRoundtableSeatsSignature(clientSeats, params.seatSignature)
      ) {
        return { ok: true, seats: clientSeats, trustSource: "hmac" };
      }
      return {
        ok: false,
        status: 403,
        error: "席位签名缺失或校验失败，请重新召集圆桌。",
      };
    }
  }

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
    !verifyRoundtableSeatsSignature(clientSeats, params.seatSignature)
  ) {
    return {
      ok: false,
      status: 403,
      error: "席位签名缺失或校验失败，请重新召集圆桌。",
    };
  }

  return { ok: true, seats: clientSeats, trustSource: "hmac" };
}
