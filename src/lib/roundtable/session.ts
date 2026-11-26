import type {
  DilemmaBreakdown,
  EvidenceAudit,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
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
  sources: SourceReference[];
  evidenceAudit: EvidenceAudit | null;
  runtimeMode: string;
  degradedReason: string | null;
  turns: RoundtableTurn[];
  roundIndex: number;
  leaning?: UserLeaningSnapshot;
  resonatedMap: Record<string, ResonatedPoint>;
}

export type ActiveRoundtableSessionInput = Omit<ActiveRoundtableSession, "savedAt"> & {
  savedAt?: string;
};

export const ACTIVE_SESSION_STORAGE_KEY = "jiujie_roundtable_active_session_v1";
export const ACTIVE_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

let cachedRaw: string | null = null;
let cachedParsed: ActiveRoundtableSession | null = null;
const listeners = new Set<() => void>();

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
    typeof (record.breakdown as Record<string, unknown>).summary !== "string"
  ) {
    return false;
  }
  if (!Array.isArray(record.seats) || !Array.isArray(record.sources) || !Array.isArray(record.turns)) {
    return false;
  }
  if (record.evidenceAudit !== null && typeof record.evidenceAudit !== "object") {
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
  if (
    typeof record.resonatedMap !== "object" ||
    record.resonatedMap === null ||
    Array.isArray(record.resonatedMap)
  ) {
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

export function saveActiveSession(session: ActiveRoundtableSessionInput): void {
  if (typeof window === "undefined") return;
  const normalized: ActiveRoundtableSession = {
    ...session,
    savedAt:
      session.savedAt && Number.isFinite(Date.parse(session.savedAt))
        ? session.savedAt
        : new Date().toISOString(),
  };

  try {
    const storage = window.sessionStorage;
    if (!storage) return;
    const serialized = JSON.stringify(normalized);
    storage.setItem(ACTIVE_SESSION_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = normalized;
    notify();
  } catch {
    // Ignore quota or restricted storage errors
  }
}

export function clearActiveSession(): void {
  if (typeof window === "undefined") return;
  safeRemoveStorageItem();
  cachedRaw = null;
  cachedParsed = null;
  notify();
}
