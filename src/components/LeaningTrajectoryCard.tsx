"use client";

import { type CSSProperties, useState } from "react";
import { BookmarkPlus, Compass, Scale } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import { sampleLeaningMilestones } from "@/lib/roundtable/leaning";
import type { UserLeaningSnapshot } from "@/lib/roundtable/types";

interface LeaningTrajectoryCardProps {
  leaning: UserLeaningSnapshot;
  isDebate: boolean;
  onRecordReturnCheckIn?: (newLeaningValue: number) => void;
}

export function LeaningTrajectoryCard({
  leaning,
  isDebate,
  onRecordReturnCheckIn,
}: LeaningTrajectoryCardProps) {
  const [showInlineCheckIn, setShowInlineCheckIn] = useState(false);
  const [checkInVal, setCheckInVal] = useState(leaning.currentValue);
  const t = MESSAGES;

  const hasCurve = Boolean(
    leaning.history &&
      leaning.history.length >= 2 &&
      (leaning.history.length >= 3 || leaning.initialValue !== leaning.currentValue)
  );
  const milestones = hasCurve && leaning.history ? sampleLeaningMilestones(leaning.history) : null;

  return (
    <div className="print-avoid-break mt-3 rounded-xl border border-[#ebe1d0] bg-[#fffdf9] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1c1917]">
          {isDebate ? (
            <>
              <Scale className="h-3.5 w-3.5 shrink-0 text-[#1763e8]" strokeWidth={1.85} aria-hidden="true" />
              <span>观点认同度演化轨迹</span>
            </>
          ) : (
            <>
              <Compass className="h-3.5 w-3.5 shrink-0 text-[#1763e8]" strokeWidth={1.85} aria-hidden="true" />
              <span>{t.leaningTrajectory}</span>
            </>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-[11px] font-medium tabular-nums text-[#1763e8]">
            {`开桌 ${leaning.initialValue}% → 当前 ${leaning.currentValue}%`}
          </span>
          {onRecordReturnCheckIn && !showInlineCheckIn && (
            <button
              type="button"
              onClick={() => {
                setCheckInVal(leaning.currentValue);
                setShowInlineCheckIn(true);
              }}
              className="tactile-btn print-hide inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-[#8b5e2b] hover:bg-[#f4ece0] hover:text-[#1c1917]"
            >
              <BookmarkPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>{isDebate ? "更新观点倾向" : "记录复盘倾向"}</span>
            </button>
          )}
        </div>
      </div>

      {showInlineCheckIn && onRecordReturnCheckIn && (
        <div className="print-hide mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-3 py-2 text-xs">
          <span className="font-semibold tabular-nums text-[#1354c7]">新倾向 {checkInVal}%：</span>
          <div className="flex w-full min-w-0 flex-col gap-1.5 sm:min-w-[180px] sm:flex-1 sm:flex-row sm:items-center sm:gap-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#6c655d] sm:contents">
              <span className="max-w-[46%] truncate sm:max-w-[30%]">
                {leaning.leftOption}
              </span>
              <span className="max-w-[46%] truncate text-right sm:order-3 sm:max-w-[30%]">
                {leaning.rightOption}
              </span>
            </div>
            <div className="flex w-full flex-col gap-1 sm:order-2 sm:min-w-[100px] sm:flex-1">
              <input
                type="range"
                min={0}
                max={100}
                value={checkInVal}
                aria-label="记录当前复盘倾向"
                onChange={(e) => setCheckInVal(Number(e.target.value))}
                style={{ "--progress": `${checkInVal}%` } as CSSProperties}
                className="leaning-slider h-2 w-full cursor-pointer"
              />
              <div aria-hidden="true" className="flex items-center justify-between px-1.5">
                {[0, 25, 50, 75, 100].map((tick) => (
                  <span
                    key={tick}
                    className={`w-[1.5px] rounded-full transition-colors duration-150 ${
                      tick === 50 ? "h-2" : "h-1.5"
                    } ${checkInVal >= tick ? "bg-[#1763e8]/75" : "bg-[#d6c7b0]"}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowInlineCheckIn(false)}
            className="tactile-btn min-h-8 rounded-lg border border-[#dfd2be] bg-[#fffdf9] px-2.5 py-1 text-xs text-[#6c655d] hover:border-[#c89d66] hover:text-[#1c1917]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              onRecordReturnCheckIn(checkInVal);
              setShowInlineCheckIn(false);
            }}
            className="tactile-btn min-h-8 rounded-lg bg-[#1763e8] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1354c7]"
          >
            {isDebate ? "更新观点曲线" : "更新心路曲线"}
          </button>
        </div>
      )}

      <div className="mt-2.5 flex items-center gap-3 text-[11px] font-medium text-[#6c655d]">
        <span className="max-w-[36%] truncate">{leaning.leftOption}</span>
        <div className="relative h-2 min-w-[60px] flex-1 rounded-full bg-[#e5d8c3]">
          <div
            title={`开桌 ${leaning.initialValue}%`}
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#c89d66] bg-[#fffdf9]"
            style={{ left: `${leaning.initialValue}%` }}
          />
          <div
            title={`当前 ${leaning.currentValue}%`}
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#1763e8] shadow-xs"
            style={{ left: `${leaning.currentValue}%` }}
          />
        </div>
        <span className="max-w-[36%] truncate text-right">{leaning.rightOption}</span>
      </div>

      {milestones && (
        <div className="mt-2 rounded-xl border border-[#ebe1d0] bg-[#fffdf9] px-3 py-1.5">
          <svg
            viewBox="0 0 360 80"
            className="h-[64px] w-full overflow-visible"
            role="img"
            aria-label={isDebate ? "观点认同度变化折线图" : "内心倾向变化折线图"}
          >
            <line
              x1="28"
              y1="30"
              x2="332"
              y2="30"
              stroke="#d6c7b0"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            {(() => {
              const coords = milestones.map((pt, i) => {
                const x =
                  milestones.length === 1
                    ? 180
                    : 28 + (i / (milestones.length - 1)) * 304;
                const y = 46 - (Math.max(0, Math.min(100, pt.value)) / 100) * 34;
                return { x, y, ...pt };
              });
              const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
              const staggerLabels = coords.length >= 4;
              return (
                <>
                  <polyline
                    fill="none"
                    stroke="#1763e8"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={poly}
                  />
                  {coords.map((c, idx) => (
                    <g key={`${c.label}_${idx}`}>
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r="3.8"
                        fill="#fffdf9"
                        stroke="#1763e8"
                        strokeWidth="2"
                      />
                      <text
                        x={c.x}
                        y={staggerLabels && idx % 2 === 1 ? "76" : "63"}
                        textAnchor={
                          idx === 0
                            ? "start"
                            : idx === coords.length - 1
                              ? "end"
                              : "middle"
                        }
                        fontSize="11.5"
                        fill="#575049"
                      >
                        {c.label} {c.value}%
                      </text>
                    </g>
                  ))}
                </>
              );
            })()}
          </svg>
        </div>
      )}
    </div>
  );
}
