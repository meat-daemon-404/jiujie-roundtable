"use client";

import { useState } from "react";
import type { StarterDilemmaMeta } from "@/lib/roundtable/presets-meta";
import type { ActiveRoundtableSession } from "@/lib/roundtable/session";
import type { DecisionCard, SavedRoundtableRecord } from "@/lib/roundtable/types";
import type { KanshanMood } from "./KanshanHost";
import { AskComposerCard } from "./landing/AskComposerCard";
import { FeaturedRoundtableCard } from "./landing/FeaturedRoundtableCard";
import { LandingRightRail } from "./landing/LandingRightRail";
import { StarterFeedList } from "./landing/StarterFeedList";

export type CategoryFilter = "ALL" | StarterDilemmaMeta["category"];

export interface HotDilemmaItem {
  title: string;
  url: string;
  summary: string;
  kind?: "choice" | "debate";
}

export interface OpenStarterOptions {
  preserveContext?: boolean;
  initialLeaningValue?: number;
  initialShock?: {
    id: string;
    title: string;
    prompt: string;
  };
}

export interface LandingViewProps {
  kanshanMood: KanshanMood;
  rawInput: string;
  detectedQuestionUrl: string | null;
  loadingText: string | null;
  isBusy: boolean;
  activeSession: ActiveRoundtableSession | null;
  savedHistory: SavedRoundtableRecord[];
  categoryFilter: CategoryFilter;
  filteredStarters: StarterDilemmaMeta[];
  hotDilemmas: HotDilemmaItem[];
  onChangeRawInput: (value: string) => void;
  onAnalyze: (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string,
    preferredTopicKind?: "personal_choice" | "public_debate"
  ) => void;
  onRandomStarter: () => void;
  onResumeActiveSession: () => void;
  onClearActiveSession: () => void;
  onOpenSavedCard: (card: DecisionCard, recordId: string) => void;
  onDeleteSavedCard: (id: string) => void;
  onCheckInSavedCard: (id: string, value: number) => void;
  onChangeCategoryFilter: (category: CategoryFilter) => void;
  onOpenStarter: (
    starterId: string,
    directConvene: boolean,
    opts?: OpenStarterOptions
  ) => void;
  userProfileSummary?: string;
  onOpenUserProfile?: () => void;
  isZhihuLoggedIn?: boolean;
  zhihuUserName?: string | null;
  zhihuHeadline?: string | null;
}

/**
 * Stage 1 homepage landing view (Authentic Native Zhihu 2-Column Layout from y=0):
 * - Left 8 cols (~660px): Compact Zhihu Ask Box + Unified Tabbed Zhihu Feed
 * - Right 4 cols (~320px, sticky): Compact Zhihu Profile Card + Numbered Zhihu Hot List + Saved Archive
 */
export function LandingView({
  rawInput,
  detectedQuestionUrl,
  loadingText,
  isBusy,
  activeSession,
  savedHistory,
  categoryFilter,
  filteredStarters,
  hotDilemmas,
  onChangeRawInput,
  onAnalyze,
  onRandomStarter,
  onResumeActiveSession,
  onClearActiveSession,
  onOpenSavedCard,
  onDeleteSavedCard,
  onCheckInSavedCard,
  onChangeCategoryFilter,
  onOpenStarter,
  userProfileSummary = "",
  onOpenUserProfile,
  isZhihuLoggedIn = false,
  zhihuUserName = null,
  zhihuHeadline = null,
}: LandingViewProps) {
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);

  return (
    <div className="stage-fade-in mx-auto grid w-full max-w-[1000px] grid-cols-1 items-start gap-2 pb-4 sm:gap-3 sm:pb-6 lg:grid-cols-12">
      <div className="min-w-0 space-y-2 sm:space-y-2.5 lg:col-span-8">
        <AskComposerCard
          rawInput={rawInput}
          detectedQuestionUrl={detectedQuestionUrl}
          loadingText={loadingText}
          isBusy={isBusy}
          activeSession={activeSession}
          onChangeRawInput={onChangeRawInput}
          onAnalyze={onAnalyze}
          onRandomStarter={onRandomStarter}
          onResumeActiveSession={onResumeActiveSession}
          onClearActiveSession={onClearActiveSession}
          onUserInteraction={() => setIsAutoPlaying(false)}
        />

        <StarterFeedList
          categoryFilter={categoryFilter}
          filteredStarters={filteredStarters}
          isBusy={isBusy}
          onChangeCategoryFilter={onChangeCategoryFilter}
          onOpenStarter={onOpenStarter}
          featuredPost={
            <FeaturedRoundtableCard
              isBusy={isBusy}
              isAutoPlaying={isAutoPlaying}
              hasUserInput={rawInput.length > 0}
              onStopAutoPlay={() => setIsAutoPlaying(false)}
              onOpenStarter={onOpenStarter}
            />
          }
        />
      </div>

      <LandingRightRail
        isBusy={isBusy}
        hotDilemmas={hotDilemmas}
        savedHistory={savedHistory}
        userProfileSummary={userProfileSummary}
        onOpenUserProfile={onOpenUserProfile}
        isZhihuLoggedIn={isZhihuLoggedIn}
        zhihuUserName={zhihuUserName}
        zhihuHeadline={zhihuHeadline}
        onAnalyze={onAnalyze}
        onOpenStarter={onOpenStarter}
        onOpenSavedCard={onOpenSavedCard}
        onDeleteSavedCard={onDeleteSavedCard}
        onCheckInSavedCard={onCheckInSavedCard}
      />
    </div>
  );
}
