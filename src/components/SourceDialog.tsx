"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n/messages";
import { auditSourceCredibility } from "@/lib/roundtable/credibility";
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

export function SourceDialog({
  payload,
  locale = "zh",
  onClose,
}: {
  payload: SourceModalPayload | null;
  locale?: Locale;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [activeIdx, setActiveIdx] = useState(0);

  const sources = payload?.sources ?? [];
  const safeIdx = activeIdx < sources.length ? activeIdx : 0;
  const current = sources[safeIdx] ?? null;
  const audit = current ? auditSourceCredibility(`${current.title} ${current.excerpt}`) : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (payload && payload.sources.length > 0 && !dialog.open) {
      dialog.showModal();
    } else if ((!payload || payload.sources.length === 0) && dialog.open) {
      dialog.close();
    }
  }, [payload]);

  // Mandatory light-dismiss fallback for browsers without native `closedby` support (e.g., Safari)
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
      className="m-auto w-[min(92vw,580px)] rounded-3xl border border-stone-200 bg-white p-0 text-stone-900 shadow-2xl"
    >
      {current && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  {locale === "en" ? "Verified Zhihu Source" : "知乎原帖溯源"}
                </span>
                {payload?.seatLabel && (
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                    {locale === "en" ? `Seat: ${payload.seatLabel}` : `席位：${payload.seatLabel}`}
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
              className="shrink-0 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
            >
              {locale === "en" ? "Close" : "关闭"}
            </button>
          </div>

          {/* Multi-source switcher when a seat cites 2+ Zhihu posts */}
          {sources.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-1.5 border-b border-stone-100 pb-3">
              {sources.map((s, idx) => (
                <button
                  key={s.sourceId}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    idx === safeIdx
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  }`}
                >
                  支撑原帖 {idx + 1}（{s.voteUpCount}赞）
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-stone-500">
            <span>作者：{current.authorName}</span>
            <span>赞同：{current.voteUpCount}</span>
            <span>评论：{current.commentCount}</span>
            <span className="font-mono text-[11px] text-stone-400">{current.sourceId}</span>
          </div>

          {audit && (
            <div className="mt-3 rounded-2xl border border-stone-200/80 bg-stone-50/90 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-stone-700">
                  {locale === "en"
                    ? "Objective Source Check (Non-LLM)"
                    : "🔍 原帖客观体检（可数指标 · 非模型猜测）"}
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
                    {locale === "en" ? audit.verdictEn : audit.verdict}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-stone-600 shadow-2xs">
                    {locale === "en" ? audit.toneLabelEn : audit.toneLabel}
                  </span>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  {locale === "en" ? "First-hand" : "第一人称"}：
                  <strong>{audit.isFirstPerson ? "✓" : "—"}</strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  {locale === "en" ? "Data/Time" : "数据/时间线"}：
                  <strong>{audit.hasConcreteData ? "✓" : "—"}</strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  {locale === "en" ? "Nuanced" : "留余地"}：<strong>{audit.hedgedCount}</strong>
                </div>
                <div className="rounded-lg bg-white px-2 py-1 text-stone-700">
                  {locale === "en" ? "Absolute" : "绝对化"}：<strong>{audit.absoluteCount}</strong>
                </div>
              </div>
            </div>
          )}

          <blockquote className="mt-4 rounded-2xl border border-stone-200/70 bg-[#faf7f2] p-4 text-sm leading-relaxed text-stone-700">
            {current.excerpt}
          </blockquote>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-stone-400">
              {locale === "en"
                ? "Roundtable utterances are strictly grounded in the Zhihu excerpt above"
                : "圆桌发言严格基于上述知乎原帖摘录生成"}
            </p>
            <a
              href={current.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {locale === "en" ? "Read Full Post on Zhihu ↗" : "前往知乎看全文 ↗"}
            </a>
          </div>
        </div>
      )}
    </dialog>
  );
}
