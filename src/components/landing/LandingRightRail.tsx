"use client";

import { LogIn, UserCheck, UserRound } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";
import type { DecisionCard, SavedRoundtableRecord } from "@/lib/roundtable/types";
import { ArchiveSection } from "../ArchiveSection";
import type { HotDilemmaItem, OpenStarterOptions } from "../LandingView";

const HOT_RANK_COLOR = ["text-[#F1403C]", "text-[#FF6A00]", "text-[#FAAD14]"] as const;

const FALLBACK_HOT_ENTRIES: ReadonlyArray<{
  title: string;
  starterId?: string;
  kind: "choice" | "debate";
  prompt?: string;
}> = [
  {
    title: "现在买房还是继续租房更划算？听听过来人的真实账",
    kind: "choice",
    prompt:
      "现在买房还是继续租房划算？手里攒了一笔首付，纠结现在买房上车还是继续租房留现金流，想听听过来人的真实账。",
  },
  {
    title: "35 岁程序员分水岭：转管理、深耕技术还是早做副业退路？",
    kind: "choice",
    prompt:
      "35 岁程序员面临职业分水岭，纠结努力转管理、继续深耕技术壁垒，还是提前铺垫副业出路。",
  },
  {
    title: "工作太累想裸辞休息半年，过来人真实经历是真香还是后悔？",
    kind: "choice",
    prompt:
      "工作长期内耗太累想裸辞休息半年，纠结会不会影响后续社招，听听裸辞过来人的真实经历是真香还是后悔。",
  },
  {
    title: "从体制内辞职出来重新闯荡，几年后回头看后悔还是值得？",
    kind: "choice",
    prompt:
      "在体制内工作几年感觉一眼望到头，纠结要不要从体制内辞职出来闯荡，听听体制内辞职过来人几年后是后悔还是值得。",
  },
];

export interface LandingRightRailProps {
  isBusy: boolean;
  hotDilemmas: HotDilemmaItem[];
  savedHistory: SavedRoundtableRecord[];
  userProfileSummary?: string;
  onOpenUserProfile?: () => void;
  isZhihuLoggedIn?: boolean;
  zhihuUserName?: string | null;
  zhihuHeadline?: string | null;
  onAnalyze: (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string,
    preferredTopicKind?: "personal_choice" | "public_debate"
  ) => void;
  onOpenStarter: (starterId: string, directConvene: boolean, opts?: OpenStarterOptions) => void;
  onOpenSavedCard: (card: DecisionCard, recordId: string) => void;
  onDeleteSavedCard: (id: string) => void;
  onCheckInSavedCard: (id: string, value: number) => void;
}

