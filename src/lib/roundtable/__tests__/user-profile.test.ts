import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearUserProfile,
  EMPTY_USER_PROFILE,
  formatUserProfileSummary,
  getServerUserProfileSnapshot,
  getUserProfileSnapshot,
  saveUserProfile,
  subscribeUserProfile,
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
    expect(saved.customBio.length).toBeLessThanOrEqual(240);
    expect(formatUserProfileSummary(saved).length).toBeLessThanOrEqual(280);

    window.localStorage.setItem(USER_PROFILE_STORAGE_KEY, "{broken-json");
    expect(getUserProfileSnapshot()).toEqual(EMPTY_USER_PROFILE);
  });
});
