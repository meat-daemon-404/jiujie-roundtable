"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject } from "react";
import { toast } from "@/components/ToastHost";
import type { HotDilemmaItem } from "@/components/LandingView";
import { isKnownStarterId } from "./presets-meta";
import type { RoundtableAction, RoundtableState } from "./roundtable-reducer";
import {
  getActiveSessionClearVersion,
  saveActiveSession,
  type ActiveRoundtableSessionInput,
} from "./session";

const HOT_DILEMMAS_CACHE_KEY = "jiujie_hot_dilemmas_swr_v1";
const HOT_DILEMMAS_TTL_MS = 10 * 60 * 1000;
const SESSION_SAVE_DEBOUNCE_MS = 500;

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

export interface RoundtableEffectsParams {
  state: RoundtableState;
  dispatch: Dispatch<RoundtableAction>;
  voiceSpeakingTurnId: string | null;
  voiceStopRef: MutableRefObject<() => void>;
  onInterruptStreamRef?: MutableRefObject<() => void>;
  deepLinkAppliedRef: MutableRefObject<boolean>;
  openStarterRef: MutableRefObject<(starterId: string, directConvene: boolean) => void>;
  clearVersionRef?: MutableRefObject<number>;
  isExternalModalOpen?: boolean;
}

/**
 * Encapsulates side-effect hooks for the roundtable shell:
 * - Active session snapshot persistence (supports 0ms preset, live sessionId, and HMAC modes)
 * - Zhihu OAuth redirect status notice parsing
 * - Deep-link (`?starter=`, `?q=`, `?demo=1`) hydration (React 19 Strict Mode safe)
 * - Global Escape shortcut (closes context drawer, clears target seat, stops voice)
 * - Zhihu hot-list dilemma loader
 * - Smooth scroll-to-top on stage transitions (respects prefers-reduced-motion)
 */
