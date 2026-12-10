import type {
  DilemmaBreakdown,
  EvidenceAudit,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  ShockTestSummary,
  SourceReference,
  UserLeaningSnapshot,
} from "./types";

export interface ActiveRoundtableSession {
  savedAt: string;
  stage: "breakdown" | "roundtable";
  rawInput: string;
  selectedStarterId?: string;
  followUpNote: string;
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  seatSignature?: string;
  serverSessionId?: string;
  sources: SourceReference[];
  evidenceAudit: EvidenceAudit | null;
  runtimeMode: string;
  degradedReason: string | null;
  turns: RoundtableTurn[];
  roundIndex: number;
  leaning?: UserLeaningSnapshot;
  resonatedMap: Record<string, ResonatedPoint>;
  activeShockTitle?: string | null;
  seatShockTags?: Record<string, { badge: string; tone: "shield" | "warn" | "honest" | "neutral" }>;
  testedShocks?: ShockTestSummary[];
  clashPair?: { fromIdx: number; toIdx: number; label?: string } | null;
  dismissedBiasKeys?: string[];
  leaningTouched?: boolean;
  includeZhida?: boolean;
}

export type ActiveRoundtableSessionInput = Omit<ActiveRoundtableSession, "savedAt"> & {
  savedAt?: string;
};

export const ACTIVE_SESSION_STORAGE_KEY = "jiujie_roundtable_active_session_v1";
export const ACTIVE_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

let cachedRaw: string | null = null;
let cachedParsed: ActiveRoundtableSession | null = null;
let clearVersion = 0;
const listeners = new Set<() => void>();

export function getActiveSessionClearVersion(): number {
  return clearVersion;
}

function notify() {
  for (const listener of listeners) listener();
}

function isSessionExpired(session: ActiveRoundtableSession, now: number = Date.now()): boolean {
  const savedAtMs = Date.parse(session.savedAt);
  if (!Number.isFinite(savedAtMs)) return true;
  return now - savedAtMs >= ACTIVE_SESSION_TTL_MS;
}

function isValidActiveSession(value: unknown): value is ActiveRoundtableSession {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;

  if (typeof record.savedAt !== "string" || !Number.isFinite(Date.parse(record.savedAt))) {
    return false;
  }
  if (record.stage !== "breakdown" && record.stage !== "roundtable") {
    return false;
  }
  if (typeof record.rawInput !== "string" || typeof record.followUpNote !== "string") {
    return false;
  }
  if (
    typeof record.breakdown !== "object" ||
    record.breakdown === null ||
    Array.isArray(record.breakdown)
  ) {
    return false;
  }
  const breakdown = record.breakdown as Record<string, unknown>;
  if (
    typeof breakdown.summary !== "string" ||
    typeof breakdown.rawInput !== "string" ||
    !Array.isArray(breakdown.options) ||
    !breakdown.options.every((item) => typeof item === "string") ||
    !Array.isArray(breakdown.keyFactors) ||
    !breakdown.keyFactors.every((item) => typeof item === "string")
  ) {
    return false;
  }
  if (!Array.isArray(record.seats) || !Array.isArray(record.sources) || !Array.isArray(record.turns)) {
    return false;
  }
  if (
    !record.seats.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        !Array.isArray(item) &&
        typeof (item as Record<string, unknown>).seatId === "string" &&
        typeof (item as Record<string, unknown>).label === "string" &&
        Array.isArray((item as Record<string, unknown>).experiences)
    )
  ) {
    return false;
  }
  if (
    !record.turns.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        !Array.isArray(item) &&
        typeof (item as Record<string, unknown>).turnId === "string" &&
        typeof (item as Record<string, unknown>).content === "string" &&
        Array.isArray((item as Record<string, unknown>).citedSourceIds)
    )
  ) {
    return false;
  }
  if (
    record.evidenceAudit !== null &&
    (typeof record.evidenceAudit !== "object" || Array.isArray(record.evidenceAudit))
  ) {
    return false;
  }
  if (typeof record.runtimeMode !== "string") {
    return false;
  }
  if (record.degradedReason !== null && typeof record.degradedReason !== "string") {
    return false;
  }
  if (typeof record.roundIndex !== "number" || !Number.isFinite(record.roundIndex)) {
    return false;
  }
  if (record.leaning !== undefined) {
    if (
      typeof record.leaning !== "object" ||
      record.leaning === null ||
      Array.isArray(record.leaning)
    ) {
      return false;
    }
    const leaning = record.leaning as Record<string, unknown>;
    if (
      typeof leaning.initialValue !== "number" ||
      !Number.isFinite(leaning.initialValue) ||
      typeof leaning.currentValue !== "number" ||
      !Number.isFinite(leaning.currentValue) ||
      typeof leaning.leftOption !== "string" ||
      typeof leaning.rightOption !== "string" ||
      (leaning.history !== undefined && !Array.isArray(leaning.history))
    ) {
      return false;
    }
  }
  if (
    typeof record.resonatedMap !== "object" ||
    record.resonatedMap === null ||
    Array.isArray(record.resonatedMap)
  ) {
    return false;
  }
  if (
    record.serverSessionId !== undefined &&
    typeof record.serverSessionId !== "string"
  ) {
    return false;
  }
  if (
    record.activeShockTitle !== undefined &&
    record.activeShockTitle !== null &&
    typeof record.activeShockTitle !== "string"
  ) {
    return false;
  }
  if (
    record.seatShockTags !== undefined &&
    (typeof record.seatShockTags !== "object" ||
      record.seatShockTags === null ||
      Array.isArray(record.seatShockTags))
  ) {
    return false;
  }
  if (
    record.testedShocks !== undefined &&
    (!Array.isArray(record.testedShocks) ||
      !record.testedShocks.every(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as Record<string, unknown>).title === "string" &&
          Array.isArray((item as Record<string, unknown>).reactions)
      ))
  ) {
    return false;
  }
  if (
    record.clashPair !== undefined &&
    record.clashPair !== null &&
    (typeof record.clashPair !== "object" ||
      Array.isArray(record.clashPair) ||
      typeof (record.clashPair as Record<string, unknown>).fromIdx !== "number" ||
      typeof (record.clashPair as Record<string, unknown>).toIdx !== "number")
  ) {
    return false;
  }
  if (
    record.dismissedBiasKeys !== undefined &&
    (!Array.isArray(record.dismissedBiasKeys) ||
      !record.dismissedBiasKeys.every((item) => typeof item === "string"))
  ) {
    return false;
  }
  if (record.leaningTouched !== undefined && typeof record.leaningTouched !== "boolean") {
    return false;
  }
  if (record.includeZhida !== undefined && typeof record.includeZhida !== "boolean") {
    return false;
  }

  return true;
}

