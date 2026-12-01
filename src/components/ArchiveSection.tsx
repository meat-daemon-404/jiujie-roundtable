"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Archive, BookmarkPlus, CheckCircle2, History, X } from "lucide-react";
import type { DecisionCard, SavedRoundtableRecord } from "@/lib/roundtable/types";

interface ArchiveSectionProps {
  items: SavedRoundtableRecord[];
  title: string;
  onOpenCard: (card: DecisionCard, recordId: string) => void;
  onDelete: (id: string) => void;
  onCheckIn: (id: string, value: number) => void;
}

export function ArchiveSection({
  items,
  title,
  onOpenCard,
  onDelete,
  onCheckIn,
}: ArchiveSectionProps) {
  const [checkInRecordId, setCheckInRecordId] = useState<string | null>(null);
  const [checkInValue, setCheckInValue] = useState(50);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (confirmDeleteId) {
      cancelDeleteRef.current?.focus();
    }
  }, [confirmDeleteId]);

  if (items.length === 0) return null;

  return (
    <section className="rounded-3xl border border-[#dfd2be]/90 bg-[#fffdf9]/90 p-4 shadow-2xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-stone-600 uppercase">
          <Archive className="h-3.5 w-3.5 shrink-0 text-amber-800" strokeWidth={1.85} aria-hidden="true" />
          <span>
            {title}（{items.length}）
          </span>
        </h3>
        <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
          <History className="h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.85} aria-hidden="true" />
          <span>刘看山回访：过几天回来记录一次新倾向，演化曲线会自动追加复盘节点</span>
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const isDebate = item.card.topicKind === "public_debate";
          const isCheckingIn = checkInRecordId === item.id && Boolean(item.card.leaning);
          const isConfirmingDelete = confirmDeleteId === item.id;
          return (
            <div
              key={item.id}
              className="salon-hover-lift flex flex-col gap-2 rounded-2xl border border-[#dfd2be]/90 bg-white p-3.5 shadow-2xs hover:border-[#c89d66]"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenCard(item.card, item.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="line-clamp-1 text-xs font-bold text-stone-900 transition-colors hover:text-blue-700">
                    {item.dilemmaTitle}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-stone-500">
                    <span>
                      {item.seatCount} 席 · {item.sourceCount} 篇知乎原帖
                    </span>
                    {item.card.nextStepActions?.length ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>
                          {isDebate ? "核查" : "行动"} {item.completedActionIndices?.length ?? 0}/
                          {item.card.nextStepActions.length}
                        </span>
                      </span>
                    ) : null}
                  </p>
                </button>
                {isConfirmingDelete ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(item.id);
                        setConfirmDeleteId(null);
                      }}
                      className="tactile-btn min-h-8 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                    >
                      确认删
                    </button>
                    <button
                      ref={cancelDeleteRef}
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="tactile-btn min-h-8 rounded-md border border-stone-200 px-2 py-1 text-[11px] text-stone-600 hover:bg-stone-100"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`删除档案：${item.dilemmaTitle}`}
                    onClick={() => setConfirmDeleteId(item.id)}
                    className="tactile-btn inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>

              {item.card.leaning && !isCheckingIn && (() => {
                const { currentValue, leftOption, rightOption } = item.card.leaning;
                const leaningSummary =
                  currentValue < 40
                    ? `上次${isDebate ? "认同" : "偏向"}「${leftOption}」${currentValue}%`
                    : currentValue > 60
                      ? `上次${isDebate ? "认同" : "偏向"}「${rightOption}」${currentValue}%`
                      : `上次${isDebate ? "中立观察" : "居中权衡"} ${currentValue}%`;
                return (
                  <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-2 text-xs">
                    <span
                      title={leaningSummary}
                      className="min-w-0 truncate tabular-nums text-stone-500"
                    >
                      {leaningSummary}
                    </span>
                    <button
                      type="button"
                      aria-expanded={isCheckingIn}
                      onClick={() => {
                        setCheckInRecordId(item.id);
                        setCheckInValue(currentValue);
                      }}
                      className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                      <span>{isDebate ? "更新观点" : "回访打卡"}</span>
                    </button>
                  </div>
                );
              })()}

              {isCheckingIn && item.card.leaning && (
                <div className="stage-fade-in space-y-2 rounded-xl border border-blue-100 bg-blue-50/50 p-2.5 text-xs">
                  <div className="flex items-center justify-between text-blue-900">
                    <span className="font-semibold">
                      {isDebate ? "现在你的观点认同度是？" : "现在你的倾向是？"}
                    </span>
                    <span className="font-bold tabular-nums">{checkInValue}%</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                      <span className="truncate">{item.card.leaning.leftOption}</span>
                      <span className="truncate text-right">{item.card.leaning.rightOption}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      aria-label={`更新「${item.dilemmaTitle}」的复盘内心倾向`}
                      value={checkInValue}
                      onChange={(e) => setCheckInValue(Number(e.target.value))}
                      style={{ "--progress": `${checkInValue}%` } as CSSProperties}
                      className="leaning-slider h-2 w-full cursor-pointer"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCheckInRecordId(null)}
                      className="tactile-btn min-h-8 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-600 hover:bg-stone-50"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onCheckIn(item.id, checkInValue);
                        setCheckInRecordId(null);
                      }}
                      className="tactile-btn min-h-8 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      保存复盘
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
