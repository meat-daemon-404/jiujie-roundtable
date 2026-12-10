"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Link2,
  MonitorPlay,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Target,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "@/components/ToastHost";
import { MESSAGES } from "@/lib/i18n/messages";
import { preloadPresets } from "@/lib/roundtable/presets-meta";
import type { DecisionCard, SourceReference } from "@/lib/roundtable/types";
import {
  useRoundtableController,
  type OpenStarterOptions,
} from "@/lib/roundtable/useRoundtableController";
import {
  clearUserProfile,
  formatUserProfileSummary,
  getServerUserProfileSnapshot,
  getUserProfileSnapshot,
  saveUserProfile,
  subscribeUserProfile,
} from "@/lib/roundtable/user-profile";
import type { ZhihuUserProfile } from "@/lib/zhihu/oauth";
import { LandingView, type CategoryFilter, type HotDilemmaItem } from "./LandingView";
import { ZhihuAuthBadge } from "./ZhihuAuthBadge";

const AgendaWarmupPanel = dynamic(
  () => import("./AgendaWarmupPanel").then((m) => m.AgendaWarmupPanel),
  { ssr: false }
);
const RoundtableStage = dynamic(
  () => import("./RoundtableStage").then((m) => m.RoundtableStage),
  { ssr: false }
);
const MinutesPanel = dynamic(
  () => import("./MinutesPanel").then((m) => m.MinutesPanel),
  { ssr: false }
);
const DecisionCardView = dynamic(
  () => import("./DecisionCardView").then((m) => m.DecisionCardView),
  { ssr: false }
);
const SourceDialog = dynamic(
  () => import("./SourceDialog").then((m) => m.SourceDialog),
  { ssr: false }
);
const UserProfileModal = dynamic(
  () => import("./UserProfileModal").then((m) => m.UserProfileModal),
  { ssr: false }
);
const VoiceEngineBridge = dynamic(
  () => import("./VoiceEngineBridge").then((m) => m.VoiceEngineBridge),
  { ssr: false }
);

export type InitialSessionIntent =
  | {
      kind: "analyze";
      input?: string;
      starterId?: string;
      explicitQuestionUrl?: string;
      preferredTopicKind?: "personal_choice" | "public_debate";
    }
  | {
      kind: "starter";
      starterId: string;
      directConvene: boolean;
      opts?: OpenStarterOptions;
    }
  | { kind: "resume" }
  | { kind: "saved_card"; card: DecisionCard; recordId: string }
  | { kind: "deeplink" };

export interface RoundtableSessionShellProps {
  initialIntent?: InitialSessionIntent | null;
  initialRawInput?: string;
  initialCategoryFilter?: CategoryFilter;
  initialHotDilemmas?: HotDilemmaItem[];
  initialNightCompanion?: boolean;
  initialZhihuUser?: ZhihuUserProfile | null;
  initialOauthConfigured?: boolean | null;
}

