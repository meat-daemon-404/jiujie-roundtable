"use client";

import { useState } from "react";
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
  const [openedMap, setOpenedMap] = useState<Record<number, boolean>>({});
  if (!letters || letters.length === 0) return null;

  const isDebate = topicKind === "public_debate";
  const sourceMap = new Map(sources.map((s) => [s.sourceId, s]));

  return (
    <div className="mt-6 rounded-2xl border border-[#d6be9c]/80 bg-gradient-to-br from-[#fdf9f1] via-[#fbf6eb] to-[#f4ead8] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-stone-900">
            {isDebate
              ? "🎙️ 一线亲历者代表性观点 · 原帖实录"
              : "🕰️ 过来人时间胶囊 · 回望提醒"}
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
          className="print-hide min-h-8 rounded-lg border border-[#d6be9c] bg-white/85 px-2.5 py-1 text-xs font-semibold text-amber-950 transition hover:bg-white"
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
          const linkedSources = item.sourceIds
            .map((id) => sourceMap.get(id))
            .filter((s): s is SourceReference => Boolean(s));

          return (
            <div
              key={`${item.option}_${idx}`}
              className={`print-avoid-break rounded-2xl border transition-all ${
                isOpen
                  ? "border-amber-300/90 bg-white/95 shadow-sm"
                  : "border-[#d6be9c]/80 bg-[#faf4e8]/90 hover:border-amber-400 hover:bg-white print:border-amber-300/90 print:bg-white"
              }`}
            >
              {!isOpen && (
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => setOpenedMap((prev) => ({ ...prev, [idx]: true }))}
                  className="flex w-full flex-col items-start gap-2.5 p-4 text-left print:hidden"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950">
                      {isDebate ? "立场" : "路径"} {idx === 0 ? "A" : "B"} · {item.option}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-700 px-2.5 py-0.5 text-[11px] font-semibold text-amber-50 shadow-2xs">
                      {isDebate ? "🎙️ 展开观点" : "🕰️ 开启胶囊"}
                    </span>
                  </div>
                  <p className="text-sm font-bold leading-snug text-stone-900">{item.title}</p>
                  <p className="text-xs text-stone-500">
                    原帖答主：{item.sourceAuthor || item.groundedSeatLabel}
                    {item.sourceVotes && item.sourceVotes > 0 ? ` · ${item.sourceVotes}赞` : ""}
                  </p>
                </button>
              )}

              <div className={isOpen ? "stage-fade-in p-4" : "hidden p-4 print:block"}>
                <div className="flex items-start justify-between gap-2 border-b border-amber-100 pb-2.5">
                  <div>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      {isDebate ? "立场" : "路径"} {idx === 0 ? "A" : "B"} · {item.option}
                    </span>
                    <h4 className="mt-1.5 text-xs font-bold text-stone-900">{item.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenedMap((prev) => ({ ...prev, [idx]: false }))}
                    className="print-hide shrink-0 rounded-md px-2 py-0.5 text-xs text-stone-500 hover:bg-stone-100 hover:text-stone-700"
                  >
                    收起
                  </button>
                </div>

                {item.verbatimQuote && (
                  <blockquote className="mt-3 rounded-xl border-l-2 border-amber-400 bg-[#faf7f2] px-3 py-2 text-xs leading-relaxed text-stone-600">
                    <span className="font-semibold text-stone-700">
                      原帖实录（{item.sourceAuthor || "知乎答主"}）：
                    </span>
                    “{item.verbatimQuote}”
                  </blockquote>
                )}

                <p className="mt-2.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-stone-700">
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
                        className="rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700 hover:bg-blue-100"
                      >
                        {src.authorName}
                        {src.voteUpCount > 0 ? ` · ${src.voteUpCount}赞` : ""} ↗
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
