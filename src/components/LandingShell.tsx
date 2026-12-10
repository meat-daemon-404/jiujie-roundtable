"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Moon, Sun, UserCheck, UserRound, X } from "lucide-react";
import { toast } from "@/components/ToastHost";
import { MESSAGES } from "@/lib/i18n/messages";
import {
  appendReturnCheckIn,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  restoreSavedRoundtable,
  subscribeRoundtableHistory,
} from "@/lib/roundtable/history";
import { preloadPresets, STARTER_DILEMMAS } from "@/lib/roundtable/presets-meta";
import {
  clearActiveSession,
  getActiveSessionSnapshot,
  getServerActiveSessionSnapshot,
  subscribeActiveSession,
} from "@/lib/roundtable/session";
import { extractZhihuQuestionUrl } from "@/lib/roundtable/url";
import {
  clearUserProfile,
  formatUserProfileSummary,
  getServerUserProfileSnapshot,
  getUserProfileSnapshot,
  saveUserProfile,
  subscribeUserProfile,
} from "@/lib/roundtable/user-profile";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";
import {
  LandingView,
  type CategoryFilter,
  type HotDilemmaItem,
  type OpenStarterOptions,
} from "./LandingView";
import type { InitialSessionIntent } from "./RoundtableSessionShell";
import { ZhihuAuthBadge } from "./ZhihuAuthBadge";

const RoundtableSessionShell = dynamic(
  () => import("./RoundtableSessionShell").then((m) => m.RoundtableSessionShell),
  { ssr: false }
);
const UserProfileModal = dynamic(
  () => import("./UserProfileModal").then((m) => m.UserProfileModal),
  { ssr: false }
);

const HOT_DILEMMAS_CACHE_KEY = "jiujie_hot_dilemmas_swr_v1";
const HOT_DILEMMAS_TTL_MS = 10 * 60 * 1000;

interface CachedHotDilemmas {
  savedAt: number;
  items: HotDilemmaItem[];
}

function readCachedHotDilemmas(): CachedHotDilemmas | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage?.getItem(HOT_DILEMMAS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedHotDilemmas>;
    if (typeof parsed.savedAt !== "number" || !Array.isArray(parsed.items) || parsed.items.length === 0) {
      return null;
    }
    return { savedAt: parsed.savedAt, items: parsed.items };
  } catch {
    return null;
  }
}

function writeCachedHotDilemmas(items: HotDilemmaItem[]): void {
  if (typeof window === "undefined" || items.length === 0) return;
  try {
    window.sessionStorage?.setItem(
      HOT_DILEMMAS_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), items })
    );
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function hasSessionDeepLink(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.hash.startsWith("#card=")) return true;
  const params = new URLSearchParams(window.location.search);
  return Boolean(
    params.get("starter")?.trim() ||
      params.get("q")?.trim() ||
      params.get("demo")?.trim() === "1"
  );
}

/**
 * Lightweight Stage 1 Entry Shell mounted by `src/app/page.tsx`.
 * Ships ZERO Stage 2/3 orchestration JS (`useRoundtableController`, `roundtable-reducer`,
 * `bias-mirror`, `reverse-question`, `similarity`, `useRoundtableVoice`, `RoundtableStage`,
 * `MinutesPanel`, `DecisionCardView`) on initial `/` paint, then idle-prefetches
 * `RoundtableSessionShell` for 0ms transitions.
 */
