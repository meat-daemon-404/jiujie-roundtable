"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Clock, ExternalLink, Link2, MessageSquarePlus, Search, ShieldCheck, X } from "lucide-react";
import { toast } from "@/components/ToastHost";
import { buildAuthorFollowUpDraft } from "@/lib/roundtable/author-reply";
import { copyTextToClipboard } from "@/lib/roundtable/clipboard";
import {
  auditSourceCredibility,
  OLDER_CYCLE_MAX_YEAR,
  segmentCredibilityExcerpt,
  type CredibilitySegment,
} from "@/lib/roundtable/credibility";
import type { SourceReference } from "@/lib/roundtable/types";

export interface SourceModalPayload {
  sources: SourceReference[];
  seatLabel?: string;
}

const AUTHORITY_LABEL: Record<string, string> = {
  "4": "超高权威",
  "3": "高权威",
  "2": "中权威",
  "1": "社区分享",
};

function resolveAuthorityLabel(authorityLevel: string, voteUpCount: number): string | null {
  const raw = AUTHORITY_LABEL[authorityLevel] ?? (
    authorityLevel === "超高权威" ||
    authorityLevel === "高权威" ||
    authorityLevel === "中权威" ||
    authorityLevel === "社区参考" ||
    authorityLevel === "社区分享"
      ? authorityLevel
      : null
  );
  if (!raw) return null;
  if (raw === "超高权威") {
    if (voteUpCount < 50) return voteUpCount >= 10 ? "中权威" : "社区参考";
    if (voteUpCount < 200) return "高权威";
    return "超高权威";
  }
  if (raw === "高权威") {
    if (voteUpCount < 50) return voteUpCount >= 10 ? "中权威" : "社区参考";
    return "高权威";
  }
  return raw;
}

const SEGMENT_STYLE: Record<CredibilitySegment["kind"], string> = {
  plain: "",
  first_person: "rounded bg-emerald-100/90 px-1 py-0.5 font-medium text-emerald-950",
  data: "rounded bg-blue-100/90 px-1 py-0.5 font-medium text-blue-950",
  hedge: "rounded bg-[#F6F7F9] px-1 py-0.5 font-medium text-[#373A40]",
  absolute: "rounded bg-amber-200/85 px-1 py-0.5 font-medium text-amber-950",
};

