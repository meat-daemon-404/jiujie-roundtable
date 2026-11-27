import type { DecisionCard, SavedRoundtableRecord } from "./types";

const STORAGE_KEY = "jiujie_roundtable_history_v1";
const MAX_ITEMS = 12;
const EMPTY_LIST: SavedRoundtableRecord[] = [];

let cachedRaw: string | null = null;
let cachedParsed: SavedRoundtableRecord[] = EMPTY_LIST;
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

function safeRemoveHistoryStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function isValidSavedRecord(item: unknown): item is SavedRoundtableRecord {
  if (typeof item !== "object" || item === null || Array.isArray(item)) return false;
  const record = item as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.trim().length === 0) return false;
  if (typeof record.dilemmaTitle !== "string" || record.dilemmaTitle.trim().length === 0) {
    return false;
  }
  if (typeof record.card !== "object" || record.card === null || Array.isArray(record.card)) {
    return false;
  }
  const card = record.card as Record<string, unknown>;
  if (!Array.isArray(card.sources)) return false;
  return true;
}

function isQuotaExceededError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const maybeErr = err as { name?: unknown; code?: unknown };
  return (
    maybeErr.name === "QuotaExceededError" ||
    maybeErr.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    maybeErr.code === 22
  );
}

function persistHistory(records: SavedRoundtableRecord[]): boolean {
  let candidate = records.slice(0, MAX_ITEMS);
  while (true) {
    try {
      const serialized = JSON.stringify(candidate);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      cachedRaw = serialized;
      cachedParsed = candidate;
      notify();
      return true;
    } catch (err) {
      if (isQuotaExceededError(err) && candidate.length > 1) {
        candidate = candidate.slice(0, candidate.length - 1);
        continue;
      }
      return false;
    }
  }
}

export function subscribeRoundtableHistory(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedRaw = null;
      cachedParsed = EMPTY_LIST;
      notify();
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

export function getRoundtableHistorySnapshot(): SavedRoundtableRecord[] {
  if (typeof window === "undefined") return EMPTY_LIST;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedParsed = EMPTY_LIST;
      return cachedParsed;
    }
    if (raw === cachedRaw) return cachedParsed;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      safeRemoveHistoryStorage();
      cachedRaw = null;
      cachedParsed = EMPTY_LIST;
      return EMPTY_LIST;
    }
    const valid = parsed.filter(isValidSavedRecord);
    cachedRaw = raw;
    cachedParsed = valid;
    return cachedParsed;
  } catch {
    safeRemoveHistoryStorage();
    cachedRaw = null;
    cachedParsed = EMPTY_LIST;
    return EMPTY_LIST;
  }
}

export function getServerHistorySnapshot(): SavedRoundtableRecord[] {
  return EMPTY_LIST;
}

export function saveRoundtableCard(params: {
  card: DecisionCard;
  options: string[];
  seatCount: number;
}): SavedRoundtableRecord | null {
  if (typeof window === "undefined") return null;
  const existing = getRoundtableHistorySnapshot();
  const suffix = Math.random().toString(36).slice(2, 6);
  const entry: SavedRoundtableRecord = {
    id: `rt_${Date.now()}_${suffix}`,
    savedAt: new Date().toISOString(),
    dilemmaTitle: params.card.dilemmaTitle,
    options: params.options,
    seatCount: params.seatCount,
    sourceCount: params.card.sources.length,
    card: params.card,
  };
  const next = [entry, ...existing].slice(0, MAX_ITEMS);
  return persistHistory(next) ? entry : null;
}

export function deleteSavedRoundtable(id: string): void {
  if (typeof window === "undefined") return;
  const next = getRoundtableHistorySnapshot().filter((x) => x.id !== id);
  persistHistory(next);
}

export function appendReturnCheckIn(id: string, newLeaningValue: number): DecisionCard | null {
  if (typeof window === "undefined") return null;
  const existing = getRoundtableHistorySnapshot();
  const target = existing.find((rec) => rec.id === id);
  if (!target) return null;
  const clamped = Math.max(0, Math.min(100, Math.round(newLeaningValue)));
  const updatedCard = buildCardWithReturnCheckIn(target.card, clamped);
  if (!updatedCard) return null;
  const next = existing.map((rec) => (rec.id === id ? { ...rec, card: updatedCard } : rec));
  persistHistory(next);
  return updatedCard;
}

export function buildCardWithReturnCheckIn(
  card: DecisionCard,
  newLeaningValue: number
): DecisionCard | null {
  const prevLeaning = card.leaning;
  if (!prevLeaning) return null;
  const clamped = Math.max(0, Math.min(100, Math.round(newLeaningValue)));
  const baseHistory = prevLeaning.history?.length
    ? prevLeaning.history
    : [
        { label: "开桌前", value: prevLeaning.initialValue },
        { label: "散会", value: prevLeaning.currentValue },
      ];
  const withoutPrevReturn = baseHistory.filter((h) => h.label !== "回访复盘");
  const updatedLeaning = {
    ...prevLeaning,
    currentValue: clamped,
    history: [...withoutPrevReturn, { label: "回访复盘", value: clamped }],
  };
  return {
    ...card,
    leaning: updatedLeaning,
    leaningShiftSummary: `开桌 ${prevLeaning.initialValue}% → 回访复盘 ${clamped}%（更靠近「${clamped < 45 ? prevLeaning.leftOption : clamped > 55 ? prevLeaning.rightOption : "折中观察"}」）`,
  };
}

export function appendReturnCheckInByTitle(
  dilemmaTitle: string,
  newLeaningValue: number
): DecisionCard | null {
  if (typeof window === "undefined") return null;
  const existing = getRoundtableHistorySnapshot();
  const target = existing.find((rec) => rec.dilemmaTitle === dilemmaTitle);
  if (!target) return null;
  const updatedCard = buildCardWithReturnCheckIn(target.card, newLeaningValue);
  if (!updatedCard) return null;
  const next = existing.map((rec) =>
    rec.id === target.id ? { ...rec, card: updatedCard } : rec
  );
  persistHistory(next);
  return updatedCard;
}

export function updateSavedCardActionsById(
  recordId: string,
  completedIndices: number[]
): boolean {
  if (typeof window === "undefined") return false;
  const existing = getRoundtableHistorySnapshot();
  if (!existing.some((x) => x.id === recordId)) return false;
  const clean = Array.from(
    new Set(completedIndices.filter((n) => Number.isInteger(n) && n >= 0))
  ).sort((a, b) => a - b);
  const next = existing.map((x) =>
    x.id === recordId ? { ...x, completedActionIndices: clean } : x
  );
  return persistHistory(next);
}

export function updateSavedCardActions(dilemmaTitle: string, completedIndices: number[]): void {
  if (typeof window === "undefined") return;
  const existing = getRoundtableHistorySnapshot();
  if (!existing.some((x) => x.dilemmaTitle === dilemmaTitle)) return;
  const clean = Array.from(
    new Set(completedIndices.filter((n) => Number.isInteger(n) && n >= 0))
  ).sort((a, b) => a - b);
  const next = existing.map((x) =>
    x.dilemmaTitle === dilemmaTitle ? { ...x, completedActionIndices: clean } : x
  );
  persistHistory(next);
}
