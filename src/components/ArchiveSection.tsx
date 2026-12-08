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
    <section className="rounded-none border-x-0 border-y border-[#EBEBEB] bg-white p-4 sm:rounded-lg sm:border sm:p-5 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#191B1F]">
          <Archive className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
          <span className="tabular-nums">
            {title}（{items.length}）
          </span>
        </h3>
        <span className="inline-flex items-center gap-1.5 text-xs text-[#8590A6]">
          <History className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
          <span>过几天回来记录一次新倾向，演化曲线会自动追加复盘节点</span>
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
        {items.map((item) => {
          const isDebate = item.card.topicKind === "public_debate";
          const isCheckingIn = checkInRecordId === item.id && Boolean(item.card.leaning);
          const isConfirmingDelete = confirmDeleteId === item.id;
          return (
            <div
              key={item.id}
              className="flex flex-col gap-2 rounded-lg border border-[#EBEBEB] bg-[#FAFBFD] p-3.5 transition-colors hover:border-[#0066FF]/35 hover:bg-white"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenCard(item.card, item.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="line-clamp-1 text-[13.5px] font-bold text-[#191B1F] transition-colors hover:text-[#0066FF]">
                    {item.dilemmaTitle}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-[#8590A6]">
                    <span>
                      {item.seatCount} 席 · {item.sourceCount} 篇知乎原帖
                    </span>
                    {item.card.nextStepActions?.length ? (
                      <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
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
                      className="tactile-btn min-h-8 rounded-md border border-[#EBEBEB] bg-white px-2 py-1 text-[11px] text-[#646A73] hover:bg-[#F6F7F9]"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`删除档案：${item.dilemmaTitle}`}
                    onClick={() => setConfirmDeleteId(item.id)}
                    className="tactile-btn inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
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
                  <div className="flex items-center justify-between gap-2 border-t border-[#F0F2F7] pt-2 text-xs">
                    <span
                      title={leaningSummary}
                      className="min-w-0 truncate tabular-nums text-[#646A73]"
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
                      className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-1 font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                      <span>{isDebate ? "更新观点" : "回访打卡"}</span>
                    </button>
                  </div>
                );
              })()}

              {isCheckingIn && item.card.leaning && (
                <div className="stage-fade-in space-y-2 rounded-md border border-[#EBEBEB] bg-white p-2.5 text-xs">
                  <div className="flex items-center justify-between text-[#0066FF]">
                    <span className="font-semibold">
                      {isDebate ? "现在你的观点认同度是？" : "现在你的倾向是？"}
                    </span>
                    <span className="font-bold tabular-nums">{checkInValue}%</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#646A73]">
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
                      className="tactile-btn min-h-8 rounded-md border border-[#EBEBEB] bg-white px-2.5 py-1 text-xs text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onCheckIn(item.id, checkInValue);
                        setCheckInRecordId(null);
                      }}
                      className="tactile-btn min-h-8 rounded-md bg-[#0066FF] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#005CE6]"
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