export function SourceDialog({
  payload,
  dilemmaSummary,
  userContext,
  onClose,
}: {
  payload: SourceModalPayload | null;
  dilemmaSummary?: string;
  userContext?: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);
  const titleId = useId();
  const tabsBaseId = useId();
  const [activeSelection, setActiveSelection] = useState<{
    payload: SourceModalPayload | null;
    idx: number;
  }>({ payload: null, idx: 0 });
  const activeIdx = activeSelection.payload === payload ? activeSelection.idx : 0;
  const setActiveIdx = (idx: number) => setActiveSelection({ payload, idx });

  const handleSourceTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (sources.length <= 1) return;
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % sources.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + sources.length) % sources.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = sources.length - 1;
    else return;
    e.preventDefault();
    setActiveIdx(nextIdx);
    tabRefs.current[nextIdx]?.focus();
  };

  const sources = payload?.sources ?? [];
  const safeIdx = activeIdx < sources.length ? activeIdx : 0;
  const current = sources[safeIdx] ?? null;
  const audit = current ? auditSourceCredibility(`${current.title} ${current.excerpt}`) : null;
  const resolvedMentionedYear = current ? (current.mentionedYear ?? audit?.mentionedYear) : undefined;
  const resolvedNotes =
    audit && audit.notes.length > 0
      ? audit.notes
      : resolvedMentionedYear !== undefined && resolvedMentionedYear <= OLDER_CYCLE_MAX_YEAR
        ? [`文中提及 ${resolvedMentionedYear} 年经历，请注意结合当前最新行情对照看`]
        : [];
  const resolvedAuthorityLabel = current
    ? resolveAuthorityLabel(current.authorityLevel, current.voteUpCount)
    : null;
  const highlightedSegments = current ? segmentCredibilityExcerpt(current.excerpt) : [];
  const hasHighlights = highlightedSegments.some((s) => s.kind !== "plain");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (payload && payload.sources.length > 0 && !dialog.open) {
      dialog.showModal();
    } else if ((!payload || payload.sources.length === 0) && dialog.open) {
      dialog.close();
    }
  }, [payload]);

  // Light-dismiss fallback for browsers without native `closedby` support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const isInside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isInside) {
        dialog.close();
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, []);

  const handleClose = () => {
    setActiveIdx(0);
    setCopiedReply(false);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    onClose();
  };

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const handleCopyAuthorFollowUp = async () => {
    if (!current) return;
    const draft = buildAuthorFollowUpDraft(current, dilemmaSummary, userContext);
    const ok = await copyTextToClipboard(draft);
    if (!ok) {
      toast.error("复制失败，请稍后重试");
      return;
    }
    setCopiedReply(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopiedReply(false), 2600);
    toast.success("已复制给答主的礼貌追问", {
      description: "可直接粘贴到知乎原帖评论区，向这位过来人进一步请教",
      duration: 5000,
      action: {
        label: "直达原帖评论区 ↗",
        onClick: () => {
          window.open(current.url, "_blank", "noopener,noreferrer");
        },
      },
    });
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="m-auto max-h-[85dvh] w-[min(94vw,600px)] overflow-y-auto rounded-lg border border-[#EBEBEB] bg-white p-0 text-[#191B1F] shadow-2xl"
    >
      {current && (
        <div>
          <div className="border-b border-[#F0F2F7] bg-[#FAFBFD] px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-xs font-semibold text-[#0066FF]">
                    知乎原帖溯源
                  </span>
                  {current.origin === "direct_question" && (
                    <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#0066FF]">
                      <Link2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>原问题答主</span>
                    </span>
                  )}
                  {current.origin === "search_supplement" && (
                    <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#EBEBEB] bg-white px-2 py-0.5 text-[11px] font-medium text-[#373A40]">
                      <Search className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>站内延伸补充</span>
                    </span>
                  )}
                  {resolvedMentionedYear !== undefined && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                        resolvedMentionedYear <= OLDER_CYCLE_MAX_YEAR
                          ? "border border-amber-300/80 bg-amber-50 text-amber-900"
                          : "border border-[#EBEBEB] bg-white text-[#646A73]"
                      }`}
                    >
                      <Clock className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>文中提及 {resolvedMentionedYear} 年</span>
                    </span>
                  )}
                  {payload?.seatLabel && (
                    <span className="rounded-[4px] border border-[#EBEBEB] bg-white px-2 py-0.5 text-xs font-medium text-[#373A40]">
                      席位：{payload.seatLabel}
                    </span>
                  )}
                  {resolvedAuthorityLabel && (
                    <span className="rounded-[4px] bg-[#F6F7F9] px-2 py-0.5 text-[11px] font-medium text-[#646A73]">
                      {resolvedAuthorityLabel}
                    </span>
                  )}
                </div>
                <h2 id={titleId} className="font-editorial mt-2.5 text-lg font-bold leading-snug tracking-[-0.015em] text-[#191B1F]">
                  {current.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="关闭原帖窗口"
                className="tactile-btn inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
              >
                <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>关闭</span>
              </button>
            </div>

            {/* Multi-source switcher with accessible tablist semantics */}
            {sources.length > 1 && (
              <div
                role="tablist"
                aria-label="切换支撑原帖"
                className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[#F0F2F7] pt-3"
              >
                {sources.map((s, idx) => (
                  <button
                    key={s.sourceId}
                    id={`${tabsBaseId}-tab-${idx}`}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={idx === safeIdx}
                    aria-controls={`${tabsBaseId}-panel`}
                    tabIndex={idx === safeIdx ? 0 : -1}
                    onKeyDown={(e) => handleSourceTabKeyDown(e, idx)}
                    onClick={() => setActiveIdx(idx)}
                    className={`tactile-btn min-h-8 rounded-md px-3 py-1 text-xs font-medium tabular-nums ${
                      idx === safeIdx
                        ? "bg-[#0066FF] text-white"
                        : "border border-[#EBEBEB] bg-white text-[#646A73] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                    }`}
                  >
                    支撑原帖 {idx + 1}（
                    {s.voteUpCount > 0
                      ? `${s.voteUpCount}赞`
                      : s.origin === "direct_question"
                        ? "原问题答主"
                        : "知乎原帖"}
                    ）
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            id={`${tabsBaseId}-panel`}
            role={sources.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={sources.length > 1 ? `${tabsBaseId}-tab-${safeIdx}` : undefined}
            className="p-4 sm:p-6"
          >
          <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-[#646A73]">
            <span>作者：{current.authorName}</span>
            <span>
              {current.voteUpCount > 0
                ? `赞同：${current.voteUpCount}`
                : current.origin === "direct_question"
                  ? "来源：原问题直连回答"
                  : "来源：知乎站内回答"}
            </span>
            {current.commentCount > 0 && <span>评论：{current.commentCount}</span>}
            <span className="font-mono text-[11px] text-[#8590A6]">{current.sourceId}</span>
          </div>

          {audit && (
            <div className="mt-3 rounded-lg border border-[#F0F2F7] bg-[#F6F7F9] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-[#191B1F]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                  <span>原帖客观体检</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-[4px] px-2 py-0.5 font-semibold ${
                      audit.verdict === "亲历扎实"
                        ? "bg-emerald-100 text-emerald-800"
                        : audit.verdict === "亲历参考 · 留意前提"
                          ? "bg-[#0066FF]/[0.08] text-[#0066FF]"
                          : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {audit.verdict}
                  </span>
                  <span className="rounded-[4px] border border-[#EBEBEB] bg-white px-2 py-0.5 text-[#646A73]">
                    {audit.toneLabel}
                  </span>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] tabular-nums sm:grid-cols-4">
                <div className="rounded-md border border-[#EBEBEB] bg-white px-2 py-1 text-[#373A40]">
                  第一人称：<strong>{audit.isFirstPerson ? "✓" : "—"}</strong>
                </div>
                <div className="rounded-md border border-[#EBEBEB] bg-white px-2 py-1 text-[#373A40]">
                  数据/时间线：<strong>{audit.hasConcreteData ? "✓" : "—"}</strong>
                </div>
                <div className="rounded-md border border-[#EBEBEB] bg-white px-2 py-1 text-[#373A40]">
                  留余地：<strong>{audit.hedgedCount}</strong>
                </div>
                <div className="rounded-md border border-[#EBEBEB] bg-white px-2 py-1 text-[#373A40]">
                  绝对化：<strong>{audit.absoluteCount}</strong>
                </div>
              </div>
              {resolvedNotes.length > 0 && (
                <div className="mt-2 space-y-1">
                  {resolvedNotes.map((note, idx) => (
                    <p
                      key={idx}
                      className="flex items-start gap-1.5 rounded-md border border-amber-200/80 bg-amber-50/80 px-2.5 py-1 text-[11px] leading-relaxed text-amber-900"
                    >
                      <Clock className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>{note}</span>
                    </p>
                  ))}
                </div>
              )}
              {hasHighlights && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#646A73]">
                  <span>摘录高亮图例：</span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-900">
                    第一人称
                  </span>
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-900">
                    数据/时间线
                  </span>
                  <span className="rounded bg-[#E6E8EE] px-1.5 py-0.5 text-[#373A40]">
                    留余地
                  </span>
                  <span className="rounded bg-amber-200/85 px-1.5 py-0.5 text-amber-950">
                    绝对化
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="mt-4 rounded-lg border border-[#EBEBEB] bg-white p-4 text-[14px] leading-[1.7] text-[#373A40] sm:p-5">
            {highlightedSegments.map((seg, i) =>
              seg.kind === "plain" ? (
                <span key={i}>{seg.text}</span>
              ) : (
                <mark key={i} className={SEGMENT_STYLE[seg.kind]}>
                  {seg.text}
                </mark>
              )
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs text-[#8590A6]">
              完整语境与后续讨论请直达知乎原文
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyAuthorFollowUp()}
                title="结合你当前纠结与处境，一键生成并复制给这位知乎答主的礼貌追问"
                className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#0066FF]/35 bg-[#0066FF]/[0.06] px-3 py-2 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.12]"
              >
                {copiedReply ? (
                  <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                )}
                <span>{copiedReply ? "已复制追问" : "复制追问请教答主"}</span>
              </button>
              <a
                href={current.url}
                target="_blank"
                rel="noopener noreferrer"
                className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[#0066FF] px-4 py-2 text-sm font-medium text-white hover:bg-[#005CE6]"
              >
                <span>前往知乎阅读原帖</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              </a>
            </div>
          </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
