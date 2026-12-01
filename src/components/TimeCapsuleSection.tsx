"use client";

import { useId, useState } from "react";
import { ArrowUpRight, ChevronUp, Clock, Mic } from "lucide-react";
import type { FutureLetter, SourceReference } from "@/lib/roundtable/types";

interface TimeCapsuleSectionProps {
  letters: FutureLetter[];
  sources: SourceReference[];
  topicKind?: "personal_choice" | "public_debate";
}

export function TimeCapsuleSection({
  letters,
  sources,
  topicKind,
}: TimeCapsuleSectionProps) {
  const uid = useId();
  const [openedMap, setOpenedMap] = useState<Record<number, boolean>>({});
  if (!letters || letters.length === 0) return null;

  const isDebate = topicKind === "public_debate";
  const sourceMap = new Map(sources.map((s) => [s.sourceId, s]));

  return (
    <div className="mt-6 rounded-2xl border border-[#d6be9c]/80 bg-gradient-to-br from-[#fdf9f1] via-[#fbf6eb] to-[#f4ead8] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900">
            {isDebate ? (
              <>
                <Mic className="h-3.5 w-3.5 shrink-0 text-amber-800" strokeWidth={1.9} aria-hidden="true" />
                <span>一线亲历者代表性观点 · 原帖实录</span>
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-800" strokeWidth={1.9} aria-hidden="true" />
                <span>过来人时间胶囊 · 回望提醒</span>
              </>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-stone-600">
            {isDebate
              ? "摘取两派知乎一线亲历者的真实原话与核心判断，帮你在喧嚣热议中看清事实与前提"
              : "不假扮“未来的你”做情感诱导——只拆开两位走过不同岔路的知乎过来人，结合真实原话留下的回望提醒"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const allOpen = letters.every((_, i) => openedMap[i]);
            setOpenedMap(
              allOpen ? {} : Object.fromEntries(letters.map((_, i) => [i, true]))
            );
          }}
          className="tactile-btn print-hide min-h-8 rounded-lg border border-[#d6be9c] bg-white/85 px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-white"
        >
          {letters.every((_, i) => openedMap[i])
            ? "全部收起"
            : isDebate
              ? "全部展开"
              : "一键全拆"}
        </button>
      </div>

      <div className="mt-3.5 grid items-start gap-3 sm:grid-cols-2">
        {letters.map((item, idx) => {
          const isOpen = Boolean(openedMap[idx]);
          const panelId = `${uid}-capsule-panel-${idx}`;
          const linkedSources = item.sourceIds
            .map((id) => sourceMap.get(id))
            .filter((s): s is SourceReference => Boolean(s));

          return (
            <div
              key={`${item.option}_${idx}`}
              className={`print-avoid-break rounded-2xl border transition-[border-color,background-color,box-shadow] duration-200 ${
                isOpen
                  ? "border-amber-300/90 bg-white/95 shadow-sm"
                  : "salon-hover-lift border-[#d6be9c]/80 bg-[#faf4e8]/90 hover:border-amber-400 hover:bg-white print:border-amber-300/90 print:bg-white"
              }`}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenedMap((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                className={`tactile-btn flex w-full flex-col items-start gap-2.5 rounded-2xl p-4 text-left print:border-b print:border-amber-100 print:pb-3 ${
                  isOpen ? "rounded-b-none border-b border-amber-100 pb-3" : ""
                }`}
              >
                <span className="flex w-full flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 max-w-full break-words rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950">
                    {isDebate ? "立场" : "路径"} {idx === 0 ? "A" : "B"} · {item.option}
                  </span>
                  <span
                    className={`print-hide inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      isOpen
                        ? "border border-stone-200 bg-stone-100 text-stone-600"
                        : "bg-rose-700 text-amber-50 shadow-2xs"
                    }`}
                  >
                    {isOpen ? (
                      <>
                        <span>收起</span>
                        <ChevronUp className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      </>
                    ) : isDebate ? (
                      <>
                        <Mic className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>展开观点</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>开启胶囊</span>
                      </>
                    )}
                  </span>
                </span>
                <span className="block text-sm font-bold leading-snug text-stone-900">
                  {item.title}
                </span>
                {!isOpen && (
                  <span className="print-hide block text-xs text-stone-500">
                    原帖答主：{item.sourceAuthor || item.groundedSeatLabel}
                    {item.sourceVotes && item.sourceVotes > 0 ? ` · ${item.sourceVotes}赞` : ""}
                  </span>
                )}
              </button>

              <div
                id={panelId}
                className={isOpen ? "stage-fade-in px-4 pt-3 pb-4" : "hidden px-4 pt-3 pb-4 print:block"}
              >
                {item.verbatimQuote && (
                  <blockquote className="rounded-xl border border-amber-200/85 bg-[#faf7f2] px-3 py-2 text-xs leading-relaxed text-stone-600">
                    <span className="font-semibold text-stone-700">
                      原帖实录（{item.sourceAuthor || "知乎答主"}）：
                    </span>
                    “{item.verbatimQuote}”
                  </blockquote>
                )}

                <p
                  className={`${item.verbatimQuote ? "mt-2.5 " : ""}whitespace-pre-wrap text-[13.5px] leading-relaxed text-stone-700`}
                >
                  {item.letter}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500">
                  <span>核对出处「{item.groundedSeatLabel}」：</span>
                  {linkedSources.length > 0 ? (
                    linkedSources.map((src) => (
                      <a
                        key={src.sourceId}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700 transition-colors hover:bg-blue-100"
                      >
                        <span>
                          {src.authorName}
                          {src.voteUpCount > 0 ? ` · ${src.voteUpCount}赞` : ""}
                        </span>
                        <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      </a>
                    ))
                  ) : (
                    <span>本场知乎原帖</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
