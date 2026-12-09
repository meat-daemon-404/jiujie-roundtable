import crypto from "node:crypto";
import { LruTtlCache } from "@/lib/cache/lru";
import { getPresetById } from "./presets";
import {
  canonicalSeatDigest,
  hasOnlyValidZhihuUrls,
  verifyRoundtableSeatsSignature,
} from "./seat-token";
import type {
  DilemmaBreakdown,
  ExperienceRecord,
  RoundtableSeat,
  SourceReference,
} from "./types";

const VALID_OUTCOME_SENTIMENTS = new Set<ExperienceRecord["outcomeSentiment"]>([
  "positive",
  "mixed",
  "regret",
]);
const VALID_SOURCE_ORIGINS = new Set<NonNullable<SourceReference["origin"]>>([
  "direct_question",
  "search_supplement",
]);
const VALID_MATCH_TIERS = new Set<NonNullable<RoundtableSeat["matchTier"]>>(["high", "medium"]);

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  const chars = Array.from(trimmed);
  return chars.length <= maxLen ? trimmed : chars.slice(0, maxLen).join("");
}

function clampFiniteInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/**
 * Rebuilds clean RoundtableSeat / ExperienceRecord / SourceReference objects on the
 * stateless HMAC path so unsigned fields (source.sourceId, outcomeSentiment, numeric stats,
 * origin, personaSummary, matchTier/matchReason, unknown keys) cannot be tampered with.
 */
export function sanitizeVerifiedClientSeats(seats: RoundtableSeat[]): RoundtableSeat[] {
  return seats
    .filter((s): s is RoundtableSeat => Boolean(s) && typeof s === "object")
    .map((s): RoundtableSeat => {
      const rawExps = Array.isArray(s.experiences) ? s.experiences : [];
      const experiences: ExperienceRecord[] = rawExps
        .filter((e): e is ExperienceRecord => Boolean(e) && typeof e === "object")
        .map((e): ExperienceRecord => {
          const sourceId = typeof e.sourceId === "string" ? e.sourceId : String(e.sourceId ?? "");
          const rawSource =
            e.source && typeof e.source === "object" ? e.source : ({} as SourceReference);

          const origin =
            typeof rawSource.origin === "string" &&
            VALID_SOURCE_ORIGINS.has(rawSource.origin as NonNullable<SourceReference["origin"]>)
              ? (rawSource.origin as SourceReference["origin"])
              : undefined;

          const mentionedYear =
            typeof rawSource.mentionedYear === "number" && Number.isFinite(rawSource.mentionedYear)
              ? Math.min(2026, Math.max(2015, Math.floor(rawSource.mentionedYear)))
              : undefined;

          const source: SourceReference = {
            sourceId,
            title:
              typeof rawSource.title === "string" ? rawSource.title : String(rawSource.title ?? ""),
            url: typeof rawSource.url === "string" ? rawSource.url : String(rawSource.url ?? ""),
            authorName:
              typeof rawSource.authorName === "string"
                ? rawSource.authorName
                : String(rawSource.authorName ?? ""),
            voteUpCount: clampFiniteInt(rawSource.voteUpCount, 0, 10_000_000, 0),
            commentCount: clampFiniteInt(rawSource.commentCount, 0, 10_000_000, 0),
            authorityLevel: clampText(rawSource.authorityLevel, 32),
            excerpt:
              typeof rawSource.excerpt === "string"
                ? rawSource.excerpt
                : String(rawSource.excerpt ?? ""),
            ...(origin ? { origin } : {}),
            ...(mentionedYear !== undefined ? { mentionedYear } : {}),
          };

          const outcomeSentiment: ExperienceRecord["outcomeSentiment"] =
            typeof e.outcomeSentiment === "string" &&
            VALID_OUTCOME_SENTIMENTS.has(
              e.outcomeSentiment as ExperienceRecord["outcomeSentiment"]
            )
              ? (e.outcomeSentiment as ExperienceRecord["outcomeSentiment"])
              : "mixed";

          const credibilityScore =
            typeof e.credibilityScore === "number" && Number.isFinite(e.credibilityScore)
              ? Math.min(100, Math.max(0, e.credibilityScore))
              : 0;

          return {
            sourceId,
            isFirstPerson: Boolean(e.isFirstPerson),
            hasOutcome: Boolean(e.hasOutcome),
            chosenOption: clampText(e.chosenOption, 80),
            outcomeSentiment,
            backgroundTag: clampText(e.backgroundTag, 60),
            keyTakeaway: clampText(e.keyTakeaway, 240),
            quote: typeof e.quote === "string" ? e.quote : String(e.quote ?? ""),
            credibilityScore,
            source,
          };
        });

      const matchTier =
        typeof s.matchTier === "string" &&
        VALID_MATCH_TIERS.has(s.matchTier as NonNullable<RoundtableSeat["matchTier"]>)
          ? (s.matchTier as RoundtableSeat["matchTier"])
          : undefined;
      const matchReason = clampText(s.matchReason, 120);

      return {
        seatId: typeof s.seatId === "string" ? s.seatId : String(s.seatId ?? ""),
        label: typeof s.label === "string" ? s.label : String(s.label ?? ""),
        stanceTag: typeof s.stanceTag === "string" ? s.stanceTag : String(s.stanceTag ?? ""),
        outcomeTag: typeof s.outcomeTag === "string" ? s.outcomeTag : String(s.outcomeTag ?? ""),
        personaSummary: clampText(s.personaSummary, 240),
        experiences,
        ...(matchTier ? { matchTier } : {}),
        ...(matchReason ? { matchReason } : {}),
      };
    });
}

const SESSION_ID_PREFIX = "rt_s_";
const SESSION_CACHE_MAX_ENTRIES = 120;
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
  breakdown?: DilemmaBreakdown;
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
        verifyRoundtableSeatsSignature(clientSeats, params.seatSignature, params.breakdown)
      ) {
        const verifiedV2 = params.seatSignature.startsWith("v2.") && Boolean(params.breakdown);
        return {
          ok: true,
          seats: sanitizeVerifiedClientSeats(clientSeats),
          ...(verifiedV2 && params.breakdown ? { authoritativeBreakdown: params.breakdown } : {}),
          trustSource: "hmac",
        };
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
        verifyRoundtableSeatsSignature(clientSeats, params.seatSignature, params.breakdown)
      ) {
        const verifiedV2 = params.seatSignature.startsWith("v2.") && Boolean(params.breakdown);
        return {
          ok: true,
          seats: sanitizeVerifiedClientSeats(clientSeats),
          ...(verifiedV2 && params.breakdown ? { authoritativeBreakdown: params.breakdown } : {}),
          trustSource: "hmac",
        };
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
    !verifyRoundtableSeatsSignature(clientSeats, params.seatSignature, params.breakdown)
  ) {
    return {
      ok: false,
      status: 403,
      error: "席位签名缺失或校验失败，请重新召集圆桌。",
    };
  }

  const verifiedV2 = params.seatSignature.startsWith("v2.") && Boolean(params.breakdown);
  return {
    ok: true,
    seats: sanitizeVerifiedClientSeats(clientSeats),
    ...(verifiedV2 && params.breakdown ? { authoritativeBreakdown: params.breakdown } : {}),
    trustSource: "hmac",
  };
}
