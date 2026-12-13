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
  if (typeof card.dilemmaTitle !== "string") return false;
  if (typeof card.hostNote !== "string") return false;
  if (typeof card.generatedAt !== "string") return false;
  if (!Array.isArray(card.topFactors)) return false;
  if (!Array.isArray(card.optionFits)) return false;
  if (!Array.isArray(card.commonPitfalls)) return false;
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

// Only a newly archived card can evict older records. Edits and undo must
// commit the entire list or leave the previous history untouched.
function persistHistory(records: SavedRoundtableRecord[], allowEviction = false): boolean {
  if (!allowEviction && records.length > MAX_ITEMS) return false;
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
      if (allowEviction && isQuotaExceededError(err) && candidate.length > 1) {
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

export function getRoundtableHistorySnapshot(): SavedRoundtableRecord[] {
  return readHistory() ?? EMPTY_LIST;
}

function readHistory(): SavedRoundtableRecord[] | null {
  if (typeof window === "undefined") return null;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // A temporary read failure does not mean the user's history is empty.
    return null;
  }
  try {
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
  const existing = readHistory();
  if (!existing) return null;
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
  return persistHistory(next, true) ? entry : null;
}

// A storage event from another tab may still be pending. Compare only the
// selected entry so unrelated changes never block deletion or get rolled back.
function sameRecord(a: SavedRoundtableRecord, b: SavedRoundtableRecord): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function deleteSavedRoundtable(target: string | SavedRoundtableRecord): boolean {
  const existing = readHistory();
  if (!existing) return false;
  const id = typeof target === "string" ? target : target.id;
  const matches = existing.filter((item) => item.id === id);
  if (matches.length !== 1) return false;
  if (typeof target !== "string" && !sameRecord(matches[0], target)) return false;
  return persistHistory(existing.filter((item) => item.id !== id));
}

export function restoreSavedRoundtable(record: SavedRoundtableRecord): boolean {
  if (typeof window === "undefined") return false;
  if (!isValidSavedRecord(record)) return false;
  const current = readHistory();
  if (!current) return false;
  // Repeated undo is idempotent, but must never replace newer progress.
  const matches = current.filter((item) => item.id === record.id);
  if (matches.length) return matches.length === 1 && sameRecord(matches[0], record);
  const next = [record, ...current].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return persistHistory(next);
}

export function appendReturnCheckIn(id: string, newLeaningValue: number): DecisionCard | null {
  if (typeof window === "undefined") return null;
  const existing = readHistory();
  if (!existing) return null;
  const target = existing.find((rec) => rec.id === id);
  if (!target || !target.card.leaning) return null;
  const updatedCard = buildCardWithReturnCheckIn(target.card, newLeaningValue);
  const next = existing.map((rec) => (rec.id === id ? { ...rec, card: updatedCard } : rec));
  if (!persistHistory(next)) return null;
  return updatedCard;
}

export function buildCardWithReturnCheckIn(
  card: DecisionCard,
  newValue: number
): DecisionCard {
  const prevLeaning = card.leaning;
  if (!prevLeaning) return card;
  const clamped = Math.max(0, Math.min(100, Math.round(newValue)));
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

export function getSavedCardActionsById(
  records: readonly SavedRoundtableRecord[],
  recordId: string | null
): number[] {
  // Progress belongs to one archive entry. Titles and timestamps can repeat.
  if (!recordId) return [];
  const indices = records.find((record) => record.id === recordId)?.completedActionIndices;
  return Array.isArray(indices) ? indices : [];
}

export function updateSavedCardActionsById(
  recordId: string,
  update: number[] | { index: number; checked: boolean }
): boolean {
  const existing = readHistory();
  if (!existing) return false;
  const matches = existing.filter((item) => item.id === recordId);
  if (matches.length !== 1) return false;

  // A storage event can still be pending. Apply a checkbox's explicit intent
  // to the latest record rather than replacing other tabs' progress.
  const target = matches[0];
  const current = Array.isArray(update) ? update : target.completedActionIndices ?? [];
  if (!Array.isArray(current)) return false;
  const indices = new Set(current);
  if (!Array.isArray(update)) {
    const { index, checked } = update;
    const count = target.card.nextStepActions?.length ?? 0;
    if (!Number.isInteger(index) || index < 0 || index >= count) return false;
    if (checked) indices.add(index);
    else indices.delete(index);
  }
  const clean = [...indices].filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
  const next = existing.map((x) =>
    x.id === recordId ? { ...x, completedActionIndices: clean } : x
  );
  return persistHistory(next);
}