function safeRemoveStorageItem(): void {
  try {
    window.sessionStorage?.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function subscribeActiveSession(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACTIVE_SESSION_STORAGE_KEY || e.key === null) {
      cachedRaw = null;
      cachedParsed = null;
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function getActiveSessionSnapshot(): ActiveRoundtableSession | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.sessionStorage;
    if (!storage) return null;

    const raw = storage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedParsed = null;
      return null;
    }

    if (raw === cachedRaw && cachedParsed) {
      if (isSessionExpired(cachedParsed)) {
        safeRemoveStorageItem();
        cachedRaw = null;
        cachedParsed = null;
        return null;
      }
      return cachedParsed;
    }

    if (raw === cachedRaw && cachedParsed === null) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isValidActiveSession(parsed) || isSessionExpired(parsed)) {
      safeRemoveStorageItem();
      cachedRaw = null;
      cachedParsed = null;
      return null;
    }

    cachedRaw = raw;
    cachedParsed = parsed;
    return cachedParsed;
  } catch {
    safeRemoveStorageItem();
    cachedRaw = null;
    cachedParsed = null;
    return null;
  }
}

export function getServerActiveSessionSnapshot(): null {
  return null;
}

export function saveActiveSession(
  session: ActiveRoundtableSessionInput,
  options?: { notifySubscribers?: boolean; expectedClearVersion?: number }
): boolean {
  if (typeof window === "undefined") return false;
  if (
    options?.expectedClearVersion !== undefined &&
    options.expectedClearVersion !== clearVersion
  ) {
    return false;
  }
  const shouldNotify = options?.notifySubscribers ?? true;
  const normalized: ActiveRoundtableSession = {
    ...session,
    savedAt:
      session.savedAt && Number.isFinite(Date.parse(session.savedAt))
        ? session.savedAt
        : new Date().toISOString(),
  };

  try {
    const storage = window.sessionStorage;
    if (!storage) return false;
    const serialized = JSON.stringify(normalized);
    storage.setItem(ACTIVE_SESSION_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = normalized;
    if (shouldNotify) {
      notify();
    }
    return true;
  } catch {
    // Clear stale session so quota or restricted storage failures never leave an outdated topic behind
    safeRemoveStorageItem();
    cachedRaw = null;
    cachedParsed = null;
    if (shouldNotify) {
      notify();
    }
    return false;
  }
}

export function clearActiveSession(): void {
  clearVersion += 1;
  if (typeof window === "undefined") return;
  safeRemoveStorageItem();
  cachedRaw = null;
  cachedParsed = null;
  notify();
}
