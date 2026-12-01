"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Clock, ExternalLink, Link2, Search, ShieldCheck, X } from "lucide-react";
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

const SEGMENT_STYLE: Record<CredibilitySegment["kind"], string> = {
  plain: "",
  first_person: "rounded bg-emerald-100/90 px-1 py-0.5 font-medium text-emerald-950",
  data: "rounded bg-blue-100/90 px-1 py-0.5 font-medium text-blue-950",
  hedge: "rounded bg-stone-200/90 px-1 py-0.5 font-medium text-stone-800",
  absolute: "rounded bg-amber-200/85 px-1 py-0.5 font-medium text-amber-950",
};

export function SourceDialog({
  payload,
  onClose,
}: {
  payload: SourceModalPayload | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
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
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="m-auto max-h-[85dvh] w-[min(94vw,600px)] overflow-y-auto rounded-3xl border border-[#d6be9c]/70 bg-[#fffdf9] p-0 text-stone-900 shadow-2xl"
    >
      {current && (
        <div className="p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  知乎原帖溯源
                </span>
                {current.origin === "direct_question" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200/80 bg-blue-100/85 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                    <Link2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>原问题答主</span>
                  </span>
                )}
                {current.origin === "search_supplement" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-700">
                    <Search className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>站内延伸补充</span>
                  </span>
                )}
                {resolvedMentionedYear !== undefined && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${
                      resolvedMentionedYear <= OLDER_CYCLE_MAX_YEAR
                        ? "border border-amber-300/80 bg-amber-50 text-amber-900"
                        : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    <Clock className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>文中提及 {resolvedMentionedYear} 年</span>
                  </span>
                )}
                {payload?.seatLabel && (
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                    席位：{payload.seatLabel}
                  </span>
                )}
                {AUTHORITY_LABEL[current.authorityLevel] && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                    {AUTHORITY_LABEL[current.authorityLevel]}
                  </span>
                )}
              </div>
              <h2 id={titleId} className="mt-2.5 text-lg font-bold leading-snug text-stone-900">
                {current.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="关闭原帖窗口"
              className="tactile-btn inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100"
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
              className="mt-3 flex flex-wrap gap-1.5 border-b border-stone-100 pb-3"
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
                  className={`tactile-btn min-h-9 rounded-lg px-3 py-1.5 text-xs font-medium tabular-nums ${
                    idx === safeIdx
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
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

          <div
            id={`${tabsBaseId}-panel`}
            role={sources.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={sources.length > 1 ? `${tabsBaseId}-tab-${safeIdx}` : undefined}
          >
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs tabular-nums text-stone-600">
            <span>作者：{current.authorName}</span>
            <span>
              {current.voteUpCount > 0
                ? `赞同：${current.voteUpCount}`
                : current.origin === "direct_question"
                  ? "来源：原问题直连回答"
                  : "来源：知乎站内回答"}
            </span>
            {current.commentCount > 0 && <span>评论：{current.commentCount}</span>}
            <span className="font-mono text-[11px] text-stone-500">{current.sourceId}</span>
          </div>

          {audit && (
            <div className="mt-3 rounded-2xl border border-stone-200/80 bg-[#faf7f2] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-blue-700" strokeWidth={1.9} aria-hidden="true" />
                  <span>原帖客观体检（可数指标 · 非模型猜测）</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      audit.verdict === "亲历扎实"
                        ? "bg-emerald-100 text-emerald-800"
                        : audit.verdict === "亲历参考 · 留意前提"
                          ? "bg-blue-100 text-blue-800"
                          : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {audit.verdict}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-stone-600 shadow-2xs">
                    {audit.toneLabel}
                  </span>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] tabular-nums sm:grid-cols-4">
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  第一人称：<strong>{audit.isFirstPerson ? "✓" : "—"}</strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  数据/时间线：<strong>{audit.hasConcreteData ? "✓" : "—"}</strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  留余地：<strong>{audit.hedgedCount}</strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  绝对化：<strong>{audit.absoluteCount}</strong>
                </div>
              </div>
              {resolvedNotes.length > 0 && (
                <div className="mt-2 space-y-1">
                  {resolvedNotes.map((note, idx) => (
                    <p
                      key={idx}
                      className="flex items-start gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50/80 px-2.5 py-1 text-[11px] leading-relaxed text-amber-900"
                    >
                      <Clock className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span>{note}</span>
                    </p>
                  ))}
                </div>
              )}
              {hasHighlights && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                  <span>摘录高亮图例：</span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-900">
                    第一人称
                  </span>
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-900">
                    数据/时间线
                  </span>
                  <span className="rounded bg-stone-200 px-1.5 py-0.5 text-stone-800">
                    留余地
                  </span>
                  <span className="rounded bg-amber-200/85 px-1.5 py-0.5 text-amber-950">
                    绝对化
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="mt-4 rounded-2xl border border-stone-200/80 bg-white p-4 text-sm leading-relaxed text-stone-700">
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

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-stone-500">
              本段仅作摘录核对，完整语境请直达知乎原文
            </span>
            <a
              href={current.url}
              target="_blank"
              rel="noopener noreferrer"
              className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <span>前往知乎阅读原帖</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </a>
          </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
