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

export function subscribeRoundtableHistory(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) notify();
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
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_LIST;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw);
    cachedParsed = Array.isArray(parsed) ? (parsed as SavedRoundtableRecord[]) : EMPTY_LIST;
    return cachedParsed;
  } catch {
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
}): void {
  if (typeof window === "undefined") return;
  const existing = getRoundtableHistorySnapshot();
  const entry: SavedRoundtableRecord = {
    id: `rt_${Date.now()}`,
    savedAt: new Date().toISOString(),
    dilemmaTitle: params.card.dilemmaTitle,
    options: params.options,
    seatCount: params.seatCount,
    sourceCount: params.card.sources.length,
    card: params.card,
  };
  const next = [entry, ...existing.filter((x) => x.dilemmaTitle !== entry.dilemmaTitle)].slice(
    0,
    MAX_ITEMS
  );
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
    notify();
  } catch {
    // Ignore quota errors
  }
}

export function deleteSavedRoundtable(id: string): void {
  if (typeof window === "undefined") return;
  const next = getRoundtableHistorySnapshot().filter((x) => x.id !== id);
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
    notify();
  } catch {
    // Ignore
  }
}

export function appendReturnCheckIn(id: string, newLeaningValue: number): void {
  if (typeof window === "undefined") return;
  const existing = getRoundtableHistorySnapshot();
  const clamped = Math.max(0, Math.min(100, Math.round(newLeaningValue)));
  const next = existing.map((rec) => {
    if (rec.id !== id) return rec;
    const updatedCard = buildCardWithReturnCheckIn(rec.card, clamped);
    return updatedCard ? { ...rec, card: updatedCard } : rec;
  });
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
    notify();
  } catch {
    // Ignore
  }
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
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
    notify();
  } catch {
    // Ignore
  }
  return updatedCard;
}

export function updateSavedCardActions(dilemmaTitle: string, completedIndices: number[]): void {
  if (typeof window === "undefined") return;
  const existing = getRoundtableHistorySnapshot();
  if (!existing.some((x) => x.dilemmaTitle === dilemmaTitle)) return;
  const clean = Array.from(new Set(completedIndices.filter((n) => Number.isInteger(n) && n >= 0))).sort(
    (a, b) => a - b
  );
  const next = existing.map((x) =>
    x.dilemmaTitle === dilemmaTitle ? { ...x, completedActionIndices: clean } : x
  );
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = next;
    notify();
  } catch {
    // Ignore
  }
}
