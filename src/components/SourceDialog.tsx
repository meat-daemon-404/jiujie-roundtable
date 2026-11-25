"use client";

import { useEffect, useId, useRef } from "react";
import type { SourceReference } from "@/lib/roundtable/types";

export function SourceDialog({
  source,
  onClose,
}: {
  source: SourceReference | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (source && !dialog.open) {
      dialog.showModal();
    } else if (!source && dialog.open) {
      dialog.close();
    }
  }, [source]);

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

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(92vw,560px)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {source && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                知乎原帖溯源 · {source.sourceId}
              </span>
              <h2 id={titleId} className="mt-2 text-lg font-semibold leading-snug text-slate-900">
                {source.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="关闭原帖窗口"
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              关闭
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>作者：{source.authorName}</span>
            <span>赞同：{source.voteUpCount}</span>
            <span>评论：{source.commentCount}</span>
          </div>

          <blockquote className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
            {source.excerpt}
          </blockquote>

          <div className="mt-5 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-400">圆桌发言严格基于上述知乎原帖摘录生成</p>
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700"
            >
              前往知乎看全文 ↗
            </a>
          </div>
        </div>
      )}
    </dialog>
  );
}