export function useRoundtableEffects({
  state,
  dispatch,
  voiceSpeakingTurnId,
  voiceStopRef,
  onInterruptStreamRef,
  deepLinkAppliedRef,
  openStarterRef,
  clearVersionRef,
  isExternalModalOpen = false,
}: RoundtableEffectsParams) {
  const {
    stage,
    breakdown,
    seats,
    seatSignature,
    serverSessionId,
    sources,
    evidenceAudit,
    runtimeMode,
    degradedReason,
    turns,
    roundIndex,
    leaning,
    leaningTouched,
    includeZhida,
    resonatedMap,
    activeShockTitle,
    seatShockTags,
    testedShocks,
    clashPair,
    dismissedBiasKeys,
    rawInput,
    selectedStarterId,
    userContext,
    pendingStream,
    streamingTurnId,
    loadingText,
    sourceModal,
    showContextDrawer,
    targetSeatId,
  } = state;

  // 1. Pure trailing 500ms debounced active session persistence; sync flush ONLY on pagehide / visibilitychange(hidden)
  //    Gated by monotonic clearVersionRef + session clearVersion so clearActiveSession() never ghost-resurrects.
  const pendingSessionRef = useRef<{
    payload: ActiveRoundtableSessionInput;
    clearVersion: number;
    localClearVersion: number;
  } | null>(null);
  useEffect(() => {
    const hasAuthHandle = Boolean(selectedStarterId || serverSessionId || seatSignature);
    if (
      stage !== "roundtable" ||
      !breakdown ||
      seats.length === 0 ||
      !hasAuthHandle ||
      pendingStream ||
      streamingTurnId ||
      loadingText
    ) {
      pendingSessionRef.current = null;
      return;
    }
    const payload: ActiveRoundtableSessionInput = {
      stage: "roundtable",
      rawInput,
      selectedStarterId,
      followUpNote: userContext,
      breakdown,
      seats,
      seatSignature,
      serverSessionId,
      sources,
      evidenceAudit,
      runtimeMode,
      degradedReason,
      turns,
      roundIndex,
      leaning,
      leaningTouched,
      includeZhida,
      resonatedMap,
      activeShockTitle,
      seatShockTags,
      testedShocks,
      clashPair,
      dismissedBiasKeys,
    };
    const scheduledClearVersion = getActiveSessionClearVersion();
    const scheduledLocalClearVersion = clearVersionRef?.current ?? 0;
    pendingSessionRef.current = {
      payload,
      clearVersion: scheduledClearVersion,
      localClearVersion: scheduledLocalClearVersion,
    };

    const flushPending = () => {
      const pending = pendingSessionRef.current;
      if (!pending) return;
      pendingSessionRef.current = null;
      if (
        (clearVersionRef && clearVersionRef.current !== pending.localClearVersion) ||
        getActiveSessionClearVersion() !== pending.clearVersion
      ) {
        return;
      }
      saveActiveSession(pending.payload, {
        notifySubscribers: false,
        expectedClearVersion: pending.clearVersion,
      });
    };

    const timer = setTimeout(flushPending, SESSION_SAVE_DEBOUNCE_MS);
    const onVisibilityChange = () => {
      if (document.hidden) flushPending();
    };
    window.addEventListener("pagehide", flushPending);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      // NEVER call flushPending() in effect cleanup: it defeats trailing debounce and resurrects cleared sessions.
      clearTimeout(timer);
      window.removeEventListener("pagehide", flushPending);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    stage,
    breakdown,
    seats,
    seatSignature,
    serverSessionId,
    sources,
    evidenceAudit,
    runtimeMode,
    degradedReason,
    turns,
    roundIndex,
    leaning,
    leaningTouched,
    includeZhida,
    resonatedMap,
    activeShockTitle,
    seatShockTags,
    testedShocks,
    clashPair,
    dismissedBiasKeys,
    rawInput,
    selectedStarterId,
    userContext,
    pendingStream,
    streamingTurnId,
    loadingText,
    clearVersionRef,
  ]);

  // 2. Parse OAuth callback URL flags once on mount
  useEffect(() => {
    const url = new URL(window.location.href);
    const auth = url.searchParams.get("auth");
    const err = url.searchParams.get("auth_error");
    if (!auth && !err) return;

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

    queueMicrotask(() => dispatch({ type: "PATCH", patch: { authNotice: nextNotice } }));
  }, [dispatch]);

  // 3. Apply shareable deep links (#card=, ?starter=, ?q=, ?demo=1) safely under React 19 Strict Mode
  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    const url = new URL(window.location.href);
    const sharedHash = window.location.hash;
    const hasSharedCardHash = sharedHash.startsWith("#card=");
    const starterParam = url.searchParams.get("starter")?.trim();
    const queryParam = url.searchParams.get("q")?.trim();
    const demoParam = url.searchParams.get("demo")?.trim();
    if (!hasSharedCardHash && !starterParam && !queryParam && demoParam !== "1") return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        if (cancelled || deepLinkAppliedRef.current) return;

        let sharedCard = null;
        if (hasSharedCardHash) {
          try {
            const { decodeSharedCardFromHash } = await import("./card-share");
            sharedCard = decodeSharedCardFromHash(sharedHash);
          } catch {
            sharedCard = null;
          }
          if (cancelled || deepLinkAppliedRef.current) return;
        }
        if (!sharedCard && !starterParam && !queryParam && demoParam !== "1") return;

        deepLinkAppliedRef.current = true;

        if (demoParam === "1") {
          dispatch({ type: "PATCH", patch: { demoMode: true } });
        }
        if (sharedCard) {
          window.history.replaceState({}, "", url.pathname + url.search);
          dispatch({
            type: "PATCH",
            patch: {
              stage: "card",
              card: sharedCard,
              turns: [],
              breakdown: null,
              seats: [],
              selectedStarterId: undefined,
              activeSavedRecordId: null,
            },
          });
          toast.success("已打开好友分享的决策卡，可一键围绕同题重开圆桌");
          return;
        }
        if (!starterParam && !queryParam) return;

        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("starter");
        cleanUrl.searchParams.delete("q");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search);

        if (starterParam && isKnownStarterId(starterParam)) {
          openStarterRef.current(starterParam, true);
        } else if (queryParam) {
          dispatch({ type: "CHANGE_RAW_INPUT", value: queryParam.slice(0, 800) });
        }
      })();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dispatch, deepLinkAppliedRef, openStarterRef]);

  // 4. Global Escape shortcut (progressive one-layer-per-press)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (sourceModal || isExternalModalOpen) return;
      if (showContextDrawer) {
        dispatch({ type: "PATCH", patch: { showContextDrawer: false } });
      } else if (targetSeatId) {
        dispatch({ type: "PATCH", patch: { targetSeatId: "" } });
      } else if (voiceSpeakingTurnId) {
        voiceStopRef.current();
      } else if (pendingStream || streamingTurnId) {
        onInterruptStreamRef?.current?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    dispatch,
    sourceModal,
    isExternalModalOpen,
    targetSeatId,
    showContextDrawer,
    voiceSpeakingTurnId,
    voiceStopRef,
    pendingStream,
    streamingTurnId,
    onInterruptStreamRef,
  ]);

  // 5. Load Zhihu hot-list dilemmas with 0ms sessionStorage SWR cache + background revalidation
  useEffect(() => {
    const cached = readCachedHotDilemmas();
    if (cached) {
      queueMicrotask(() => {
        dispatch({ type: "PATCH", patch: { hotDilemmas: cached.items } });
      });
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
          dispatch({ type: "PATCH", patch: { hotDilemmas: d.items } });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [dispatch]);

  // 6. Scroll viewport to top on stage transitions (skipping initial mount)
  const prevStageRef = useRef(stage);
  useEffect(() => {
    if (prevStageRef.current === stage) return;
    prevStageRef.current = stage;
    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  }, [stage]);
}