export function RoundtableSessionShell({
  initialIntent = null,
  initialRawInput = "",
  initialCategoryFilter = "ALL",
  initialHotDilemmas,
  initialNightCompanion = false,
  initialZhihuUser = null,
  initialOauthConfigured = null,
}: RoundtableSessionShellProps) {
  const t = MESSAGES;
  const [oauthConfigured, setOauthConfigured] = useState<boolean | null>(initialOauthConfigured);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [nightCompanion, setNightCompanion] = useState(initialNightCompanion);
  const ctrl = useRoundtableController({
    isExternalModalOpen: showProfileModal,
    toneMode: nightCompanion ? "warm_night" : undefined,
  });
  const userProfile = useSyncExternalStore(
    subscribeUserProfile,
    getUserProfileSnapshot,
    getServerUserProfileSnapshot
  );
  const userProfileSummary = useMemo(
    () => formatUserProfileSummary(userProfile),
    [userProfile]
  );
  const zhihuHeadlineSyncedRef = useRef<string | null>(null);
  const initialIntentAppliedRef = useRef(false);

  // Hydrate initial handoff state & dispatch intent passed from lightweight LandingShell once on mount
  useEffect(() => {
    if (initialIntentAppliedRef.current) return;
    initialIntentAppliedRef.current = true;

    if (initialRawInput) {
      ctrl.handleChangeRawInput(initialRawInput);
    }
    if (initialCategoryFilter !== "ALL") {
      ctrl.setCategoryFilter(initialCategoryFilter);
    }
    if (initialZhihuUser) {
      ctrl.handleAuthChange(initialZhihuUser);
    }
    if (initialHotDilemmas && initialHotDilemmas.length > 0 && ctrl.hotDilemmas.length === 0) {
      // Cached hot dilemmas already persisted in sessionStorage by LandingShell; nothing extra needed
    }

    if (!initialIntent || initialIntent.kind === "deeplink") return;
    if (initialIntent.kind === "analyze") {
      void ctrl.handleAnalyze(
        initialIntent.input ?? initialRawInput,
        initialIntent.starterId,
        initialIntent.explicitQuestionUrl,
        initialIntent.preferredTopicKind
      );
    } else if (initialIntent.kind === "starter") {
      void ctrl.handleOpenStarter(
        initialIntent.starterId,
        initialIntent.directConvene,
        initialIntent.opts
      );
    } else if (initialIntent.kind === "resume") {
      ctrl.handleResumeActiveSession();
    } else if (initialIntent.kind === "saved_card") {
      ctrl.handleOpenSavedCard(initialIntent.card, initialIntent.recordId);
    }
    // Intentionally run once on handoff mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const headline = ctrl.zhihuUser?.headline?.trim();
    if (!headline || zhihuHeadlineSyncedRef.current === headline) {
      return;
    }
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
  }, [ctrl.zhihuUser?.headline]);

  useEffect(() => {
    document.documentElement.classList.toggle("demo-mode", ctrl.demoMode);
    return () => {
      document.documentElement.classList.remove("demo-mode");
    };
  }, [ctrl.demoMode]);

  useEffect(() => {
    document.documentElement.classList.toggle("warm-night", nightCompanion);
    return () => {
      document.documentElement.classList.remove("warm-night");
    };
  }, [nightCompanion]);

  // Idle-prefetch Stage 2 chunks & full preset JSON if returning to Stage 1
  useEffect(() => {
    if (ctrl.stage !== "input") return;
    const prefetchStage2 = () => {
      void preloadPresets().catch(() => {});
      void import("./RoundtableStage");
      void import("./MinutesPanel");
    };
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(prefetchStage2, { timeout: 2200 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetchStage2, 1400);
    return () => clearTimeout(timer);
  }, [ctrl.stage]);

  // Idle-prefetch Stage 3 DecisionCardView once Round 1 finishes so generating a card renders instantly
  useEffect(() => {
    if (ctrl.stage !== "roundtable" || ctrl.roundIndex < 1) return;
    const prefetchStage3 = () => {
      void import("./DecisionCardView");
    };
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(prefetchStage3, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetchStage3, 1200);
    return () => clearTimeout(timer);
  }, [ctrl.stage, ctrl.roundIndex]);

  const { setSourceModal, setTargetSeatId, handleAuthChange } = ctrl;
  const handleOpenSingleSource = useCallback(
    (src: SourceReference) => setSourceModal({ sources: [src] }),
    [setSourceModal]
  );
  const handleClearTargetSeat = useCallback(
    () => setTargetSeatId(""),
    [setTargetSeatId]
  );
  const handleAuthBadgeChange = useCallback(
    (user: Parameters<typeof handleAuthChange>[0], configured?: boolean) => {
      handleAuthChange(user);
      if (configured !== undefined) {
        setOauthConfigured(configured);
      }
    },
    [handleAuthChange]
  );
  const quickContextChipsTop3 = useMemo(
    () => ctrl.contextChips.slice(0, 3),
    [ctrl.contextChips]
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

  const isPublicDebate =
    ctrl.stage === "card" && ctrl.card
      ? ctrl.card.topicKind === "public_debate"
      : ctrl.breakdown?.topicKind === "public_debate";
  const sessionInstanceKey = ctrl.selectedStarterId || ctrl.breakdown?.summary || "default";

  const warmupProps = ctrl.breakdown
    ? {
        kanshanMood: ctrl.kanshanMood,
        breakdown: ctrl.breakdown,
        leaning: ctrl.leaning,
        contextChips: ctrl.contextChips,
        selectedContextParts: ctrl.selectedContextParts,
        userContext: ctrl.userContext,
        isBusy: ctrl.isBusy,
        loadingText: ctrl.loadingText,
        onChangeInitialLeaning: ctrl.handleChangeInitialLeaning,
        onToggleContextChip: ctrl.toggleContextChip,
        onChangeUserContext: ctrl.applyUserContext,
      }
    : null;

  const renderStepper = (className: string) =>
    ctrl.stage !== "input" ? (
      <nav aria-label="圆桌进度" className={className}>
        {ctrl.stageKeys.map((key, idx) => {
          const isCurrent = idx === ctrl.currentStepIdx;
          const isDone = idx < ctrl.currentStepIdx;
          const canClickBack =
            (key === "roundtable" && ctrl.seats.length > 0 && ctrl.stage === "card") ||
            (key === "input" && !ctrl.isBusy);

          const stepLabel =
            idx === 0 && isPublicDebate
              ? "抛出议题"
              : idx === 2 && isPublicDebate
                ? "观点复盘卡"
                : t.steps[idx];
          const stepTone = isCurrent
            ? "border-b-2 border-[#0066FF] font-semibold text-[#0066FF]"
            : isDone
              ? "border-b-2 border-transparent font-medium text-[#646A73] hover:text-[#191B1F]"
              : "border-b-2 border-transparent font-normal text-[#8590A6]";

          return (
            <div key={key} className="flex items-stretch">
              {canClickBack ? (
                <button
                  type="button"
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={() => ctrl.handleStepClick(key)}
                  className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 px-2 py-1.5 transition-colors ${stepTone}`}
                >
                  <span className="tabular-nums">{idx + 1}.</span>
                  <span>{stepLabel}</span>
                </button>
              ) : (
                <span
                  aria-current={isCurrent ? "step" : undefined}
                  className={`inline-flex min-h-9 items-center gap-1.5 px-2 py-1.5 ${stepTone}`}
                >
                  <span className="tabular-nums">{idx + 1}.</span>
                  <span>{stepLabel}</span>
                </span>
              )}
            </div>
          );
        })}
      </nav>
    ) : null;

  const shellWidth = ctrl.stage === "input" ? "max-w-[1000px]" : ctrl.containerWidth;

  return (
    <div className={`flex min-h-screen w-full flex-col ${ctrl.demoMode ? "demo-mode" : ""}`}>
      {ctrl.voiceEngineRequested && (
        <VoiceEngineBridge
          initialAction={ctrl.pendingVoiceAction}
          onVoiceUpdate={ctrl.setLiveVoice}
        />
      )}
      <a
        href="#main-content"
        className="print-hide sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#0066FF] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        跳至主内容
      </a>
      {/* Sticky Full-Bleed Pure-White Zhihu Top Navigation Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
        <div className={`mx-auto flex w-full ${shellWidth} flex-col px-3.5 sm:px-6`}>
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
                {ctrl.stage === "input" && (
                  <span className="hidden text-xs font-normal text-[#8590A6] md:inline">
                    · {t.trackBadge}
                  </span>
                )}
              </div>
            </div>

            {renderStepper("hidden lg:flex items-center gap-4 text-[13px]")}

            <div className="flex shrink-0 flex-nowrap items-center gap-1 sm:gap-1.5">
              {ctrl.demoMode && (
                <button
                  type="button"
                  onClick={() => ctrl.setDemoMode(false)}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md bg-[#0066FF]/[0.08] px-2 py-1 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.14] sm:px-2.5"
                >
                  <MonitorPlay className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span className="hidden sm:inline">退出演示</span>
                </button>
              )}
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
                className={`tactile-btn min-h-8 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium sm:gap-1.5 sm:px-2.5 ${
                  ctrl.stage !== "input" ? "hidden sm:inline-flex" : "inline-flex"
                } ${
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
              <div className={ctrl.stage !== "input" ? "hidden sm:block" : "shrink-0"}>
                <ZhihuAuthBadge onAuthChange={handleAuthBadgeChange} />
              </div>
              {ctrl.stage === "roundtable" && (
                <button
                  type="button"
                  onClick={() => {
                    void ctrl.handleCopyInviteLink().then((ok) => {
                      if (ok) {
                        toast.success("本场圆桌链接已复制到剪贴板");
                      } else {
                        toast.error("复制失败，请手动复制链接");
                      }
                    });
                  }}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#0066FF]/[0.06] hover:text-[#0066FF] sm:gap-1.5 sm:px-2.5 sm:text-[#8590A6]"
                >
                  {ctrl.linkCopied ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#00875A]" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  )}
                  <span className="sm:hidden">{ctrl.linkCopied ? "已复制" : "分享"}</span>
                  <span className="hidden sm:inline">{ctrl.linkCopied ? "已复制链接" : "分享本场"}</span>
                </button>
              )}
              {ctrl.stage !== "input" && (
                <button
                  type="button"
                  onClick={ctrl.stage === "card" ? ctrl.handleRestart : ctrl.handleEditDilemma}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#0066FF]/[0.06] hover:text-[#0066FF] sm:gap-1.5 sm:px-2.5 sm:text-[#8590A6]"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span className="sm:hidden">换题</span>
                  <span className="hidden sm:inline">
                    {ctrl.stage === "card"
                      ? isPublicDebate
                        ? "换个议题"
                        : t.switchDilemma
                      : "修改议题"}
                  </span>
                </button>
              )}
            </div>
          </div>

          {renderStepper("flex items-center justify-between gap-2 border-t border-[#F0F2F7] text-xs sm:justify-start sm:gap-5 lg:hidden")}
        </div>
      </header>

      <div className={`mx-auto flex w-full ${shellWidth} flex-1 flex-col gap-2 px-0 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-6 sm:py-4`}>
        <main id="main-content" className="flex flex-1 flex-col gap-2 sm:gap-4">
          {ctrl.authNotice && (
            <div
              role="status"
              className={`print-hide mx-3 flex items-center justify-between gap-3 rounded-2xl border px-4 py-2 text-xs font-medium sm:mx-0 ${
                ctrl.authNotice.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <span>{ctrl.authNotice.text}</span>
              <button
                type="button"
                aria-label="关闭登录提示"
                onClick={() => ctrl.setAuthNotice(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg opacity-70 transition-[background-color,opacity] hover:bg-black/5 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          )}

          {ctrl.errorMsg && (
            <div
              role="alert"
              className="print-hide mx-3 flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:mx-0"
            >
              <span className="min-w-0 flex-1 leading-relaxed">{ctrl.errorMsg}</span>
              <button
                type="button"
                aria-label="关闭错误提示"
                onClick={ctrl.clearError}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-700/80 transition-colors hover:bg-rose-100 hover:text-rose-950"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          )}

          {ctrl.safetyBlock && !ctrl.safetyBlock.safe && (
            <div
              role="alert"
              className="print-hide mx-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-relaxed text-amber-950 sm:mx-0"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold">刘看山的特别提醒</p>
                <button
                  type="button"
                  aria-label="关闭安全提醒"
                  onClick={ctrl.clearSafetyBlock}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-800/80 transition-colors hover:bg-amber-100 hover:text-amber-950"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2">{ctrl.safetyBlock.guidance}</p>
            </div>
          )}

          {ctrl.stage === "input" && (
            <LandingView
              kanshanMood={ctrl.kanshanMood}
              rawInput={ctrl.rawInput}
              detectedQuestionUrl={ctrl.detectedQuestionUrl}
              loadingText={ctrl.loadingText}
              isBusy={ctrl.isBusy}
              activeSession={ctrl.activeSession}
              savedHistory={ctrl.savedHistory}
              categoryFilter={ctrl.categoryFilter}
              filteredStarters={ctrl.filteredStarters}
              hotDilemmas={ctrl.hotDilemmas}
              onChangeRawInput={ctrl.handleChangeRawInput}
              onAnalyze={ctrl.handleAnalyze}
              onRandomStarter={ctrl.handleRandomStarter}
              onResumeActiveSession={ctrl.handleResumeActiveSession}
              onClearActiveSession={ctrl.clearActiveSession}
              onOpenSavedCard={ctrl.handleOpenSavedCard}
              onDeleteSavedCard={ctrl.deleteSavedRoundtable}
              onCheckInSavedCard={ctrl.appendReturnCheckIn}
              onChangeCategoryFilter={ctrl.setCategoryFilter}
              onOpenStarter={ctrl.handleOpenStarter}
              userProfileSummary={userProfileSummary}
              onOpenUserProfile={() => setShowProfileModal(true)}
              isZhihuLoggedIn={Boolean(ctrl.zhihuUser)}
              zhihuUserName={ctrl.zhihuUser?.fullname || null}
              zhihuHeadline={ctrl.zhihuUser?.headline || null}
            />
          )}

          {ctrl.stage === "breakdown" && warmupProps && (
            <AgendaWarmupPanel
              mode="agenda"
              {...warmupProps}
              selectedStarterId={ctrl.selectedStarterId}
              onBackToInput={ctrl.handleEditDilemma}
              onConvene={ctrl.handleConvene}
            />
          )}

          {ctrl.stage === "roundtable" && (
            <section className="stage-fade-in space-y-2 sm:space-y-4">
              {ctrl.fallbackTopicMismatch ? (
                <div
                  role="status"
                  className="mx-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#EBEBEB] bg-white px-4 py-2.5 text-xs text-[#373A40] shadow-[0_1px_3px_rgba(18,18,18,0.08)] sm:mx-0"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
                    <span className="leading-relaxed">
                      当前议题在知乎实时检索未命中或暂时限流，以下为示范参考席位。
                      {ctrl.degradedReason ? `（${ctrl.degradedReason}）` : ""}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={ctrl.isBusy}
                      onClick={() => void ctrl.handleConvene(true)}
                      className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md bg-[#0066FF] px-3 py-1 text-xs font-medium text-white hover:bg-[#005CE6] disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>重试实时检索</span>
                    </button>
                    <button
                      type="button"
                      disabled={ctrl.isBusy}
                      onClick={ctrl.handleEditDilemma}
                      className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-1 text-xs font-medium text-[#373A40] hover:border-[#0066FF]/35 hover:text-[#0066FF] disabled:opacity-50"
                    >
                      <ArrowLeft className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>返回换题 / 选相关预置</span>
                    </button>
                  </div>
                </div>
              ) : ctrl.degradedReason ? (
                <div className="mx-3 flex items-start gap-2 rounded-lg border border-[#EBEBEB] bg-white px-4 py-2 text-xs text-[#646A73] shadow-[0_1px_3px_rgba(18,18,18,0.06)] sm:mx-0">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
                  <span>{ctrl.degradedReason}</span>
                </div>
              ) : null}

              {ctrl.isConvening && ctrl.seats.length === 0 && warmupProps && (
                <AgendaWarmupPanel
                  mode="warmup"
                  {...warmupProps}
                  onBackToInput={ctrl.handleEditDilemma}
                  onCancelWarmup={ctrl.handleEditDilemma}
                />
              )}

              {ctrl.seats.length > 0 && (
                <div className="grid items-start gap-2 sm:gap-4 min-[1200px]:grid-cols-12">
                  {/* LEFT: Sticky Spatial Circular Roundtable */}
                  <div className="min-[1200px]:sticky min-[1200px]:top-16 min-[1200px]:col-span-7">
                    <RoundtableStage
                      key={`stage_${sessionInstanceKey}`}
                      breakdown={ctrl.breakdown}
                      topicSummary={ctrl.breakdown?.summary}
                      seats={ctrl.seats}
                      spokenSeatIds={ctrl.spokenSeatIds}
                      kanshanMood={ctrl.kanshanMood}
                      speakingSpeakerType={ctrl.effectiveSpeakingSpeakerType}
                      speakingSeatId={ctrl.effectiveSpeakingSeatId}
                      preparingSpeaker={ctrl.preparingSpeaker}
                      targetSeatId={ctrl.targetSeatId}
                      activeQuote={ctrl.activeQuote}
                      modeLabel={ctrl.modeLabel}
                      evidenceAudit={ctrl.evidenceAudit}
                      isBusy={ctrl.isBusy}
                      leaning={ctrl.leaning}
                      showLeaningNudge={ctrl.showLeaningNudge}
                      biasNudge={ctrl.biasNudge}
                      onAcceptBiasNudge={ctrl.handleAcceptBiasNudge}
                      onDismissBiasNudge={ctrl.handleDismissBiasNudge}
                      shockScenarios={ctrl.shockScenarios}
                      activeShockTitle={ctrl.activeShockTitle}
                      onTriggerShock={ctrl.handleTriggerShock}
                      clashPair={ctrl.clashPair}
                      seatShockTags={ctrl.seatShockTags}
                      activeUserName={ctrl.zhihuUser?.fullname || null}
                      quickContextChips={quickContextChipsTop3}
                      selectedContextParts={ctrl.selectedContextParts}
                      onToggleContextChip={ctrl.toggleContextChip}
                      onChangeLeaning={ctrl.handleChangeLiveLeaning}
                      onSelectSeat={ctrl.handleSelectSeat}
                      onOpenSources={(list, label) =>
                        ctrl.setSourceModal({ sources: list, seatLabel: label })
                      }
                      onAskWithWeights={ctrl.handleAskWithWeights}
                      onSimulateCommit={(chosen, other) => {
                        const prompt = isPublicDebate
                          ? `【模拟站队直觉测试】假如我现在坚定站在「${chosen}」这一边、暂时不信「${other}」——请支持这派的一线答主给我最硬核的底层依据，请对面答主直接点破我现在最容易盲从的盲区！`
                          : `【模拟拍板直觉测试】假如我现在当场拍板选择「${chosen}」、彻底放弃「${other}」——请走过这条路的过来人给我入局第 1 周最实在的生存忠告，请另一边或踩过坑的过来人直接说出我半年后最可能后悔的那一幕！`;
                        void ctrl.handleNextTurn(prompt, "clash");
                      }}
                      contextTrigger={
                        ctrl.breakdown ? (
                          <button
                            type="button"
                            aria-expanded={ctrl.showContextDrawer}
                            onClick={ctrl.handleToggleContextDrawer}
                            className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
                              ctrl.showContextDrawer || ctrl.selectedContextParts.length > 0
                                ? "bg-[#0066FF]/[0.08] text-[#0066FF]"
                                : "text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
                            }`}
                          >
                            {ctrl.breakdown.topicKind === "public_debate" ? (
                              <Search className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                            ) : (
                              <Target className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                            )}
                            <span>
                              {ctrl.breakdown.topicKind === "public_debate" ? "关注视角" : "补充处境"}
                            </span>
                            {ctrl.selectedContextParts.length > 0 && (
                              <span className="font-mono tabular-nums text-[#0066FF]">
                                ({ctrl.selectedContextParts.length})
                              </span>
                            )}
                            {ctrl.showContextDrawer ? (
                              <ChevronUp className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
                            )}
                          </button>
                        ) : null
                      }
                      contextDrawer={
                        ctrl.breakdown && ctrl.showContextDrawer ? (
                          <div className="stage-fade-in mb-3 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {oauthConfigured && !ctrl.zhihuUser ? (
                                <a
                                  href="/api/auth/zhihu/login"
                                  className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-[#0066FF] transition-colors hover:text-[#005CE6] hover:underline"
                                >
                                  <span>登录知乎一键带入简介 →</span>
                                </a>
                              ) : (
                                <span className="text-[11px] text-[#8590A6]">
                                  {ctrl.breakdown.topicKind === "public_debate"
                                    ? "点选关注视角，0ms 实时匹配答主"
                                    : "点选或输入个人处境，0ms 实时匹配过来人"}
                                </span>
                              )}
                              {ctrl.breakdown.sourceQuestionUrl && (
                                <a
                                  href={ctrl.breakdown.sourceQuestionUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#646A73] transition-colors hover:text-[#0066FF]"
                                >
                                  <Link2 className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                                  <span>原知乎问题</span>
                                  <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                                </a>
                              )}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {ctrl.zhihuUser?.headline?.trim() && (() => {
                                const headlineChip = ctrl.zhihuUser.headline.trim().slice(0, 32);
                                const active = ctrl.selectedContextParts.includes(headlineChip);
                                return (
                                  <button
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => ctrl.toggleContextChip(headlineChip)}
                                    className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2.5 py-1 text-xs font-medium ${
                                      active
                                        ? "bg-[#0066FF] text-white"
                                        : "bg-[#0066FF]/[0.08] text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                                    }`}
                                  >
                                    {active ? (
                                      <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                                    ) : (
                                      <Sparkles className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    )}
                                    <span>
                                      {active ? "" : "带入简介："}
                                      {headlineChip}
                                    </span>
                                  </button>
                                );
                              })()}
                              {ctrl.contextChips.map((chip) => {
                                const active = ctrl.selectedContextParts.includes(chip);
                                return (
                                  <button
                                    key={chip}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => ctrl.toggleContextChip(chip)}
                                    className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] border px-2.5 py-1 text-xs font-medium ${
                                      active
                                        ? "border-[#0066FF] bg-[#0066FF] text-white"
                                        : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                                    }`}
                                  >
                                    {active ? (
                                      <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                                    ) : (
                                      <Plus className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                                    )}
                                    <span>{chip}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                aria-label={
                                  ctrl.breakdown.topicKind === "public_debate"
                                    ? "补充我最关心的切入视角或争议点"
                                    : "补充我的个人处境"
                                }
                                value={ctrl.userContext}
                                onChange={(e) => ctrl.applyUserContext(e.target.value)}
                                placeholder={
                                  ctrl.breakdown.topicKind === "public_debate"
                                    ? "输入你最关心的切入视角或争议点…"
                                    : "输入具体处境（如存款、城市、年级或顾虑）…"
                                }
                                className="min-w-[180px] flex-1 rounded-md border border-[#E6E8EE] bg-white px-2.5 py-1.5 text-xs text-[#191B1F] placeholder:text-[#8590A6] transition-colors focus:border-[#0066FF]"
                              />
                              {ctrl.userContext.trim() && (
                                <button
                                  type="button"
                                  onClick={() => ctrl.applyUserContext("")}
                                  className="tactile-btn min-h-8 rounded-md px-2 py-1 text-xs text-[#646A73] hover:bg-white hover:text-[#191B1F]"
                                >
                                  清空
                                </button>
                              )}
                            </div>
                          </div>
                        ) : null
                      }
                    />
                  </div>

                  {/* RIGHT: Live Salon Minutes & Interactive Console */}
                  <MinutesPanel
                    key={`minutes_${sessionInstanceKey}`}
                    topicKind={ctrl.breakdown?.topicKind}
                    turns={ctrl.turns}
                    seats={ctrl.seats}
                    seatIndexMap={ctrl.seatIndexMap}
                    sourceMap={ctrl.sourceMap}
                    spokenSeatIds={ctrl.spokenSeatIds}
                    resonatedMap={ctrl.resonatedMap}
                    resonatedCount={ctrl.resonatedCount}
                    streamingTurnId={ctrl.streamingTurnId}
                    preparingSpeaker={ctrl.preparingSpeaker}
                    isStreaming={ctrl.pendingStream || Boolean(ctrl.streamingTurnId)}
                    roundIndex={ctrl.roundIndex}
                    isBusy={ctrl.isBusy}
                    targetSeatId={ctrl.targetSeatId}
                    onClearTargetSeat={handleClearTargetSeat}
                    draftRestore={ctrl.draftRestore}
                    followUpInputRef={ctrl.followUpInputRef}
                    activePromptChips={ctrl.activePromptChips}
                    includeZhida={ctrl.includeZhida}
                    onChangeIncludeZhida={ctrl.setIncludeZhida}
                    voice={ctrl.voice}
                    onInterruptStream={ctrl.handleInterruptStream}
                    onToggleResonate={ctrl.toggleResonate}
                    onChallengeTurn={ctrl.handleChallengeTurn}
                    onOpenSource={handleOpenSingleSource}
                    onNextTurn={(customPrompt, mode, overrideTargetSeatId, meta) => {
                      void ctrl.handleNextTurn(customPrompt, mode, overrideTargetSeatId, {
                        source: meta?.source,
                        toneMode: nightCompanion && mode !== "clash" ? "warm_night" : undefined,
                      });
                    }}
                    onGenerateCard={ctrl.handleGenerateCard}
                    reverseQuestion={ctrl.reverseQuestion}
                    onAnswerReverseQuestion={(opt, seatId) => {
                      const existing = ctrl.userContext.trim();
                      const nextCtx = existing
                        ? existing.includes(opt.contextTag)
                          ? existing
                          : `${existing}；${opt.contextTag}`.slice(0, 280)
                        : opt.contextTag;
                      ctrl.applyUserContext(nextCtx);
                      void ctrl.handleNextTurn(opt.replyPrompt, "normal", seatId, {
                        toneMode: nightCompanion ? "warm_night" : undefined,
                      });
                    }}
                  />
                </div>
              )}
            </section>
          )}

          {ctrl.stage === "card" && ctrl.card && (
            <div className="stage-fade-in mx-auto w-full max-w-3xl">
              <DecisionCardView
                key={
                  ctrl.activeSavedRecordId ??
                  (ctrl.seats.length > 0 ? sessionInstanceKey : ctrl.card.generatedAt)
                }
                card={ctrl.card}
                turns={ctrl.turns}
                isDrafting={ctrl.isCardDrafting}
                shareDeepLink={ctrl.shareDeepLink}
                zhihuUserName={ctrl.zhihuUser?.fullname || null}
                initialCompletedActions={ctrl.initialCompletedActions}
                onToggleAction={ctrl.handleToggleCardAction}
                onRecordReturnCheckIn={ctrl.handleRecordReturnCheckIn}
                onRestart={ctrl.handleRestart}
                onReopenTopic={ctrl.handleReopenTopic}
                onBackToRoundtable={ctrl.seats.length > 0 ? ctrl.handleBackToRoundtable : undefined}
              />
            </div>
          )}
        </main>

        <footer className="mt-auto border-t border-[#EBEBEB] px-4 pt-4 pb-2 text-center text-[11px] leading-relaxed text-[#8590A6] sm:px-0">
          2026 知乎黑客松 S3 · 纠结圆桌 · 内容基于知乎开放能力整理，仅供参考 · 刘看山形象版权归知乎所有
        </footer>

        {ctrl.sourceModal && (
          <SourceDialog
            payload={ctrl.sourceModal}
            dilemmaSummary={ctrl.breakdown?.summary}
            userContext={ctrl.userContext || userProfileSummary}
            onClose={() => ctrl.setSourceModal(null)}
          />
        )}
        {showProfileModal && (
          <UserProfileModal
            open={showProfileModal}
            initialProfile={userProfile}
            zhihuHeadline={ctrl.zhihuUser?.headline || null}
            isZhihuLoggedIn={Boolean(ctrl.zhihuUser)}
            onSave={(next) => {
              const saved = saveUserProfile(next);
              const summary = formatUserProfileSummary(saved);
              if (ctrl.stage === "roundtable" && summary) {
                ctrl.applyUserContext(summary);
              }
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
