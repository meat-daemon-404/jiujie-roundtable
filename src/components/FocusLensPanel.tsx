"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { SEAT_PALETTE } from "@/lib/roundtable/constants";
import { auditSourceCredibility } from "@/lib/roundtable/credibility";
import { evaluateFocusLens, type FactorWeight } from "@/lib/roundtable/focus-lens";
import type {
  DilemmaBreakdown,
  RoundtableSeat,
  SourceReference,
} from "@/lib/roundtable/types";
import { SeatAvatar } from "./SeatAvatar";

const WEIGHT_LABELS: Record<number, string> = {
  1: "不太在意",
  2: "略微关注",
  3: "中等考量",
  4: "非常看重",
  5: "核心底线",
};

interface FocusLensPanelProps {
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
  targetSeatId: string;
  isBusy: boolean;
  onSelectSeat?: (seatId: string) => void;
  onOpenSources?: (sources: SourceReference[], seatLabel?: string) => void;
  onAskWithWeights: (prompt: string, topSeatId?: string) => void;
}

export function FocusLensPanel({
  breakdown,
  seats,
  targetSeatId,
  isBusy,
  onSelectSeat,
  onOpenSources,
  onAskWithWeights,
}: FocusLensPanelProps) {
  const uid = useId();
  const [showSliders, setShowSliders] = useState(false);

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
    () => evaluateFocusLens({ breakdown, seats, weights }),
    [breakdown, seats, weights]
  );

  const seatById = useMemo(
    () => new Map(seats.map((s, idx) => [s.seatId, { seat: s, idx }])),
    [seats]
  );

  const isDebate = breakdown.topicKind === "public_debate";
  const hasCustomWeights = factors.some((f) => (weightMap[f] ?? 3) !== 3);

  return (
    <div className="stage-fade-in space-y-3.5">
      {/* Honest Focus Lens: Factor Coverage + Blind-Spot Detector (ZERO pseudo-percentage gauges) */}
      <div className="salon-card-subtle rounded-2xl border border-[#dfd2be] bg-[#fffdf9] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1c1917]">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#1763e8]" strokeWidth={1.9} aria-hidden="true" />
              <span>维度覆盖与盲区透视（不替你打分，只帮你看清谁聊过、谁没提）</span>
            </h3>
            {evaluation.blindSpotFactors.length === 0 ? (
              <p className="mt-0.5 text-xs leading-relaxed text-[#6c655d]">
                {evaluation.summaryText}
              </p>
            ) : (
              <p className="mt-0.5 text-xs leading-relaxed text-[#6c655d]">
                已按你最看重的维度实时重排下方 {seats.length} 位{isDebate ? "知乎答主" : "知乎过来人"}，并标出样本覆盖盲区。
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-expanded={showSliders}
              onClick={() => setShowSliders((prev) => !prev)}
              className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                showSliders || hasCustomWeights
                  ? "border-[#1763e8]/35 bg-[#eaf2ff] text-[#1354c7]"
                  : "border-[#dfd2be] bg-[#faf7f2] text-[#3d3833] hover:border-[#c89d66] hover:bg-white"
              }`}
            >
              {showSliders ? (
                <>
                  <span>收起维度权重</span>
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                </>
              ) : (
                <>
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>调我的维度权重</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                </>
              )}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                const targetId =
                  evaluation.blindSpotFactors.length === 0 && evaluation.topSeatIds.length === 1
                    ? evaluation.topSeatIds[0]
                    : "";
                onAskWithWeights(evaluation.suggestedPrompt, targetId);
              }}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#1763e8] px-3 py-1 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_16px_-8px_rgba(23,99,232,0.55)] hover:bg-[#1354c7] disabled:opacity-50"
            >
              <Target className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>针对重点发问</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Factor Coverage Pills (exact honest count X/N seats) */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {evaluation.factorCoverages.map((fc) => (
            <span
              key={fc.factor}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${
                fc.isBlindSpot
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : fc.coveredSeatIds.length >= 2
                    ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                    : "border-[#dfd2be] bg-[#faf7f2] text-[#6c655d]"
              }`}
            >
              <span>{fc.factor}</span>
              <span className="opacity-75">
                {fc.coveredSeatIds.length}/{seats.length}席提及
              </span>
              {fc.isBlindSpot && <span className="font-bold text-amber-800">· 盲区</span>}
            </span>
          ))}
        </div>

        {/* High-Priority Blind-Spot Alert */}
        {evaluation.blindSpotFactors.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300/90 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={2} aria-hidden="true" />
            <span>
              <strong>维度盲区提醒：</strong>
              你非常看重「{evaluation.blindSpotFactors.join("、")}」，但本场 {seats.length} 位
              {isDebate ? "知乎答主" : "知乎过来人"}中最多只有 1 位真正提及过该维度。建议点击上方「针对重点发问」追问，或结合一手渠道补充核实。
            </span>
          </div>
        )}

        {/* Collapsible 1–5 Weight Sliders */}
        {showSliders && (
          <div className="stage-fade-in mt-3 space-y-2 border-t border-[#ebe1d0] pt-3">
            <div className="flex items-center justify-between text-[11px] text-[#6c655d]">
              <span>调高你最在乎的维度（4–5 档），下方 {seats.length} 张对照卡将实时重排并检测盲区</span>
              {hasCustomWeights && (
                <button
                  type="button"
                  onClick={() => setWeightMap(Object.fromEntries(factors.map((f) => [f, 3])))}
                  className="tactile-btn min-h-8 rounded-lg px-2 font-medium text-[#1763e8] hover:bg-[#eaf2ff] hover:underline"
                >
                  重置默认
                </button>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {factors.map((factor, idx) => {
                const val = weightMap[factor] ?? 3;
                const pct = ((val - 1) / 4) * 100;
                const weightInputId = `${uid}-weight-${idx}`;
                return (
                  <div
                    key={factor}
                    className="rounded-xl border border-[#dfd2be] bg-[#faf7f2] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label htmlFor={weightInputId} className="font-semibold text-[#1c1917]">
                        {factor}
                      </label>
                      <span className="shrink-0 rounded-full border border-[#ebe1d0] bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#1763e8] shadow-2xs">
                        {val}/5 · {WEIGHT_LABELS[val]}
                      </span>
                    </div>
                    <input
                      id={weightInputId}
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
        )}
      </div>

      {/* Live-Ranked 4-Seat Rational Comparison Matrix */}
      <div className="grid gap-3 sm:grid-cols-2">
        {evaluation.seatScores.map((score) => {
          const entry = seatById.get(score.seatId);
          if (!entry) return null;
          const { seat, idx } = entry;
          const p = SEAT_PALETTE[idx % SEAT_PALETTE.length];
          const firstExp = seat.experiences[0];
          const allSources = seat.experiences.map((e) => e.source);
          const audit = firstExp
            ? auditSourceCredibility(`${firstExp.source.title} ${firstExp.quote}`)
            : null;
          const isTargeted = targetSeatId === seat.seatId;
          const isTopPriority =
            hasCustomWeights &&
            (score.isPriority || evaluation.topSeatIds.includes(seat.seatId)) &&
            score.relevanceScore > 0;

          return (
            <div
              key={seat.seatId}
              className={`salon-card-subtle flex flex-col justify-between rounded-2xl border bg-[#fffdf9] p-3.5 transition-[border-color,box-shadow] ${p.border} ${
                isTargeted ? p.ring : "salon-hover-lift"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SeatAvatar index={idx} size={30} />
                    <div className="min-w-0">
                      <p title={seat.label} className="line-clamp-2 text-xs font-bold leading-snug text-[#1c1917]">
                        {seat.label}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${p.pill}`}>
                          {seat.stanceTag}
                        </span>
                        <span className="rounded bg-[#f4ece0]/85 px-1.5 py-0.5 text-[11px] text-[#3d3833]">
                          {seat.outcomeTag}
                        </span>
                      </div>
                    </div>
                  </div>
                  {isTopPriority ? (
                    <span className="shrink-0 rounded-full bg-[#1763e8] px-2 py-0.5 text-[11px] font-semibold text-white">
                      优先细听
                    </span>
                  ) : seat.matchTier ? (
                    <span
                      title={seat.matchReason}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        seat.matchTier === "high"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-[#f4ece0] text-[#3d3833]"
                      }`}
                    >
                      {seat.matchTier === "high" ? (
                        <>
                          <Target className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                          <span>{isDebate ? "视角高度契合" : "处境高度相似"}</span>
                        </>
                      ) : (
                        <span>{isDebate ? "视角部分契合" : "处境部分相近"}</span>
                      )}
                    </span>
                  ) : null}
                </div>

                {score.matchedFactors.length > 0 && (
                  <p className="mt-2 text-[11px] font-medium text-[#1354c7]">
                    本席聊过：{score.matchedFactors.join(" · ")}
                  </p>
                )}

                {audit && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        audit.verdict === "亲历扎实"
                          ? "bg-emerald-50 text-emerald-800"
                          : audit.verdict === "亲历参考 · 留意前提"
                            ? "bg-[#eaf2ff] text-[#1354c7]"
                            : "bg-amber-50 text-amber-900"
                      }`}
                    >
                      {audit.verdict}
                    </span>
                    <span className="rounded-full bg-[#faf7f2] px-2 py-0.5 text-[#6c655d]">
                      {audit.toneLabel}
                    </span>
                    {audit.hasConcreteData && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#faf7f2] px-2 py-0.5 text-[#6c655d]">
                        <span>含数据/时间线</span>
                        <Check className="h-3 w-3 shrink-0 text-emerald-700" strokeWidth={2.2} aria-hidden="true" />
                      </span>
                    )}
                    {firstExp?.source.mentionedYear && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#faf7f2] px-2 py-0.5 tabular-nums text-[#6c655d]">
                        <Calendar className="h-3 w-3 shrink-0 text-[#8c847a]" strokeWidth={1.9} aria-hidden="true" />
                        <span>{firstExp.source.mentionedYear}</span>
                      </span>
                    )}
                  </div>
                )}

                <p className="mt-2 text-xs leading-relaxed text-[#3d3833]">
                  {seat.personaSummary}
                </p>
                {firstExp && (
                  <blockquote className="mt-2 rounded-xl border border-[#ebe1d0] bg-[#faf7f2] px-2.5 py-2 text-xs leading-relaxed text-[#3d3833]">
                    <p className="line-clamp-3">“{firstExp.quote}”</p>
                  </blockquote>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#ebe1d0] pt-2">
                <button
                  type="button"
                  onClick={() => onOpenSources?.(allSources, seat.label)}
                  className="tactile-btn inline-flex min-h-8 items-center gap-0.5 truncate rounded-lg px-1.5 text-xs font-medium tabular-nums text-[#1763e8] hover:bg-[#eaf2ff]/70 hover:underline"
                >
                  <span>{allSources.length} 篇原帖核对</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onSelectSeat?.(seat.seatId)}
                  className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    isTargeted
                      ? "bg-[#1c1917] text-[#fbf7ef]"
                      : "border border-[#dfd2be] bg-[#faf7f2] text-[#292524] hover:border-[#1c1917] hover:bg-[#1c1917] hover:text-[#fbf7ef]"
                  }`}
                >
                  {isTargeted && (
                    <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                  )}
                  <span>{isTargeted ? "已点名" : "点名追问"}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
