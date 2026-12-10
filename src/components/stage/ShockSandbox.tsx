"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, CloudRain, Flame, Plus, TrendingDown, Zap } from "lucide-react";
import { buildCustomShockScenario } from "@/lib/roundtable/bias-mirror";

export interface ShockScenarioItem {
  id: string;
  badge: string;
  title: string;
  impactHint: string;
  prompt: string;
}

export interface ShockSandboxProps {
  shockScenarios: ShockScenarioItem[];
  activeShockTitle?: string | null;
  isDebate: boolean;
  isBusy: boolean;
  onTriggerShock: (scenario: { id: string; title: string; prompt: string }) => void;
}

export function ShockSandbox({
  shockScenarios,
  activeShockTitle = null,
  isDebate,
  isBusy,
  onTriggerShock,
}: ShockSandboxProps) {
  const trimmedShockTitle = activeShockTitle?.trim() || "";
  const [showShockSandbox, setShowShockSandbox] = useState(() => Boolean(trimmedShockTitle));
  const [showCustomShock, setShowCustomShock] = useState(false);
  const [customShockInput, setCustomShockInput] = useState("");

  const parsedCustomShock = useMemo(
    () =>
      showShockSandbox && showCustomShock && customShockInput.trim().length > 0
        ? buildCustomShockScenario(customShockInput, isDebate)
        : null,
    [showShockSandbox, showCustomShock, customShockInput, isDebate]
  );

  if (shockScenarios.length === 0) return null;

  const isCustomShockActive =
    Boolean(trimmedShockTitle) && !shockScenarios.some((s) => s.title === trimmedShockTitle);

  return (
    <div className="mt-2 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={showShockSandbox}
          onClick={() => setShowShockSandbox((prev) => !prev)}
          className="inline-flex min-h-8 flex-1 items-center justify-between gap-2 text-left text-xs font-medium text-[#373A40] transition-colors hover:text-[#0066FF]"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
            <span className="truncate font-semibold text-[#191B1F]">
              {isDebate
                ? "反事实压测 · 砸入变数测各方底线"
                : "命运快进 · 砸入现实变数测 4 席退路"}
            </span>
            {trimmedShockTitle && (
              <span className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#0066FF]">
                <Zap className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="truncate">{trimmedShockTitle}</span>
              </span>
            )}
          </span>
          {showShockSandbox ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={2} aria-hidden="true" />
          )}
        </button>
        {showShockSandbox && (
          <button
            type="button"
            disabled={isBusy}
            aria-expanded={showCustomShock}
            onClick={() => setShowCustomShock((prev) => !prev)}
            className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.08] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {!showCustomShock && (
              <Plus className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{showCustomShock ? "收起" : "自定义变数"}</span>
          </button>
        )}
      </div>
      {showShockSandbox && (
        <div className="stage-fade-in mt-2 border-t border-[#EBEBEB] pt-2 pb-1.5">
          {isCustomShockActive && (
            <p className="mb-1.5 text-[11px] text-[#8590A6]">
              当前已投入自定义变数：「{trimmedShockTitle}」
            </p>
          )}
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {shockScenarios.map((scenario, idx) => {
              const isActiveShock =
                Boolean(trimmedShockTitle) && trimmedShockTitle === scenario.title;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  title={scenario.impactHint}
                  disabled={isBusy}
                  aria-pressed={isActiveShock}
                  onClick={() =>
                    onTriggerShock({
                      id: scenario.id,
                      title: scenario.title,
                      prompt: scenario.prompt,
                    })
                  }
                  className={`tactile-btn flex min-h-10 min-w-0 flex-col gap-1 rounded-md border px-2.5 py-2 text-left disabled:cursor-not-allowed disabled:opacity-55 ${
                    isActiveShock
                      ? "border-[#0066FF] bg-[#F8FBFF] ring-1 ring-[#0066FF]/15"
                      : "border-[#EBEBEB] bg-white hover:border-[#0066FF]/40"
                  }`}
                >
                  <span className="flex w-full min-w-0 items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1">
                      {idx % 3 === 0 ? (
                        <Flame className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                      ) : idx % 3 === 1 ? (
                        <CloudRain className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                      ) : (
                        <TrendingDown className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      <span className="rounded-[3px] bg-[#0066FF]/[0.08] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#0066FF]">
                        {isDebate ? `变数 ${idx + 1}` : `快进 ${idx + 1}`}
                      </span>
                    </span>
                    {isActiveShock && (
                      <span className="text-[10px] font-medium text-[#0066FF]">推演中</span>
                    )}
                  </span>
                  <span className="line-clamp-2 text-xs font-medium leading-snug text-[#191B1F]">
                    {scenario.title}
                  </span>
                  {scenario.impactHint && (
                    <span className="line-clamp-1 text-[11px] leading-snug text-[#8590A6] sm:hidden">
                      {scenario.impactHint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {showCustomShock && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (isBusy || !parsedCustomShock) return;
                onTriggerShock({
                  id: parsedCustomShock.id,
                  title: parsedCustomShock.title,
                  prompt: parsedCustomShock.prompt,
                });
                setCustomShockInput("");
                setShowCustomShock(false);
              }}
              className="stage-fade-in mt-2 flex flex-col gap-1.5 rounded-md border border-[#EBEBEB] bg-white p-1.5 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                value={customShockInput}
                onChange={(e) => setCustomShockInput(e.target.value)}
                maxLength={28}
                disabled={isBusy}
                aria-label="自定义现实变数标题"
                placeholder={
                  isDebate
                    ? "输入你想测的反事实变数（4-28字，如：明年行业补贴突然取消）"
                    : "输入你最担心的突发变数（4-28字，如：家里突然要还一笔大额开销）"
                }
                className="min-w-0 flex-1 rounded-[4px] bg-[#F6F7F9] px-2.5 py-1.5 text-xs text-[#191B1F] placeholder:text-[#8590A6] focus:bg-white"
              />
              <button
                type="submit"
                disabled={isBusy || !parsedCustomShock}
                className="tactile-btn inline-flex min-h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md bg-[#0066FF] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#005CE6] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>砸上圆桌</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
