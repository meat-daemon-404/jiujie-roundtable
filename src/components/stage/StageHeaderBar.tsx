"use client";

import type { KeyboardEvent, ReactNode, RefObject } from "react";
import {
  Armchair,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
  Search,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { EvidenceAudit } from "@/lib/roundtable/types";

export interface StageHeaderBarProps {
  seatCount: number;
  spokenCount?: number;
  isDebate: boolean;
  showQuickGuide: boolean;
  onToggleQuickGuide: () => void;
  onDismissQuickGuide: () => void;
  contextTrigger?: ReactNode;
  contextDrawer?: ReactNode;
  evidenceAudit?: EvidenceAudit | null;
  showAuditDetails: boolean;
  onToggleAuditDetails: () => void;
  sentimentCounts: { positive: number; mixed: number; regret: number };
  modeLabel?: string;
  hasCompareView: boolean;
  effectiveViewMode: "spatial" | "compare";
  onSelectViewMode: (mode: "spatial" | "compare") => void;
  onViewTabKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  spatialTabRef: RefObject<HTMLButtonElement | null>;
  compareTabRef: RefObject<HTMLButtonElement | null>;
  spatialTabId: string;
  compareTabId: string;
  spatialPanelId: string;
  comparePanelId: string;
}

export function StageHeaderBar({
  seatCount,
  spokenCount,
  isDebate,
  showQuickGuide,
  onToggleQuickGuide,
  onDismissQuickGuide,
  contextTrigger,
  contextDrawer,
  evidenceAudit,
  showAuditDetails,
  onToggleAuditDetails,
  sentimentCounts,
  modeLabel,
  hasCompareView,
  effectiveViewMode,
  onSelectViewMode,
  onViewTabKeyDown,
  spatialTabRef,
  compareTabRef,
  spatialTabId,
  compareTabId,
  spatialPanelId,
  comparePanelId,
}: StageHeaderBarProps) {
  const t = MESSAGES;

  return (
    <>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-1.5 w-1.5 rounded-full bg-[#0066FF]" />
          <span className="text-xs font-semibold text-[#191B1F]">
            {isDebate ? `圆桌现场 · ${seatCount} 位知乎答主` : t.seatStageTitle(seatCount)}
          </span>
          {spokenCount !== undefined && seatCount > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-[#8590A6]">
              已发言 {Math.min(spokenCount, seatCount)}/{seatCount}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 text-xs">
          <button
            type="button"
            aria-expanded={showQuickGuide}
            onClick={onToggleQuickGuide}
            className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
              showQuickGuide
                ? "bg-[#0066FF]/[0.08] text-[#0066FF]"
                : "text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>玩法</span>
          </button>
          {contextTrigger}
          {evidenceAudit && (
            <button
              type="button"
              aria-expanded={showAuditDetails}
              onClick={onToggleAuditDetails}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium tabular-nums text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#0066FF]"
            >
              <Search className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
              <span>
                {evidenceAudit.seatSourceCount} 篇原帖
                {evidenceAudit.totalVotes > 0
                  ? ` · ${evidenceAudit.totalVotes.toLocaleString()}赞`
                  : ""}
              </span>
              {showAuditDetails ? (
                <ChevronUp className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}
          <div
            role="tablist"
            aria-label="圆桌视图切换"
            className="inline-flex rounded-md bg-[#F6F7F9] p-0.5 text-xs"
          >
            <button
              ref={spatialTabRef}
              id={spatialTabId}
              type="button"
              role="tab"
              aria-selected={effectiveViewMode === "spatial"}
              aria-controls={spatialPanelId}
              tabIndex={effectiveViewMode === "spatial" ? 0 : -1}
              onKeyDown={onViewTabKeyDown}
              onClick={() => onSelectViewMode("spatial")}
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2.5 py-0.5 font-medium ${
                effectiveViewMode === "spatial"
                  ? "bg-[#0066FF] text-white shadow-xs"
                  : "text-[#646A73] hover:text-[#191B1F]"
              }`}
            >
              <Armchair className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>围坐圆桌</span>
            </button>
            {hasCompareView && (
              <button
                ref={compareTabRef}
                id={compareTabId}
                type="button"
                role="tab"
                aria-selected={effectiveViewMode === "compare"}
                aria-controls={comparePanelId}
                tabIndex={effectiveViewMode === "compare" ? 0 : -1}
                onKeyDown={onViewTabKeyDown}
                onClick={() => onSelectViewMode("compare")}
                className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[4px] px-2.5 py-0.5 font-medium ${
                  effectiveViewMode === "compare"
                    ? "bg-[#0066FF] text-white shadow-xs"
                    : "text-[#646A73] hover:text-[#191B1F]"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>理性对照</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {contextDrawer}

      {showQuickGuide && (
        <div className="stage-fade-in mb-2.5 rounded-md border border-[#DCE8FF] bg-[#F5F9FF] px-3.5 py-2.5 text-xs text-[#373A40]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#0066FF]">新手 3 步玩法 · 60 秒上手纠结圆桌</span>
            <button
              type="button"
              onClick={onDismissQuickGuide}
              className="tactile-btn rounded-[4px] bg-white px-2 py-0.5 text-[11px] font-medium text-[#0066FF] shadow-2xs hover:bg-[#EAF2FF]"
            >
              知道了
            </button>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-[4px] bg-white/90 px-2.5 py-1.5">
              <p className="font-semibold text-[#191B1F]">① 看实录 · 核原帖</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#646A73]">
                在圆桌实录区看 4 位过来人互相拆台，点任意发言里的「来源」核对知乎原帖。
              </p>
            </div>
            <div className="rounded-[4px] bg-white/90 px-2.5 py-1.5">
              <p className="font-semibold text-[#191B1F]">② 点席位 · 砸黑天鹅</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#646A73]">
                点下方任意席位单独追问，或展开「砸黑天鹅」测最坏情况退路。
              </p>
            </div>
            <div className="rounded-[4px] bg-white/90 px-2.5 py-1.5">
              <p className="font-semibold text-[#191B1F]">③ 带走决策卡</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#646A73]">
                聊 1–2 轮后点实录区底部的「生成决策卡」，一键存成海报和行动清单。
              </p>
            </div>
          </div>
        </div>
      )}

      {showAuditDetails && evidenceAudit && (
        <div className="stage-fade-in mb-3 space-y-2 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3.5 py-2.5 text-xs tabular-nums text-[#373A40]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#191B1F]">白盒漏斗：</span>
              <span>实查知乎 {evidenceAudit.rawFetched} 帖</span>
              <span className="text-[#8590A6]">→</span>
              <span>
                去重/去噪 {evidenceAudit.dedupOrFiltered} 帖（候选 {evidenceAudit.candidatesKept} 篇）
              </span>
              <span className="text-[#8590A6]">→</span>
              <span className="font-semibold text-[#0066FF]">
                入座 {evidenceAudit.seatSourceCount} 篇原帖
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-[4px] bg-white px-2 py-0.5 font-medium text-[#373A40]">
                {t.positiveTag} {sentimentCounts.positive}
              </span>
              <span className="rounded-[4px] bg-white px-2 py-0.5 font-medium text-[#646A73]">
                {t.mixedTag} {sentimentCounts.mixed}
              </span>
              <span className="rounded-[4px] bg-white px-2 py-0.5 font-medium text-[#646A73]">
                {t.regretTag} {sentimentCounts.regret}
              </span>
              {modeLabel && (
                <span className="rounded-[4px] border border-[#EBEBEB] bg-white px-2 py-0.5 text-[#8590A6]">
                  {modeLabel}
                </span>
              )}
            </div>
          </div>

          {(evidenceAudit.directSourceCount ?? 0) > 0 &&
            (evidenceAudit.supplementSourceCount ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EBEBEB] pt-2 text-[11px] text-[#8590A6]">
                <span className="font-semibold text-[#373A40]">来源血统：</span>
                <span>
                  <span className="font-medium text-[#0066FF]">
                    原问题答主 {evidenceAudit.directSourceCount} 篇
                  </span>
                  {" + "}
                  <span className="font-medium text-[#373A40]">
                    站内延伸补充 {evidenceAudit.supplementSourceCount} 篇
                  </span>
                </span>
              </div>
            )}

          {evidenceAudit.temporalWarning && (
            <div className="flex items-start gap-1.5 border-t border-[#EBEBEB] pt-2 text-[11px] leading-relaxed text-[#646A73]">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
              <span>{evidenceAudit.temporalWarning}</span>
            </div>
          )}
        </div>
      )}

      {evidenceAudit?.sampleSkewWarning && (
        <div className="mb-2.5 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-1.5 text-xs leading-relaxed text-[#646A73]">
          {evidenceAudit.sampleSkewWarning}
        </div>
      )}
    </>
  );
}
