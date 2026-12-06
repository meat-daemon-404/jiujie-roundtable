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
    <div className="mt-6 rounded-2xl border border-[#E5E5E2] bg-[#FAFAFA] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111111]">
            {isDebate ? (
              <>
                <Mic className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.9} aria-hidden="true" />
                <span>一线亲历者代表性观点 · 原帖实录</span>
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#52525B]" strokeWidth={1.9} aria-hidden="true" />
                <span>过来人时间胶囊 · 回望提醒</span>
              </>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-[#52525B]">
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
          className="tactile-btn print-hide min-h-8 rounded-lg border border-[#E5E5E2] bg-white px-2.5 py-1 text-xs font-medium text-[#111111] hover:bg-[#F4F4F2]"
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
              className={`print-avoid-break rounded-xl border bg-white transition-[border-color,box-shadow] duration-200 ${
                isOpen
                  ? "border-[#D4D4CF] shadow-[0_4px_16px_-10px_rgba(0,0,0,0.08)]"
                  : "border-[#E5E5E2] hover:border-[#111111]/30 print:border-[#E5E5E2]"
              }`}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenedMap((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                className={`tactile-btn flex w-full flex-col items-start gap-2.5 rounded-xl p-4 text-left print:border-b print:border-[#EFEFEC] print:pb-3 ${
                  isOpen ? "rounded-b-none border-b border-[#EFEFEC] pb-3" : ""
                }`}
              >
                <span className="flex w-full flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 max-w-full break-words rounded-full bg-[#F4F4F2] px-2.5 py-0.5 text-[11px] font-medium text-[#27272A]">
                    {isDebate ? "立场" : "路径"} {idx === 0 ? "A" : "B"} · {item.option}
                  </span>
                  <span
                    className={`print-hide inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isOpen
                        ? "border border-[#E5E5E2] bg-[#F4F4F2] text-[#52525B]"
                        : "bg-[#111111] text-white"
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
                <span className="block text-sm font-semibold leading-snug text-[#111111]">
                  {item.title}
                </span>
                {!isOpen && (
                  <span className="print-hide block text-xs tabular-nums text-[#52525B]">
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
                  <blockquote className="rounded-xl border border-[#EFEFEC] bg-[#FAFAFA] px-3 py-2 text-xs leading-relaxed text-[#52525B]">
                    <span className="font-semibold text-[#111111]">
                      原帖实录（{item.sourceAuthor || "知乎答主"}）：
                    </span>
                    “{item.verbatimQuote}”
                  </blockquote>
                )}

                <p
                  className={`${item.verbatimQuote ? "mt-2.5 " : ""}whitespace-pre-wrap text-[14px] leading-[1.68] text-[#27272A]`}
                >
                  {item.letter}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#EFEFEC] pt-2.5 text-[11px] text-[#71717A]">
                  <span>核对出处「{item.groundedSeatLabel}」：</span>
                  {linkedSources.length > 0 ? (
                    linkedSources.map((src) => (
                      <a
                        key={src.sourceId}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 rounded-md border border-[#1763e8]/20 bg-[#EFF6FF] px-1.5 py-0.5 font-medium tabular-nums text-[#1354c7] transition-colors hover:bg-blue-100"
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
