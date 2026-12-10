"use client";

import { useState, type ReactNode } from "react";
import { preloadPresets, type StarterDilemmaMeta } from "@/lib/roundtable/presets-meta";
import type { CategoryFilter, OpenStarterOptions } from "../LandingView";
import { FEATURED_TOPIC_ID_SET } from "./FeaturedRoundtableCard";

const CATEGORIES: Array<{ key: CategoryFilter; label: string }> = [
  { key: "ALL", label: "推荐" },
  { key: "升学深造", label: "升学深造" },
  { key: "求职职场", label: "求职职场" },
  { key: "湾区与生活", label: "湾区与生活" },
];

export interface StarterFeedListProps {
  categoryFilter: CategoryFilter;
  filteredStarters: StarterDilemmaMeta[];
  isBusy: boolean;
  onChangeCategoryFilter: (category: CategoryFilter) => void;
  onOpenStarter: (starterId: string, directConvene: boolean, opts?: OpenStarterOptions) => void;
  featuredPost?: ReactNode;
}

export function StarterFeedList({
  categoryFilter,
  filteredStarters,
  isBusy,
  onChangeCategoryFilter,
  onOpenStarter,
  featuredPost,
}: StarterFeedListProps) {
  const [showAllStarters, setShowAllStarters] = useState(false);

  const warmPresetsOnIntent = () => {
    void preloadPresets().catch(() => {});
  };

  const orderedStarters =
    categoryFilter === "ALL"
      ? [
          ...filteredStarters.filter((item) => !FEATURED_TOPIC_ID_SET.has(item.id)),
          ...filteredStarters.filter((item) => FEATURED_TOPIC_ID_SET.has(item.id)),
        ]
      : filteredStarters;

  const canCollapseStarters = categoryFilter === "ALL" && orderedStarters.length > 4;
  const visibleStarters =
    canCollapseStarters && !showAllStarters ? orderedStarters.slice(0, 4) : orderedStarters;

  return (
    <section className="overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] bg-white sm:rounded-[4px] sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
      <div
        role="tablist"
        aria-label="精选圆桌分类"
        className="no-scrollbar flex items-center gap-5 overflow-x-auto border-b border-[#F0F2F7] px-4 sm:gap-7 sm:px-5"
      >
        {CATEGORIES.map((cat) => {
          const active = categoryFilter === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeCategoryFilter(cat.key)}
              className={`relative shrink-0 whitespace-nowrap py-3.5 text-[15px] transition-colors ${
                active
                  ? "font-semibold text-[#0066FF]"
                  : "font-normal text-[#191B1F] hover:text-[#0066FF]"
              }`}
            >
              <span>{cat.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-sm bg-[#0066FF]"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="divide-y divide-[#F0F2F7]">
        {categoryFilter === "ALL" && featuredPost}

        {visibleStarters.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={isBusy}
            onMouseEnter={warmPresetsOnIntent}
            onFocus={warmPresetsOnIntent}
            onClick={() => onOpenStarter(item.id, true)}
            className="group block w-full cursor-pointer px-4 py-4 text-left transition-colors hover:bg-[#FAFBFD] disabled:cursor-not-allowed disabled:opacity-40 sm:px-5"
          >
            <h3 className="text-[17px] font-bold leading-snug text-[#191B1F] transition-colors group-hover:text-[#0066FF]">
              {item.title}
            </h3>
            <p className="mt-1.5 line-clamp-2 text-[14.5px] leading-[1.65] text-[#373A40]">
              {item.prompt}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 rounded-[3px] bg-[#0066FF]/[0.08] px-2.5 py-1 text-xs font-medium text-[#0066FF] transition-colors group-hover:bg-[#0066FF] group-hover:text-white">
                <span aria-hidden="true" className="text-[10px] leading-none">
                  ▲
                </span>
                <span>进入圆桌</span>
              </span>
              <span className="text-xs text-[#8590A6]">4 席真实亲历</span>
              <span aria-hidden="true" className="text-xs text-[#DCDFE6]">
                ·
              </span>
              <span className="text-xs text-[#8590A6]">{item.tag}</span>
            </div>
          </button>
        ))}
      </div>

      {canCollapseStarters && (
        <button
          type="button"
          aria-expanded={showAllStarters}
          onClick={() => setShowAllStarters((prev) => !prev)}
          className="block w-full border-t border-[#F0F2F7] py-3 text-center text-xs font-medium text-[#646A73] transition-colors hover:bg-[#FAFBFD] hover:text-[#0066FF]"
        >
          {showAllStarters
            ? "收起部分圆桌"
            : `展开其余 ${orderedStarters.length - 4} 场圆桌`}
        </button>
      )}
    </section>
  );
}
