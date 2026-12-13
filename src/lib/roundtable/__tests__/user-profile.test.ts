import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearUserProfile,
  EMPTY_USER_PROFILE,
  formatUserProfileSummary,
  getServerUserProfileSnapshot,
  getUserProfileSnapshot,
  saveUserProfile,
  subscribeUserProfile,
  syncZhihuHeadline,
  USER_PROFILE_STORAGE_KEY,
} from "../user-profile";

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  vi.stubGlobal("window", {
    localStorage: mockStorage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  return store;
}

describe("user-profile local store", () => {
  beforeEach(() => {
    installMockLocalStorage();
    clearUserProfile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns empty profile on server and clean storage", () => {
    expect(getServerUserProfileSnapshot()).toEqual(EMPTY_USER_PROFILE);
    expect(getUserProfileSnapshot()).toEqual(EMPTY_USER_PROFILE);
    expect(formatUserProfileSummary(EMPTY_USER_PROFILE)).toBe("");
  });

  it("saves, formats, and notifies subscribers cleanly", () => {
    const listener = vi.fn();
    const unsub = subscribeUserProfile(listener);

    const saved = saveUserProfile({
      stageTag: "工作 1–3 年",
      budgetTag: "存款紧张",
      priorityTag: "稳妥留退路",
      customBio: "深圳前端，不想长期 996，家里催回省会",
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(getUserProfileSnapshot()).toEqual(saved);
    expect(formatUserProfileSummary(saved)).toBe(
      "工作 1–3 年；存款紧张；稳妥留退路；深圳前端，不想长期 996，家里催回省会"
    );

    clearUserProfile();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getUserProfileSnapshot()).toEqual(EMPTY_USER_PROFILE);
    unsub();
  });

  it("caps overly long bios and recovers gracefully from corrupted JSON", () => {
    const longBio = "测".repeat(400);
    const saved = saveUserProfile({
      stageTag: "在校 / 应届",
      budgetTag: "",
      priorityTag: "",
      customBio: longBio,
    });
    expect(saved).not.toBeNull();
    expect(saved!.customBio.length).toBeLessThanOrEqual(240);
    expect(formatUserProfileSummary(saved).length).toBeLessThanOrEqual(280);

    window.localStorage.setItem(USER_PROFILE_STORAGE_KEY, "{broken-json");
    expect(getUserProfileSnapshot()).toEqual(EMPTY_USER_PROFILE);
  });

  it("keeps the last saved profile and notifies only after retrying a failed write", () => {
    const saved = saveUserProfile({ ...EMPTY_USER_PROFILE, customBio: "原稿" });
    const listener = vi.fn();
    const unsub = subscribeUserProfile(listener);
    try {
      const draft = { ...EMPTY_USER_PROFILE, customBio: "新稿" };
      vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {
        throw new DOMException("No space", "QuotaExceededError");
      });
      expect(saveUserProfile(draft)).toBeNull();
      expect(getUserProfileSnapshot()).toBe(saved);
      expect(listener).not.toHaveBeenCalled();
      expect(saveUserProfile(draft)).toMatchObject(draft);
      expect(getUserProfileSnapshot()).toMatchObject(draft);
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsub();
    }
  });

  it("treats empty saves and explicit clears alike when removal is blocked", () => {
    const saved = saveUserProfile({ ...EMPTY_USER_PROFILE, customBio: "原稿" });
    const listener = vi.fn();
    const unsub = subscribeUserProfile(listener);
    try {
      const remove = vi.spyOn(window.localStorage, "removeItem").mockImplementation(() => {
        throw new DOMException("Blocked", "SecurityError");
      });
      expect(clearUserProfile()).toBe(false);
      expect(saveUserProfile({ ...EMPTY_USER_PROFILE, customBio: "  " })).toBeNull();
      expect(getUserProfileSnapshot()).toBe(saved);
      expect(listener).not.toHaveBeenCalled();
      remove.mockRestore();
      expect(clearUserProfile()).toBe(true);
      expect(getUserProfileSnapshot()).toBe(EMPTY_USER_PROFILE);
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsub();
    }
  });

  it("does not report success if the browser silently ignores a change", () => {
    const saved = saveUserProfile({ ...EMPTY_USER_PROFILE, customBio: "原稿" });
    vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {});
    expect(saveUserProfile({ ...EMPTY_USER_PROFILE, customBio: "新稿" })).toBeNull();
    vi.spyOn(window.localStorage, "removeItem").mockImplementationOnce(() => {});
    expect(clearUserProfile()).toBe(false);
    expect(getUserProfileSnapshot()).toBe(saved);
  });

  it("does not overwrite an unreadable profile or claim a failed headline import", () => {
    vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("Blocked");
    });
    expect(syncZhihuHeadline("简介")).toBe("failed");
    expect(syncZhihuHeadline("简介")).toBe("saved");
    vi.spyOn(window.localStorage, "getItem").mockImplementationOnce(() => {
      throw new Error("Blocked");
    });
    expect(syncZhihuHeadline("新简介")).toBe("failed");
    expect(syncZhihuHeadline("新简介")).toBe("skipped");
    expect(getUserProfileSnapshot().customBio).toBe("简介");
  });

  it("does not claim persistence without a browser", () => {
    vi.stubGlobal("window", undefined);
    expect(saveUserProfile({ ...EMPTY_USER_PROFILE, customBio: "新稿" })).toBeNull();
    expect(clearUserProfile()).toBe(false);
  });
});
