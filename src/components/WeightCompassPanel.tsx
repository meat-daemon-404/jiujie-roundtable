"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { evaluateDecisionCompass, type FactorWeight } from "@/lib/roundtable/compass";
import type { DilemmaBreakdown, RoundtableSeat } from "@/lib/roundtable/types";
import { SeatAvatar } from "./SeatAvatar";

const WEIGHT_LABELS: Record<number, string> = {
  1: "不太在意",
  2: "略微关注",
  3: "中等考量",
  4: "非常看重",
  5: "核心底线",
};

interface WeightCompassPanelProps {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  isBusy: boolean;
  onAskWithWeights: (prompt: string, topSeatId?: string) => void;
}

export function WeightCompassPanel({
  breakdown,
  seats,
  isBusy,
  onAskWithWeights,
}: WeightCompassPanelProps) {
  const factors = useMemo(
    () =>
      breakdown.keyFactors.length > 0
        ? breakdown.keyFactors.slice(0, 4)
        : ["长期发展空间", "经济与时间成本", "试错止损余地", "生活与心态感受"],
    [breakdown.keyFactors]
  );

  const [weightMap, setWeightMap] = useState<Record<string, number>>(() =>
    Object.fromEntries(factors.map((f) => [f, 3]))
  );

  const weights: FactorWeight[] = useMemo(
    () => factors.map((factor) => ({ factor, weight: weightMap[factor] ?? 3 })),
    [factors, weightMap]
  );

  const evaluation = useMemo(
    () => evaluateDecisionCompass({ breakdown, seats, weights }),
    [breakdown, seats, weights]
  );

  const seatIndexById = useMemo(
    () => new Map(seats.map((s, idx) => [s.seatId, idx])),
    [seats]
  );

  // Convert 0..100 balancePercent into a needle angle (-75deg left .. +75deg right)
  const needleAngle = -75 + (evaluation.balancePercent / 100) * 150;

  return (
    <div className="stage-fade-in space-y-3.5">
      <div className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-stone-900">
              ⚖️ 实时决策权衡罗盘（零延迟本地演算）
            </h3>
            <p className="mt-0.5 text-xs text-stone-500">
              拖动你对各维度的重视程度，实时测算本场 4 位知乎过来人与你当前诉求的契合度
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWeightMap(Object.fromEntries(factors.map((f) => [f, 3])))}
            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
          >
            重置权重
          </button>
        </div>

        {/* Interactive SVG Balance Arc Gauge */}
        <div className="mt-3.5 rounded-2xl border border-blue-100/80 bg-gradient-to-b from-blue-50/50 to-white px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="max-w-[42%] truncate text-blue-800">{evaluation.optionA}</span>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-stone-700 shadow-2xs">
              罗盘倾向 {evaluation.balancePercent}%
            </span>
            <span className="max-w-[42%] truncate text-right text-amber-800">
              {evaluation.optionB}
            </span>
          </div>

          <div className="mt-1 flex justify-center">
            <svg
              viewBox="0 0 240 104"
              className="h-24 w-60 overflow-visible"
              role="img"
              aria-label={`权衡罗盘指向 ${evaluation.balancePercent}%`}
            >
              <defs>
                <linearGradient id="compassArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#1763e8" />
                  <stop offset="50%" stopColor="#c89d66" />
                  <stop offset="100%" stopColor="#d97706" />
                </linearGradient>
              </defs>
              {/* Background arc */}
              <path
                d="M 28 92 A 92 92 0 0 1 212 92"
                fill="none"
                stroke="#e7e5e4"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {/* Colored gradient arc */}
              <path
                d="M 28 92 A 92 92 0 0 1 212 92"
                fill="none"
                stroke="url(#compassArcGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                opacity="0.88"
              />
              {/* Center tick */}
              <line x1="120" y1="6" x2="120" y2="18" stroke="#a8a29e" strokeWidth="1.5" />
              {/* Rotating needle */}
              <g
                style={{
                  transformOrigin: "120px 92px",
                  transform: `rotate(${needleAngle}deg)`,
                  transition: "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <line
                  x1="120"
                  y1="92"
                  x2="120"
                  y2="24"
                  stroke="#1c1917"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="120" cy="24" r="4" fill="#1763e8" />
              </g>
              <circle cx="120" cy="92" r="7" fill="#1c1917" />
              <circle cx="120" cy="92" r="3" fill="#fbbf24" />
            </svg>
          </div>
          <p className="mt-1 text-center text-xs leading-relaxed text-stone-600">
            {evaluation.summaryText}
          </p>
        </div>

        {/* Multi-Factor Sliders */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {factors.map((factor) => {
            const val = weightMap[factor] ?? 3;
            const pct = ((val - 1) / 4) * 100;
            return (
              <div
                key={factor}
                className="rounded-xl border border-stone-200/80 bg-[#faf7f2] px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor={`weight-${factor}`} className="font-semibold text-stone-800">
                    {factor}
                  </label>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-blue-700 shadow-2xs">
                    {val}/5 · {WEIGHT_LABELS[val]}
                  </span>
                </div>
                <input
                  id={`weight-${factor}`}
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={val}
                  onChange={(e) =>
                    setWeightMap((prev) => ({ ...prev, [factor]: Number(e.target.value) }))
                  }
                  style={{ "--progress": `${pct}%` } as CSSProperties}
                  className="leaning-slider mt-2 h-2 w-full cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Ranked Seat Relevance based on current user weights */}
      <div className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-stone-800">
            🎯 按你此刻权重，最值得优先听的知乎过来人
          </h4>
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              onAskWithWeights(evaluation.suggestedPrompt, evaluation.topSeatIds[0])
            }
            className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
          >
            🎯 带着我的权重追问 →
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {evaluation.seatScores.map((score, rank) => {
            const seatIdx = seatIndexById.get(score.seatId) ?? rank;
            const isTop = evaluation.topSeatIds.includes(score.seatId);
            return (
              <div
                key={score.seatId}
                className={`rounded-xl border px-3 py-2.5 transition ${
                  isTop
                    ? "border-blue-200 bg-blue-50/45"
                    : "border-stone-200/70 bg-[#faf7f2]/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <SeatAvatar index={seatIdx} size={26} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-stone-900">
                          {score.label}
                        </span>
                        {isTop && (
                          <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                            优先听
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-500">
                        {score.stanceTag} · {score.outcomeTag}
                        {score.matchedFactors.length > 0
                          ? ` · 重点提及：${score.matchedFactors.join(" / ")}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-bold tabular-nums text-stone-700">
                    {score.relevanceScore}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isTop ? "bg-blue-600" : "bg-stone-400"
                    }`}
                    style={{ width: `${Math.max(8, score.relevanceScore)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