export function LandingShell() {
  const t = MESSAGES;
  const [sessionActive, setSessionActive] = useState(false);
  const [initialIntent, setInitialIntent] = useState<InitialSessionIntent | null>(null);
  const [rawInput, setRawInput] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [hotDilemmas, setHotDilemmas] = useState<HotDilemmaItem[]>([]);
  const [nightCompanion, setNightCompanion] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [oauthConfigured, setOauthConfigured] = useState<boolean | null>(null);
  const [zhihuUser, setZhihuUser] = useState<ZhihuUserProfile | null>(null);
  const [authNotice, setAuthNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const savedHistory = useSyncExternalStore(
    subscribeRoundtableHistory,
    getRoundtableHistorySnapshot,
    getServerHistorySnapshot
  );
  const activeSession = useSyncExternalStore(
    subscribeActiveSession,
    getActiveSessionSnapshot,
    getServerActiveSessionSnapshot
  );
  const userProfile = useSyncExternalStore(
    subscribeUserProfile,
    getUserProfileSnapshot,
    getServerUserProfileSnapshot
  );
  const userProfileSummary = useMemo(
    () => formatUserProfileSummary(userProfile),
    [userProfile]
  );
  const detectedQuestionUrl = useMemo(() => extractZhihuQuestionUrl(rawInput), [rawInput]);
  const filteredStarters = useMemo(
    () =>
      categoryFilter === "ALL"
        ? STARTER_DILEMMAS
        : STARTER_DILEMMAS.filter((s) => s.category === categoryFilter),
    [categoryFilter]
  );

  const zhihuHeadlineSyncedRef = useRef<string | null>(null);

  // Immediately promote to RoundtableSessionShell if URL contains a deep link (#card=, ?starter=, ?q=, ?demo=1)
  // or returning from Zhihu OAuth (?auth=ok) with an active session.
  useEffect(() => {
    if (sessionActive) return;
    if (hasSessionDeepLink()) {
      queueMicrotask(() => {
        setInitialIntent({ kind: "deeplink" });
        setSessionActive(true);
      });
      return;
    }
    const url = new URL(window.location.href);
    const auth = url.searchParams.get("auth");
    const err = url.searchParams.get("auth_error");
    if (!auth && !err) return;

    if (auth === "ok") {
      const existing = getActiveSessionSnapshot();
      if (existing && existing.seats.length > 0) {
        queueMicrotask(() => {
          setInitialIntent({ kind: "deeplink" });
          setSessionActive(true);
        });
        return;
      }
    }

    url.searchParams.delete("auth");
    url.searchParams.delete("auth_error");
    window.history.replaceState({}, "", url.pathname + url.search);
    const map: Record<string, string> = {
      unconfigured: "知乎 OAuth 凭证尚未配置，你可以继续免登录完整体验。",
      invalid_state: "登录校验已过期，请重新点击知乎账号登录。",
      missing_code: "未收到知乎授权码，已取消登录，你可以继续免登录体验。",
      exchange_failed: "知乎登录凭证交换失败，请稍后重试或继续免登录体验。",
      rate_limited: "登录请求过于频繁，请稍后再试或继续免登录体验。",
    };
    const nextNotice =
      auth === "ok"
        ? { ok: true, text: "知乎账号登录成功，欢迎入座纠结圆桌！" }
        : { ok: false, text: map[err ?? ""] || "知乎登录未完成，你可以继续免登录体验。" };
    queueMicrotask(() => setAuthNotice(nextNotice));
  }, [sessionActive]);

  // Sync Zhihu headline into local profile when logged in on Stage 1
  useEffect(() => {
    const headline = zhihuUser?.headline?.trim();
    if (!headline || zhihuHeadlineSyncedRef.current === headline) return;
    zhihuHeadlineSyncedRef.current = headline;
    const current = getUserProfileSnapshot();
    if (!formatUserProfileSummary(current)) {
      saveUserProfile({
        stageTag: "",
        budgetTag: "",
        priorityTag: "",
        customBio: headline.slice(0, 240),
      });
      toast.success("已自动同步你的知乎个人简介到基本情况");
    }
  }, [zhihuUser?.headline]);

  useEffect(() => {
    if (sessionActive) return;
    document.documentElement.classList.toggle("warm-night", nightCompanion);
    return () => {
      document.documentElement.classList.remove("warm-night");
    };
  }, [nightCompanion, sessionActive]);

  // Load Zhihu hot-list dilemmas with 0ms sessionStorage SWR + background revalidation
  useEffect(() => {
    if (sessionActive) return;
    const cached = readCachedHotDilemmas();
    if (cached) {
      queueMicrotask(() => setHotDilemmas(cached.items));
      if (Date.now() - cached.savedAt < HOT_DILEMMAS_TTL_MS) {
        return;
      }
    }
    const controller = new AbortController();
    fetch("/api/hot-dilemmas", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: HotDilemmaItem[] } | null) => {
        if (!controller.signal.aborted && d && Array.isArray(d.items)) {
          writeCachedHotDilemmas(d.items);
          setHotDilemmas(d.items);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [sessionActive]);

  // Idle-prefetch Stage 2 shell & preset JSON after Stage 1 initial paint
  useEffect(() => {
    if (sessionActive) return;
    const prefetch = () => {
      void preloadPresets().catch(() => {});
      void import("./RoundtableSessionShell");
    };
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 2200 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, 1400);
    return () => clearTimeout(timer);
  }, [sessionActive]);

  const handleAuthBadgeChange = useCallback(
    (user: ZhihuUserProfile | null, configured?: boolean) => {
      setZhihuUser(user);
      if (configured !== undefined) {
        setOauthConfigured(configured);
      }
    },
    []
  );

  const toggleNightCompanion = () => {
    setNightCompanion((prev) => {
      const next = !prev;
      toast.success(
        next
          ? "已切换「深夜暖聊」：放慢节奏，先接住情绪再慢慢理清"
          : "已切回「清醒拆账」：直击利弊与现实退路"
      );
      return next;
    });
  };

  const enterSession = (intent: InitialSessionIntent) => {
    setErrorMsg(null);
    setInitialIntent(intent);
    setSessionActive(true);
  };

  const handleAnalyze = (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string,
    preferredTopicKind?: "personal_choice" | "public_debate"
  ) => {
    const text = (inputOverride ?? rawInput).trim();
    if (text.length < 4) {
      setErrorMsg("请先写下你的纠结（至少 4 个字），或者直接粘贴一条知乎问题链接。");
      return;
    }
    enterSession({
      kind: "analyze",
      input: text,
      starterId,
      explicitQuestionUrl,
      preferredTopicKind,
    });
  };

  const handleOpenStarter = (
    starterId: string,
    directConvene: boolean,
    opts?: OpenStarterOptions
  ) => {
    enterSession({ kind: "starter", starterId, directConvene, opts });
  };

  const handleRandomStarter = () => {
    if (STARTER_DILEMMAS.length === 0) return;
    const pick = STARTER_DILEMMAS[Math.floor(Math.random() * STARTER_DILEMMAS.length)];
    enterSession({ kind: "starter", starterId: pick.id, directConvene: true });
  };

  const handleDeleteSavedCard = (id: string) => {
    const removed = savedHistory.find((item) => item.id === id);
    deleteSavedRoundtable(id);
    toast.success("已删除该圆桌档案", {
      action: {
        label: "撤销",
        onClick: () => {
          if (removed && restoreSavedRoundtable(removed)) {
            toast.success("已恢复该圆桌档案");
          }
        },
      },
    });
  };

  const handleCheckInSavedCard = (id: string, value: number) => {
    const updated = appendReturnCheckIn(id, value);
    if (updated) {
      toast.success("复盘倾向已记录，心路曲线已更新");
    } else {
      toast.error("本地存储空间不足，未能保存复盘记录");
    }
  };

  if (sessionActive) {
    return (
      <RoundtableSessionShell
        initialIntent={initialIntent}
        initialRawInput={rawInput}
        initialCategoryFilter={categoryFilter}
        initialHotDilemmas={hotDilemmas}
        initialNightCompanion={nightCompanion}
        initialZhihuUser={zhihuUser}
        initialOauthConfigured={oauthConfigured}
      />
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col">
      <a
        href="#main-content"
        className="print-hide sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0066FF] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        跳至主内容
      </a>
      {/* Sticky Full-Bleed Pure-White Zhihu Top Navigation Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
        <div className="mx-auto flex w-full max-w-[1000px] flex-col px-3.5 sm:px-6">
          <div className="flex min-h-[48px] flex-nowrap items-center justify-between gap-2 py-1 sm:min-h-[52px] sm:gap-3">
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <div
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[#0066FF] sm:h-8 sm:w-8 sm:rounded-[8px]"
              >
                <svg viewBox="0 0 32 32" width={18} height={18} fill="none" className="sm:h-5 sm:w-5">
                  <circle cx="16" cy="16" r="10.5" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="1.2" />
                  <circle cx="16" cy="16" r="5" stroke="#FFFFFF" strokeWidth="1.6" />
                  <circle cx="16" cy="4.2" r="1.7" fill="#FFFFFF" />
                  <circle cx="27.8" cy="16" r="1.7" fill="#FFFFFF" />
                  <circle cx="16" cy="27.8" r="1.7" fill="#FFFFFF" />
                  <circle cx="4.2" cy="16" r="1.7" fill="#FFFFFF" />
                </svg>
              </div>
              <div className="flex min-w-0 items-baseline gap-x-2">
                <h1 className="font-editorial truncate whitespace-nowrap text-[16px] font-bold leading-[1.2] tracking-[-0.02em] text-[#191B1F] sm:text-[20px]">
                  {t.brand}
                </h1>
                <span className="hidden text-xs font-normal text-[#8590A6] md:inline">
                  · {t.trackBadge}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 flex-nowrap items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                aria-pressed={nightCompanion}
                aria-label={nightCompanion ? "切回清醒拆账" : "切换到深夜暖聊"}
                title={
                  nightCompanion
                    ? "当前为深夜暖聊氛围，点击切回清醒拆账"
                    : "切换到深夜暖聊氛围"
                }
                onClick={toggleNightCompanion}
                className={`tactile-btn inline-flex h-8 w-8 items-center justify-center rounded-md border sm:hidden ${
                  nightCompanion
                    ? "border-[#E8C58E] bg-[#FFF8EB] text-[#9A5B00]"
                    : "border-[#EBEBEB] bg-white text-[#646A73]"
                }`}
              >
                {nightCompanion ? (
                  <Sun className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-pressed={nightCompanion}
                title={
                  nightCompanion
                    ? "当前为深夜暖聊氛围（暖色台灯纸感 + 温和陪聊语气），点击切回清醒拆账"
                    : "切换到深夜暖聊氛围：暖色台灯护眼纸感 + 温和接住情绪的陪聊节奏"
                }
                onClick={toggleNightCompanion}
                className={`tactile-btn hidden min-h-8 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium sm:inline-flex sm:px-2.5 ${
                  nightCompanion
                    ? "border-[#E8C58E] bg-[#FFF8EB] text-[#9A5B00] hover:bg-[#FEF0D4]"
                    : "border-[#EBEBEB] bg-white text-[#646A73] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                }`}
              >
                {nightCompanion ? (
                  <Sun className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                )}
                <span>{nightCompanion ? "深夜暖聊中" : "深夜暖聊"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium sm:gap-1.5 sm:px-2.5 ${
                  userProfileSummary
                    ? "border-[#DCE8FF] bg-[#F5F9FF] text-[#0066FF] hover:bg-[#EAF2FF]"
                    : "border-[#EBEBEB] bg-white text-[#646A73] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                }`}
              >
                {userProfileSummary ? (
                  <UserCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <UserRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                )}
                <span className="sm:hidden">{userProfileSummary ? "底牌" : "档案"}</span>
                <span className="hidden sm:inline">{userProfileSummary ? "我的情况" : "个人档案"}</span>
              </button>
              <div className="shrink-0">
                <ZhihuAuthBadge onAuthChange={handleAuthBadgeChange} />
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-2 px-0 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-6 sm:py-4">
        <main id="main-content" className="flex flex-1 flex-col gap-2 sm:gap-4">
          {authNotice && (
            <div
              role="status"
              className={`print-hide mx-3 flex items-center justify-between gap-3 rounded-2xl border px-4 py-2 text-xs font-medium sm:mx-0 ${
                authNotice.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <span>{authNotice.text}</span>
              <button
                type="button"
                aria-label="关闭登录提示"
                onClick={() => setAuthNotice(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg opacity-70 transition-[background-color,opacity] hover:bg-black/5 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="print-hide mx-3 flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:mx-0"
            >
              <span className="min-w-0 flex-1 leading-relaxed">{errorMsg}</span>
              <button
                type="button"
                aria-label="关闭错误提示"
                onClick={() => setErrorMsg(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-700/80 transition-colors hover:bg-rose-100 hover:text-rose-950"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          )}

          <LandingView
            kanshanMood="wave"
            rawInput={rawInput}
            detectedQuestionUrl={detectedQuestionUrl}
            loadingText={null}
            isBusy={false}
            activeSession={activeSession}
            savedHistory={savedHistory}
            categoryFilter={categoryFilter}
            filteredStarters={filteredStarters}
            hotDilemmas={hotDilemmas}
            onChangeRawInput={(val) => {
              if (errorMsg) setErrorMsg(null);
              setRawInput(val);
            }}
            onAnalyze={handleAnalyze}
            onRandomStarter={handleRandomStarter}
            onResumeActiveSession={() => enterSession({ kind: "resume" })}
            onClearActiveSession={clearActiveSession}
            onOpenSavedCard={(card, recordId) =>
              enterSession({ kind: "saved_card", card, recordId })
            }
            onDeleteSavedCard={handleDeleteSavedCard}
            onCheckInSavedCard={handleCheckInSavedCard}
            onChangeCategoryFilter={setCategoryFilter}
            onOpenStarter={handleOpenStarter}
            userProfileSummary={userProfileSummary}
            onOpenUserProfile={() => setShowProfileModal(true)}
            isZhihuLoggedIn={Boolean(zhihuUser)}
            zhihuUserName={zhihuUser?.fullname || null}
            zhihuHeadline={zhihuUser?.headline || null}
          />
        </main>

        <footer className="mt-auto border-t border-[#EBEBEB] px-4 pt-4 pb-2 text-center text-[11px] leading-relaxed text-[#8590A6] sm:px-0">
          2026 知乎黑客松 S3 · 纠结圆桌 · 内容基于知乎开放能力整理，仅供参考 · 刘看山形象版权归知乎所有
        </footer>

        {showProfileModal && (
          <UserProfileModal
            open={showProfileModal}
            initialProfile={userProfile}
            zhihuHeadline={zhihuUser?.headline || null}
            isZhihuLoggedIn={Boolean(zhihuUser)}
            onSave={(next) => {
              const saved = saveUserProfile(next);
              const summary = formatUserProfileSummary(saved);
              toast.success(
                summary
                  ? "已记住你的基本情况，开桌时将自动带入"
                  : "已清空个人档案"
              );
            }}
            onClear={() => {
              clearUserProfile();
              toast("已清空本地个人档案");
            }}
            onClose={() => setShowProfileModal(false)}
          />
        )}
      </div>
    </div>
  );
}
