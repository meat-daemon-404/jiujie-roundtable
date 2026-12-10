"use client";

import { useState, type CSSProperties } from "react";
import { Compass, Lightbulb, Scale, Sparkles } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { DilemmaBreakdown, UserLeaningSnapshot } from "@/lib/roundtable/types";

export interface LeaningCommitBarProps {
  leaning: UserLeaningSnapshot;
  breakdown?: DilemmaBreakdown | null;
  isBusy: boolean;
  showLeaningNudge: boolean;
  onChangeLeaning: (val: number) => void;
  onSimulateCommit?: (chosenOption: string, otherOption: string) => void;
}

export function LeaningCommitBar({
  leaning,
  breakdown = null,
  isBusy,
  showLeaningNudge,
  onChangeLeaning,
  onSimulateCommit,
}: LeaningCommitBarProps) {
  const t = MESSAGES;
  const isDebate = breakdown?.topicKind === "public_debate";
  const [simulatedChoice, setSimulatedChoice] = useState<{
    side: "left" | "right";
    label: string;
    otherLabel: string;
  } | null>(null);
  const [gutVerdict, setGutVerdict] = useState<"relief" | "panic" | null>(null);

  return (
    <div className="mt-2 rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] px-3.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <label htmlFor="leaning-meter" className="inline-flex items-center gap-1.5 font-medium text-[#191B1F]">
          {isDebate ? (
            <Scale className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
          ) : (
            <Compass className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
          )}
          <span>{isDebate ? "此刻更认同哪一派" : t.leaningLabel}</span>
        </label>
        <span className="font-semibold tabular-nums text-[#0066FF]">
          {leaning.currentValue < 40
            ? t.leaningToward(leaning.leftOption)
            : leaning.currentValue > 60
              ? t.leaningToward(leaning.rightOption)
              : breakdown?.options[2]
                ? `居中折中 · ${breakdown.options[2]}`
                : t.leaningNeutral}
          {" · "}
          {leaning.currentValue}%
        </span>
      </div>
      {breakdown?.options[2] && (
        <div className="mt-1 flex justify-center">
          <button
            type="button"
            onClick={() => onChangeLeaning(50)}
            className={`tactile-btn min-h-8 rounded-[4px] border px-2.5 py-0.5 text-[11px] ${
              leaning.currentValue >= 40 && leaning.currentValue <= 60
                ? "border-[#EBEBEB] bg-white font-medium text-[#191B1F]"
                : "border-transparent bg-transparent text-[#646A73] hover:bg-white hover:text-[#0066FF]"
            }`}
          >
            折中/第三路：{breakdown.options[2]}
          </button>
        </div>
      )}
      <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#646A73] sm:contents">
          <span className="max-w-[46%] truncate sm:max-w-[112px]">{leaning.leftOption}</span>
          <span className="max-w-[46%] truncate text-right sm:order-3 sm:max-w-[112px]">
            {leaning.rightOption}
          </span>
        </div>
        <div className="flex w-full flex-col gap-1 sm:order-2 sm:flex-1">
          <input
            id="leaning-meter"
            type="range"
            min={0}
            max={100}
            value={leaning.currentValue}
            onChange={(e) => onChangeLeaning(Number(e.target.value))}
            style={{ "--progress": `${leaning.currentValue}%` } as CSSProperties}
            className="leaning-slider h-2 w-full cursor-pointer"
          />
          <div aria-hidden="true" className="flex items-center justify-between px-1.5">
            {[0, 25, 50, 75, 100].map((tick) => (
              <span
                key={tick}
                className={`w-[1.5px] rounded-full transition-colors duration-150 ${
                  tick === 50 ? "h-2" : "h-1.5"
                } ${leaning.currentValue >= tick ? "bg-[#0066FF]/75" : "bg-[#DCDFE6]"}`}
              />
            ))}
          </div>
        </div>
      </div>
      {onSimulateCommit ? (
        <div className="mt-2 border-t border-[#EBEBEB] pt-2">
          {!simulatedChoice ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#646A73]">
                <Sparkles className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
                <span>{isDebate ? "试站队：" : "30秒直觉测试："}</span>
              </span>
              <div className="grid grid-cols-2 gap-2 sm:contents">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setSimulatedChoice({
                      side: "left",
                      label: leaning.leftOption,
                      otherLabel: leaning.rightOption,
                    });
                    setGutVerdict(null);
                    onChangeLeaning(20);
                    onSimulateCommit(leaning.leftOption, leaning.rightOption);
                  }}
                  className="tactile-btn min-h-9 max-w-full truncate rounded-[4px] border border-[#DCE8FF] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-45 sm:min-h-7 sm:px-2 sm:py-0.5 sm:text-[11px]"
                >
                  {isDebate ? `假装站「${leaning.leftOption}」` : `假装拍板「${leaning.leftOption}」`}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setSimulatedChoice({
                      side: "right",
                      label: leaning.rightOption,
                      otherLabel: leaning.leftOption,
                    });
                    setGutVerdict(null);
                    onChangeLeaning(80);
                    onSimulateCommit(leaning.rightOption, leaning.leftOption);
                  }}
                  className="tactile-btn min-h-9 max-w-full truncate rounded-[4px] border border-[#DCE8FF] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-45 sm:min-h-7 sm:px-2 sm:py-0.5 sm:text-[11px]"
                >
                  {isDebate ? `假装站「${leaning.rightOption}」` : `假装拍板「${leaning.rightOption}」`}
                </button>
              </div>
            </div>
          ) : isBusy ? (
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#0066FF]">
              <Sparkles className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>
                正在模拟{isDebate ? "站队" : "拍板"}「{simulatedChoice.label}」，听听双方过来人的忠告与冷水…
              </span>
            </p>
          ) : gutVerdict === "relief" ? (
            <div className="stage-fade-in flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#00875A]">
                直觉已校准：拍板「{simulatedChoice.label}」让你松了口气，可直接点右下角生成决策卡
              </span>
              <button
                type="button"
                onClick={() => {
                  setSimulatedChoice(null);
                  setGutVerdict(null);
                }}
                className="text-[#8590A6] hover:text-[#0066FF]"
              >
                重测
              </button>
            </div>
          ) : (
            <div className="stage-fade-in flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#191B1F]">
                刚假装{isDebate ? "站队" : "拍板"}「{simulatedChoice.label}」，此刻心里是——
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setGutVerdict("relief");
                    onChangeLeaning(simulatedChoice.side === "left" ? 15 : 85);
                  }}
                  className="tactile-btn min-h-7 rounded-[4px] bg-[#E6F7F0] px-2.5 py-0.5 font-semibold text-[#00875A] hover:bg-[#00875A] hover:text-white"
                >
                  松了口气，踏实了
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    const nextSide = simulatedChoice.side === "left" ? "right" : "left";
                    const nextLabel = simulatedChoice.otherLabel;
                    const nextOther = simulatedChoice.label;
                    setSimulatedChoice({ side: nextSide, label: nextLabel, otherLabel: nextOther });
                    setGutVerdict("panic");
                    onChangeLeaning(nextSide === "left" ? 20 : 80);
                    onSimulateCommit(nextLabel, nextOther);
                  }}
                  className="tactile-btn min-h-7 rounded-[4px] border border-[#EBEBEB] bg-white px-2.5 py-0.5 font-medium text-[#373A40] hover:border-[#0066FF] hover:text-[#0066FF]"
                >
                  有点发慌，改试另一边
                </button>
              </div>
            </div>
          )}
        </div>
      ) : showLeaningNudge ? (
        <p className="mt-1.5 flex items-start gap-1.5 border-t border-[#EBEBEB] pt-1.5 text-[11px] leading-snug text-[#646A73]">
          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
          <span>
            {isDebate
              ? "听完前两位交锋，拨动滑块记录你的观点认同轨迹"
              : "听完前两位交锋，拨动滑块记录你的心路轨迹"}
          </span>
        </p>
      ) : null}
    </div>
  );
}