export function LandingRightRail({
  isBusy,
  hotDilemmas,
  savedHistory,
  userProfileSummary = "",
  onOpenUserProfile,
  isZhihuLoggedIn = false,
  zhihuUserName = null,
  zhihuHeadline = null,
  onAnalyze,
  onOpenStarter,
  onOpenSavedCard,
  onDeleteSavedCard,
  onCheckInSavedCard,
}: LandingRightRailProps) {
  const t = MESSAGES;

  return (
    <aside className="grid min-w-0 grid-cols-1 items-start gap-2 sm:gap-2.5 md:grid-cols-2 lg:sticky lg:top-[64px] lg:col-span-4 lg:grid-cols-1">
      {onOpenUserProfile && (
        <section className="rounded-none border-x-0 border-y border-[#EBEBEB] bg-white p-4 sm:rounded-[4px] sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {userProfileSummary ? (
                <UserCheck className="h-4 w-4 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
              ) : (
                <UserRound className="h-4 w-4 shrink-0 text-[#646A73]" strokeWidth={1.9} aria-hidden="true" />
              )}
              <h3 className="truncate text-sm font-bold text-[#191B1F]">
                {zhihuUserName ? `${zhihuUserName} 的底牌` : "我的基本情况"}
              </h3>
            </div>
            <span className="shrink-0 text-[11px] text-[#8590A6]">
              {zhihuHeadline && userProfileSummary ? "已同步知乎" : "仅存本地"}
            </span>
          </div>

          {userProfileSummary ? (
            <>
              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#373A40]">
                {userProfileSummary}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] text-[#00875A]">开桌自动带入 · 无需重复介绍</span>
                <button
                  key="profile-trigger"
                  type="button"
                  onClick={onOpenUserProfile}
                  className="font-medium text-[#0066FF] hover:underline"
                >
                  修改档案
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-xs leading-relaxed text-[#646A73]">
                {isZhihuLoggedIn
                  ? "填一次个人底牌，每桌不用重复自我介绍（若知乎资料有简介也会自动带入）。"
                  : "填一次个人底牌，或登录知乎自动带入简介，每桌不用重复自我介绍。"}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  key="profile-trigger"
                  type="button"
                  onClick={onOpenUserProfile}
                  className="tactile-btn inline-flex min-h-8 flex-1 items-center justify-center rounded-[3px] border border-[#0066FF] bg-white px-2.5 py-1 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.06]"
                >
                  设置基本情况
                </button>
                {!isZhihuLoggedIn && (
                  <a
                    href="/api/auth/zhihu/login"
                    className="tactile-btn inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-[3px] bg-[#0066FF]/[0.08] px-2.5 py-1 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                  >
                    <LogIn className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>知乎登录带入</span>
                  </a>
                )}
              </div>
            </>
          )}
        </section>
      )}

      <section className="rounded-none border-x-0 border-y border-[#EBEBEB] bg-white p-4 sm:rounded-[4px] sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#191B1F]">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#FF6A00]" />
            <span>{hotDilemmas.length > 0 ? "知乎热榜 · 值得上桌聊" : "知乎热议 · 值得上桌聊"}</span>
          </h3>
          <span className="text-[11px] text-[#8590A6]">
            {hotDilemmas.length > 0 ? "直连答主" : "高赞精选"}
          </span>
        </div>

        <div className="divide-y divide-[#F0F2F7]">
          {hotDilemmas.length > 0
            ? hotDilemmas.map((h, idx) => {
                const isDebateHot = h.kind === "debate";
                const rankClass = HOT_RANK_COLOR[idx] ?? "text-[#8590A6]";
                return (
                  <button
                    key={`${h.url}_${idx}`}
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      onAnalyze(
                        isDebateHot
                          ? `如何看待知乎热议话题「${h.title}」？想听听不同立场亲历者的真实观点。`
                          : `知乎热榜热议「${h.title}」，想听听真正亲历过不同路径的知乎过来人怎么看、怎么权衡。`,
                        undefined,
                        h.url,
                        isDebateHot ? "public_debate" : "personal_choice"
                      )
                    }
                    className="group flex w-full items-start gap-2.5 py-2.5 text-left transition-colors hover:bg-[#FAFBFD] disabled:opacity-40"
                  >
                    <span
                      className={`mt-0.5 w-4 shrink-0 text-center font-mono text-sm font-bold tabular-nums leading-tight ${rankClass}`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[#191B1F] transition-colors group-hover:text-[#0066FF]">
                        {h.title}
                      </p>
                      <span className="mt-1 inline-block text-[11px] text-[#8590A6]">
                        {isDebateHot ? "观点圆桌 · 原题答主入座" : "热门抉择 · 过来人权衡"}
                      </span>
                    </div>
                  </button>
                );
              })
            : FALLBACK_HOT_ENTRIES.map((entry, idx) => {
                const rankClass = HOT_RANK_COLOR[idx] ?? "text-[#8590A6]";
                const isDebateHot = entry.kind === "debate";
                return (
                  <button
                    key={entry.title}
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      if (entry.starterId) {
                        onOpenStarter(entry.starterId, true);
                      } else {
                        onAnalyze(
                          entry.prompt || entry.title,
                          undefined,
                          undefined,
                          isDebateHot ? "public_debate" : "personal_choice"
                        );
                      }
                    }}
                    className="group flex w-full items-start gap-2.5 py-2.5 text-left transition-colors hover:bg-[#FAFBFD] disabled:opacity-40"
                  >
                    <span
                      className={`mt-0.5 w-4 shrink-0 text-center font-mono text-sm font-bold tabular-nums leading-tight ${rankClass}`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[#191B1F] transition-colors group-hover:text-[#0066FF]">
                        {entry.title}
                      </p>
                      <span className="mt-1 inline-block text-[11px] text-[#8590A6]">
                        {isDebateHot ? "热议观点 · 多方交锋" : "高频抉择 · 过来人亲历"}
                      </span>
                    </div>
                  </button>
                );
              })}
        </div>
      </section>

      <div className="md:col-span-2 lg:col-span-1">
        <ArchiveSection
          items={savedHistory}
          title={t.archiveTitle}
          onOpenCard={onOpenSavedCard}
          onDelete={onDeleteSavedCard}
          onCheckIn={onCheckInSavedCard}
        />
      </div>
    </aside>
  );
}
