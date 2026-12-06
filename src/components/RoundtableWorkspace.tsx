"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Link2,
  MonitorPlay,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { MESSAGES } from "@/lib/i18n/messages";
import { useRoundtableController } from "@/lib/roundtable/useRoundtableController";
import { AgendaWarmupPanel } from "./AgendaWarmupPanel";
import { DecisionCardView } from "./DecisionCardView";
import { LandingView } from "./LandingView";
import { MinutesPanel } from "./MinutesPanel";
import { RoundtableStage } from "./RoundtableStage";
import { SourceDialog } from "./SourceDialog";
import { ZhihuAuthBadge } from "./ZhihuAuthBadge";

export function RoundtableWorkspace() {
  const t = MESSAGES;
  const ctrl = useRoundtableController();
  const [oauthConfigured, setOauthConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    if (
      ctrl.stage !== "roundtable" ||
      !ctrl.showContextDrawer ||
      ctrl.zhihuUser ||
      oauthConfigured !== null
    ) {
      return;
    }
    const controller = new AbortController();
    fetch("/api/auth/zhihu/me", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { configured?: boolean } | null) => {
        if (controller.signal.aborted) return;
        setOauthConfigured(Boolean(d?.configured));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setOauthConfigured(false);
      });
    return () => {
      controller.abort();
    };
  }, [ctrl.stage, ctrl.showContextDrawer, ctrl.zhihuUser, oauthConfigured]);

  useEffect(() => {
    document.documentElement.classList.toggle("demo-mode", ctrl.demoMode);
    return () => {
      document.documentElement.classList.remove("demo-mode");
    };
  }, [ctrl.demoMode]);

  const isPublicDebate =
    ctrl.stage === "card" && ctrl.card
      ? ctrl.card.topicKind === "public_debate"
      : ctrl.breakdown?.topicKind === "public_debate";
  const sessionInstanceKey = ctrl.selectedStarterId || ctrl.breakdown?.summary || "default";

  const warmupProps = ctrl.breakdown
    ? {
        kanshanMood: ctrl.kanshanMood, breakdown: ctrl.breakdown, leaning: ctrl.leaning,
        contextChips: ctrl.contextChips, selectedContextParts: ctrl.selectedContextParts,
        userContext: ctrl.userContext, isBusy: ctrl.isBusy, loadingText: ctrl.loadingText,
        onChangeInitialLeaning: ctrl.handleChangeInitialLeaning,
        onToggleContextChip: ctrl.toggleContextChip, onChangeUserContext: ctrl.applyUserContext,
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
            ? "font-semibold text-[#111111]"
            : isDone
              ? "font-medium text-[#52525B]"
              : "font-normal text-[#A1A1AA]";

          return (
            <div key={key} className="flex items-center gap-1.5">
              {canClickBack ? (
                <button
                  type="button"
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={() => ctrl.handleStepClick(key)}
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[#F4F4F2] hover:text-[#111111] ${stepTone}`}
                >
                  <span className="tabular-nums">{idx + 1}</span>
                  <span>{stepLabel}</span>
                </button>
              ) : (
                <span
                  aria-current={isCurrent ? "step" : undefined}
                  className={`inline-flex items-center gap-1 px-1 py-0.5 ${stepTone}`}
                >
                  <span className="tabular-nums">{idx + 1}</span>
                  <span>{stepLabel}</span>
                </span>
              )}
              {idx < ctrl.stageKeys.length - 1 && (
                <span className="text-[#D4D4CF]" aria-hidden="true">
                  /
                </span>
              )}
            </div>
          );
        })}
      </nav>
    ) : null;

  return (
    <div className={`mx-auto flex w-full ${ctrl.containerWidth} ${ctrl.demoMode ? "demo-mode" : ""} flex-1 flex-col gap-4 px-4 py-4 sm:px-6`}>
      <a
        href="#main-content"
        className="print-hide sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-[#111111] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        跳至主内容
      </a>
      {/* Single-Row Minimal Editorial Masthead */}
      <header className="flex flex-col gap-2 border-b border-[#EFEFEC] pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#111111]"
            >
              <svg viewBox="0 0 32 32" width={20} height={20} fill="none">
                <circle cx="16" cy="16" r="10.5" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.2" />
                <circle cx="16" cy="16" r="5" stroke="#FFFFFF" strokeWidth="1.5" />
                <circle cx="16" cy="4.2" r="1.7" fill="#FFFFFF" />
                <circle cx="27.8" cy="16" r="1.7" fill="#FFFFFF" />
                <circle cx="16" cy="27.8" r="1.7" fill="#FFFFFF" />
                <circle cx="4.2" cy="16" r="1.7" fill="#FFFFFF" />
              </svg>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h1 className="font-editorial text-lg font-semibold leading-[1.2] tracking-[-0.02em] text-[#111111] sm:text-[20px]">
                {t.brand}
              </h1>
              {ctrl.stage === "input" && (
                <span className="hidden text-xs font-normal text-[#71717A] sm:inline">
                  · {t.trackBadge}
                </span>
              )}
            </div>
          </div>

          {renderStepper("hidden lg:flex items-center gap-1.5 text-xs")}

          <div className="flex flex-wrap items-center gap-1">
            {ctrl.demoMode && (
              <button
                type="button"
                onClick={() => ctrl.setDemoMode(false)}
                className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#F4F4F2] px-2.5 py-1.5 text-xs font-medium text-[#111111] hover:bg-[#ECECE8]"
              >
                <MonitorPlay className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>退出演示</span>
              </button>
            )}
            <ZhihuAuthBadge onAuthChange={ctrl.handleAuthChange} />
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
                className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
              >
                {ctrl.linkCopied ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                )}
                <span>{ctrl.linkCopied ? "已复制链接" : "分享本场"}</span>
              </button>
            )}
            {ctrl.stage !== "input" && (
              <button
                type="button"
                onClick={ctrl.stage === "card" ? ctrl.handleRestart : ctrl.handleEditDilemma}
                className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>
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

        {renderStepper("flex flex-wrap items-center gap-1.5 text-xs lg:hidden")}
      </header>

      <main id="main-content" className="flex flex-1 flex-col gap-5">
      {/* OAuth / Error / Safety Banner */}
      {ctrl.authNotice && (
        <div
          role="status"
          className={`print-hide flex items-center justify-between gap-3 rounded-2xl border px-4 py-2 text-xs font-medium ${
            ctrl.authNotice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"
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
          className="print-hide flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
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
          className="print-hide rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-relaxed text-amber-950"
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

      {/* === STAGE 1: SALON INVITATION LANDING === */}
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
        />
      )}

      {/* === OPTIONAL AGENDA PREVIEW (only via "先看议程" or <8-char vague input) === */}
      {ctrl.stage === "breakdown" && warmupProps && (
        <AgendaWarmupPanel
          mode="agenda"
          {...warmupProps}
          selectedStarterId={ctrl.selectedStarterId}
          onBackToInput={ctrl.handleEditDilemma}
          onConvene={ctrl.handleConvene}
        />
      )}

      {/* === STAGE 2 (DIRECT): SPATIAL ROUNDTABLE STUDIO & WARM-UP LOBBY === */}
      {ctrl.stage === "roundtable" && (
        <section className="stage-fade-in space-y-4">
          {ctrl.fallbackTopicMismatch ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#E5E5E2] bg-[#F4F4F2] px-4 py-2.5 text-xs text-[#27272A]"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={2} aria-hidden="true" />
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
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#111111] px-3 py-1 text-xs font-medium text-white hover:bg-[#1763e8] disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>重试实时检索</span>
                </button>
                <button
                  type="button"
                  disabled={ctrl.isBusy}
                  onClick={ctrl.handleEditDilemma}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#E5E5E2] bg-white px-3 py-1 text-xs font-medium text-[#27272A] hover:border-[#D4D4CF] hover:text-[#111111] disabled:opacity-50"
                >
                  <ArrowLeft className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>返回换题 / 选相关预置</span>
                </button>
              </div>
            </div>
          ) : ctrl.degradedReason ? (
            <div className="flex items-start gap-2 rounded-xl border border-[#EFEFEC] bg-[#F4F4F2] px-4 py-2 text-xs text-[#52525B]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={2} aria-hidden="true" />
              <span>{ctrl.degradedReason}</span>
            </div>
          ) : null}

          {/* Non-blocking 4-second Warm-Up Lobby while real Zhihu veterans take their seats */}
          {ctrl.isConvening && ctrl.seats.length === 0 && warmupProps && (
            <AgendaWarmupPanel
              mode="warmup"
              {...warmupProps}
              onBackToInput={ctrl.handleEditDilemma}
              onCancelWarmup={ctrl.handleEditDilemma}
            />
          )}

          {ctrl.seats.length > 0 && (
            <>
              <div className="grid items-start gap-4 min-[1140px]:grid-cols-12">
                {/* LEFT: Sticky Spatial Circular Roundtable */}
                <div className="min-[1140px]:sticky min-[1140px]:top-4 min-[1140px]:col-span-7">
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
                    onChangeLeaning={ctrl.handleChangeLiveLeaning}
                    onSelectSeat={ctrl.handleSelectSeat}
                    onOpenSources={(list, label) => ctrl.setSourceModal({ sources: list, seatLabel: label })}
                    onAskWithWeights={ctrl.handleAskWithWeights}
                    contextTrigger={
                      ctrl.breakdown ? (
                        <button
                          type="button"
                          aria-expanded={ctrl.showContextDrawer}
                          onClick={ctrl.handleToggleContextDrawer}
                          className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                            ctrl.showContextDrawer || ctrl.selectedContextParts.length > 0
                              ? "bg-[#F4F4F2] text-[#111111]"
                              : "text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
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
                            <span className="font-mono tabular-nums text-[#1763e8]">
                              ({ctrl.selectedContextParts.length})
                            </span>
                          )}
                          {ctrl.showContextDrawer ? (
                            <ChevronUp className="h-3 w-3 shrink-0 text-[#71717A]" strokeWidth={1.85} aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3 w-3 shrink-0 text-[#71717A]" strokeWidth={1.85} aria-hidden="true" />
                          )}
                        </button>
                      ) : null
                    }
                    contextDrawer={
                      ctrl.breakdown && ctrl.showContextDrawer ? (
                        <div className="stage-fade-in mb-3 rounded-xl border border-[#EFEFEC] bg-[#FAFAFA] px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {oauthConfigured && !ctrl.zhihuUser ? (
                              <a
                                href="/api/auth/zhihu/login"
                                className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-[#1763e8] transition-colors hover:text-[#1354c7] hover:underline"
                              >
                                <span>登录知乎一键带入简介 →</span>
                              </a>
                            ) : (
                              <span className="text-[11px] text-[#71717A]">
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
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#52525B] transition-colors hover:text-[#1763e8]"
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
                                  className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                                    active
                                      ? "bg-[#111111] text-white"
                                      : "bg-[#EFF6FF] text-[#1763e8] hover:bg-[#DBEAFE]"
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
                                  className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                                    active
                                      ? "bg-[#111111] text-white"
                                      : "bg-[#F4F4F2] text-[#27272A] hover:bg-[#ECECE8]"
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
                              className="min-w-[180px] flex-1 rounded-lg border border-[#E5E5E2] bg-white px-2.5 py-1.5 text-xs text-[#111111] placeholder:text-[#71717A] transition-colors focus:border-[#111111]/40"
                            />
                            {ctrl.userContext.trim() && (
                              <button
                                type="button"
                                onClick={() => ctrl.applyUserContext("")}
                                className="tactile-btn min-h-8 rounded-lg px-2 py-1 text-xs text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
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
                  resonatedMap={ctrl.resonatedMap}
                  resonatedCount={ctrl.resonatedCount}
                  streamingTurnId={ctrl.streamingTurnId}
                  preparingSpeaker={ctrl.preparingSpeaker}
                  isStreaming={ctrl.pendingStream || Boolean(ctrl.streamingTurnId)}
                  roundIndex={ctrl.roundIndex}
                  isBusy={ctrl.isBusy}
                  targetSeatId={ctrl.targetSeatId}
                  onClearTargetSeat={() => ctrl.setTargetSeatId("")}
                  userFollowUp={ctrl.userFollowUp}
                  onChangeFollowUp={ctrl.setUserFollowUp}
                  followUpInputRef={ctrl.followUpInputRef}
                  activePromptChips={ctrl.activePromptChips}
                  includeZhida={ctrl.includeZhida}
                  onChangeIncludeZhida={ctrl.setIncludeZhida}
                  voice={ctrl.voice}
                  onInterruptStream={ctrl.handleInterruptStream}
                  onToggleResonate={ctrl.toggleResonate}
                  onChallengeTurn={ctrl.handleChallengeTurn}
                  onOpenSource={(src) => ctrl.setSourceModal({ sources: [src] })}
                  onNextTurn={ctrl.handleNextTurn}
                  onGenerateCard={ctrl.handleGenerateCard}
                />
              </div>
            </>
          )}
        </section>
      )}

      {/* === STAGE 3: DECISION CARD === */}
      {ctrl.stage === "card" && ctrl.card && (
        <div className="stage-fade-in mx-auto w-full max-w-3xl">
          <DecisionCardView
            key={ctrl.activeSavedRecordId ?? (ctrl.seats.length > 0 ? sessionInstanceKey : ctrl.card.generatedAt)}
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

      <footer className="mt-auto border-t border-[#EFEFEC] pt-4 pb-2 text-center text-[11px] leading-relaxed text-[#71717A]">
        2026 知乎黑客松 S3 · 纠结圆桌 · 内容基于知乎开放能力整理，仅供参考 · 刘看山形象版权归知乎所有
      </footer>

      <SourceDialog payload={ctrl.sourceModal} onClose={() => ctrl.setSourceModal(null)} />
    </div>
  );
}
