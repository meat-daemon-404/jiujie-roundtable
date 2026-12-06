export interface UserBasicProfile {
  stageTag: string;
  budgetTag: string;
  priorityTag: string;
  customBio: string;
  updatedAt?: string;
}

export const USER_PROFILE_STORAGE_KEY = "jiujie_roundtable_user_profile_v1";

export const EMPTY_USER_PROFILE: UserBasicProfile = {
  stageTag: "",
  budgetTag: "",
  priorityTag: "",
  customBio: "",
};

export const PROFILE_STAGE_OPTIONS = [
  "在校 / 应届",
  "工作 1–3 年",
  "工作 3–5 年",
  "工作 5 年+",
] as const;

export const PROFILE_BUDGET_OPTIONS = [
  "存款紧张",
  "有半年缓冲",
  "经济较宽裕",
] as const;

export const PROFILE_PRIORITY_OPTIONS = [
  "稳妥留退路",
  "看重成长上限",
  "不想太内耗",
] as const;

export const AI_MEMORY_EXPORT_PROMPT =
  "请用 100 字以内、客观简洁地总结我的基本情况（学历/职业阶段、所在城市、经济与家庭底线、做选择时最在意和最怕踩的坑），方便我粘贴到「纠结圆桌」里作为参考背景。";

let cachedRaw: string | null = null;
let cachedParsed: UserBasicProfile = EMPTY_USER_PROFILE;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function normalizeProfile(value: unknown): UserBasicProfile {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return EMPTY_USER_PROFILE;
  }
  const rec = value as Record<string, unknown>;
  const stageTag = typeof rec.stageTag === "string" ? rec.stageTag.trim().slice(0, 24) : "";
  const budgetTag = typeof rec.budgetTag === "string" ? rec.budgetTag.trim().slice(0, 24) : "";
  const priorityTag =
    typeof rec.priorityTag === "string" ? rec.priorityTag.trim().slice(0, 24) : "";
  const customBio = typeof rec.customBio === "string" ? rec.customBio.trim().slice(0, 240) : "";
  const updatedAt = typeof rec.updatedAt === "string" ? rec.updatedAt : undefined;
  if (!stageTag && !budgetTag && !priorityTag && !customBio) {
    return EMPTY_USER_PROFILE;
  }
  return {
    stageTag,
    budgetTag,
    priorityTag,
    customBio,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function formatUserProfileSummary(profile: UserBasicProfile | null | undefined): string {
  if (!profile) return "";
  const parts = [
    profile.stageTag.trim(),
    profile.budgetTag.trim(),
    profile.priorityTag.trim(),
    profile.customBio.replace(/\s+/g, " ").trim(),
  ].filter(Boolean);
  if (parts.length === 0) return "";
  const joined = parts.join("；");
  return joined.length > 280 ? joined.slice(0, 280) : joined;
}

export function getUserProfileSnapshot(): UserBasicProfile {
  if (typeof window === "undefined") return EMPTY_USER_PROFILE;
  try {
    const raw = window.localStorage.getItem(USER_PROFILE_STORAGE_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedParsed = EMPTY_USER_PROFILE;
      return EMPTY_USER_PROFILE;
    }
    if (raw === cachedRaw) return cachedParsed;
    const parsed = normalizeProfile(JSON.parse(raw));
    cachedRaw = raw;
    cachedParsed = parsed;
    return parsed;
  } catch {
    cachedRaw = null;
    cachedParsed = EMPTY_USER_PROFILE;
    return EMPTY_USER_PROFILE;
  }
}

export function getServerUserProfileSnapshot(): UserBasicProfile {
  return EMPTY_USER_PROFILE;
}

export function subscribeUserProfile(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === USER_PROFILE_STORAGE_KEY) {
      cachedRaw = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveUserProfile(input: Omit<UserBasicProfile, "updatedAt">): UserBasicProfile {
  const normalized = normalizeProfile({
    ...input,
    updatedAt: new Date().toISOString(),
  });
  if (typeof window === "undefined") return normalized;
  try {
    if (!formatUserProfileSummary(normalized)) {
      window.localStorage.removeItem(USER_PROFILE_STORAGE_KEY);
      cachedRaw = null;
      cachedParsed = EMPTY_USER_PROFILE;
    } else {
      const serialized = JSON.stringify(normalized);
      window.localStorage.setItem(USER_PROFILE_STORAGE_KEY, serialized);
      cachedRaw = serialized;
      cachedParsed = normalized;
    }
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
  notify();
  return normalized;
}

export function clearUserProfile(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(USER_PROFILE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  cachedRaw = null;
  cachedParsed = EMPTY_USER_PROFILE;
  notify();
}
