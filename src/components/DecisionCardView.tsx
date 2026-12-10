"use client";

import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clock,
  Compass,
  Eye,
  Flame,
  FolderOpen,
  Handshake,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  Paperclip,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { toast } from "@/components/ToastHost";
import { MESSAGES } from "@/lib/i18n/messages";
import { encodeSharedCardUrl } from "@/lib/roundtable/card-share";
import { copyTextToClipboard } from "@/lib/roundtable/clipboard";
import type { DecisionCard, RoundtableTurn } from "@/lib/roundtable/types";
import { DecisionExportBar } from "./DecisionExportBar";
import { LeaningTrajectoryCard } from "./LeaningTrajectoryCard";
import { TimeCapsuleSection } from "./TimeCapsuleSection";

function formatCardDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}.${m}.${d}`;
}

function deriveDecisionArchetype(card: DecisionCard): {
  tag: string;
  title: string;
  insight: string;
} {
  const isDebate = card.topicKind === "public_debate";
  const leaning = card.leaning;
  const mirror = card.listeningMirror;
  const shocks = card.testedShocks ?? [];
  const resonated = card.resonatedPoints ?? [];

  if (isDebate) {
    if (mirror?.balanced) {
      return {
        tag: "本场思辨底色 · 基于你的互动轨迹生成",
        title: "多维拆解派",
        insight:
          "你没有停在情绪站队上，而是把正反两方的现实论据都听了一遍，这份复盘适合带着分歧本质继续观察。",
      };
    }
    if (leaning && (leaning.currentValue <= 35 || leaning.currentValue >= 65)) {
      const favored =
        leaning.currentValue <= 35 ? leaning.leftOption : leaning.rightOption;
      return {
        tag: "本场思辨底色 · 基于你的互动轨迹生成",
        title: "立场鲜明派",
        insight: `听完各方交锋后，你对「${favored}」这一派论据更有共鸣；不妨结合下方误区提醒，给判断留一道反向检验。`,
      };
    }
    return {
      tag: "本场思辨底色 · 基于你的互动轨迹生成",
      title: "审慎观望派",
      insight:
        "各方都有现实支撑也各有前提边界，先锚定下方的一手信源核查项，再决定站在哪一边更稳妥。",
    };
  }

  if (shocks.length > 0) {
    return {
      tag: "本场决策底色 · 基于你的互动轨迹生成",
      title: "底线先行的清醒现实派",
      insight: `你在做决定前主动砸入了「${shocks[0].title}」来压测最坏情况——先把兜底退路摸清楚，比盲目乐观更能扛住现实波动。`,
    };
  }

  if (leaning && Math.abs(leaning.currentValue - leaning.initialValue) >= 15) {
    const delta = Math.abs(leaning.currentValue - leaning.initialValue);
    const targetOption =
      leaning.currentValue > leaning.initialValue
        ? leaning.rightOption
        : leaning.leftOption;
    return {
      tag: "本场决策底色 · 基于你的互动轨迹生成",
      title: "听进真话后的破局校准者",
      insight: `听完过来人亲历后，你的内心倾向移动了 ${delta}%，更靠近「${targetOption}」——这不是动摇，而是把原本模糊的担忧换成了具体依据。`,
    };
  }

  if (mirror && !mirror.balanced && resonated.length >= 2) {
    return {
      tag: "本场决策底色 · 基于你的互动轨迹生成",
      title: "心里已有倾向，只差一次反向体检",
      insight:
        "本场戳中你的原话高度集中在同一侧，说明你内心其实早有答案；带着下方的避坑提醒往前走，会比继续内耗踏实得多。",
    };
  }

  return {
    tag: "本场决策底色 · 基于你的互动轨迹生成",
    title: "在安全垫与不甘心之间找最优解",
    insight:
      "你诚实地权衡了收益与隐性代价，没有偏向任何极端——此刻你缺的不是再刷 200 条回答，而是今晚 15 分钟的一次真实小步验证。",
  };
}

export function DecisionCardView({
  card,
  turns = [],
  isDrafting = false,
  initialCompletedActions = [],
  shareDeepLink,
  zhihuUserName = null,
  onToggleAction,
  onRecordReturnCheckIn,
  onRestart,
  onBackToRoundtable,
  onReopenTopic,
}: {
  card: DecisionCard;
  turns?: RoundtableTurn[];
  isDrafting?: boolean;
  initialCompletedActions?: number[];
  shareDeepLink?: string;
  zhihuUserName?: string | null;
  onToggleAction?: (completedIndices: number[]) => void;
  onRecordReturnCheckIn?: (newLeaningValue: number) => void;
  onRestart: () => void;
  onBackToRoundtable?: () => void;
  onReopenTopic?: (title: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"insights" | "sources">("insights");
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(initialCompletedActions.map((i) => [i, true]))
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insightsTabRef = useRef<HTMLButtonElement | null>(null);
  const sourcesTabRef = useRef<HTMLButtonElement | null>(null);
  const posterCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const posterTriggerFocusRef = useRef<HTMLElement | null>(null);
  const t = MESSAGES;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Accessible poster preview modal: Escape key handler, focus management & body scroll-lock
  useEffect(() => {
    if (!posterPreviewUrl) return;
    posterTriggerFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    posterCloseBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setPosterPreviewUrl(null);
      } else if (event.key === "Tab") {
        // Only the close button is focusable inside the modal; keep focus trapped cleanly
        event.preventDefault();
        posterCloseBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      posterTriggerFocusRef.current?.focus();
      posterTriggerFocusRef.current = null;
    };
  }, [posterPreviewUrl]);

  const handleSavePng = async () => {
    try {
      const { exportDecisionCardPoster } = await import("@/lib/roundtable/card-poster");
      const res = await exportDecisionCardPoster(card, completedIndices, zhihuUserName);
      if (res.ok && res.mode === "preview" && res.dataUrl) {
        setPosterPreviewUrl(res.dataUrl);
        toast.success("海报已生成，请长按图片保存到相册");
      } else if (res.ok) {
        toast.success("高清海报已保存到本地");
      } else {
        toast.error("海报导出失败，请稍后重试");
      }
    } catch {
      toast.error("海报模块加载失败，请刷新页面后重试");
    }
  };

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const tabs: Array<"insights" | "sources"> = ["insights", "sources"];
    const currentIdx = tabs.indexOf(detailTab);
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (currentIdx + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = tabs.length - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    const nextTab = tabs[nextIdx];
    setDetailTab(nextTab);
    (nextTab === "insights" ? insightsTabRef : sourcesTabRef).current?.focus();
  };

  const completedIndices = Object.entries(checkedActions)
    .filter(([, v]) => Boolean(v))
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);

  const formattedDate = formatCardDate(card.generatedAt);
  const trimmedUserName = zhihuUserName?.trim() || "";
  const isDebate = card.topicKind === "public_debate";
  const archetype = deriveDecisionArchetype(card);
  const insightsCount =
    (card.futureLetters?.length ?? 0) +
    card.optionFits.length +
    (card.resonatedPoints?.length ?? 0) +
    card.commonPitfalls.length +
    (card.unverifiedGaps?.length ?? 0) +
    (card.zhidaPerspective ? 1 : 0);
  const relatedCount = card.relatedQuestions?.length ?? 0;
  const listeningMirror = card.listeningMirror;
  const mirrorSentimentParts = listeningMirror
    ? [
        listeningMirror.sentimentBreakdown.positive > 0
          ? `正向 ${listeningMirror.sentimentBreakdown.positive}`
          : "",
        listeningMirror.sentimentBreakdown.mixed > 0
          ? `中性 ${listeningMirror.sentimentBreakdown.mixed}`
          : "",
        listeningMirror.sentimentBreakdown.regret > 0
          ? `踩坑 ${listeningMirror.sentimentBreakdown.regret}`
          : "",
      ].filter(Boolean)
    : [];

  const handleCopyShare = async () => {
    const trimmedDeepLink = shareDeepLink?.trim() ?? "";
    const text = [
      isDebate
        ? `我在「纠结圆桌」围绕热议话题【${card.dilemmaTitle}】听了几位知乎一线亲历者围坐交锋，整理出多方观点复盘卡：`
        : `我在「纠结圆桌」围绕【${card.dilemmaTitle}】听了几位知乎过来人围坐聊完，整理出自己的决策卡：`,
      `${isDebate ? "本场思辨底色" : "我的决策底色"}：${archetype.title}`,
      card.leaningShiftSummary
        ? `${isDebate ? "观点倾向" : "内心倾向"}：${card.leaningShiftSummary}`
        : "",
      card.testedShocks?.length
        ? `现实变数压测：「${card.testedShocks[0].title}」`
        : "",
      `${isDebate ? "核心焦点" : "核心考量"}：${card.topFactors.join(" / ")}`,
      ...card.optionFits.map((o) => `- ${o.option}：${o.bestFor}`),
      `${isDebate ? "常见误区" : "避坑提醒"}：${card.commonPitfalls[0] ?? ""}`,
      `刘看山说：“${card.hostNote}”`,
      trimmedDeepLink
        ? `${isDebate ? "👇 围观/复现同款知乎一线观点圆桌：" : "👇 围观/复现同款知乎过来人圆桌："}${trimmedDeepLink}`
        : "",
      `#知乎黑客松 2026 #纠结圆桌`,
    ]
      .filter(Boolean)
      .join("\n");
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      toast.error("复制失败，请手动复制文案");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 3000);
    toast.success("知乎想法文案已复制到剪贴板", {
      description: isDebate
        ? "可直接粘贴发布给同样关注这个话题的朋友"
        : "可直接粘贴发布给同样纠结的朋友",
      duration: 5000,
      action: {
        label: "去知乎发想法 ↗",
        onClick: () => {
          window.open("https://www.zhihu.com/pin", "_blank", "noopener,noreferrer");
        },
      },
    });
  };

  const handleCopyCardLink = async () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = encodeSharedCardUrl(origin, card);
    if (!url) {
      toast.error("生成直达链接失败，请尝试导出海报或复制想法");
      return;
    }
    const ok = await copyTextToClipboard(url);
    if (!ok) {
      toast.error("复制失败，请稍后重试");
      return;
    }
    toast.success("决策卡直达链接已复制", {
      description: "好友点开即可直接查看完整卡片（纯前端 Hash 编码，不落服务器日志）",
      duration: 4500,
    });
  };

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* Lifted single-row utility bar outside the collectible magazine artifact */}
      <div className="px-3 sm:px-0">
      {isDrafting ? (
        <div
          role="status"
          aria-live="polite"
          className="print-hide flex min-h-9 flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2 rounded-md bg-white px-3 py-1.5 text-xs font-medium text-[#646A73] shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            <span
              aria-hidden="true"
              className="h-2 w-2 animate-pulse rounded-full bg-[#0066FF] motion-reduce:animate-none"
            />
            <span>正在为你整合成稿，导出与打印按钮将在完成后自动亮起…</span>
          </span>
          {onBackToRoundtable && (
            <button
              type="button"
              onClick={onBackToRoundtable}
              className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-[#646A73] hover:bg-white hover:text-[#0066FF]"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{t.backToTable}</span>
            </button>
          )}
        </div>
      ) : (
        <DecisionExportBar
          dilemmaTitle={card.dilemmaTitle}
          isDebate={isDebate}
          copied={copied}
          onSavePng={() => void handleSavePng()}
          onCopyShare={handleCopyShare}
          onCopyCardLink={() => void handleCopyCardLink()}
          onExportMarkdown={() => {
            void import("@/lib/roundtable/card-markdown")
              .then(({ downloadMinutesMarkdown }) => {
                downloadMinutesMarkdown(card, turns, completedIndices);
                toast.success("Markdown 纪要已导出");
              })
              .catch(() => {
                toast.error("导出模块加载失败，请刷新后重试");
              });
          }}
          onExportIcs={() => {
            void import("@/lib/roundtable/card-markdown")
              .then(({ downloadReviewIcs }) => {
                downloadReviewIcs(card);
                toast.success("7 日复盘日历已导出");
              })
              .catch(() => {
                toast.error("日历导出模块加载失败，请刷新后重试");
              });
          }}
          onPrint={() => window.print()}
          onBackToRoundtable={onBackToRoundtable}
          onReopenTopic={onReopenTopic}
          onRestart={onRestart}
        />
      )}
      </div>

      <section className="decision-card-printable salon-desk-card relative overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] border-t-[3px] border-t-[#0066FF] bg-white px-4 py-5 sm:rounded-lg sm:border sm:border-t-[3px] sm:border-t-[#0066FF] sm:p-8 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
      {/* Authentic Zhihu Editorial Dossier Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F2F7] pb-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-[#0066FF] uppercase">
          <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>ZHIHU ROUNDTABLE · {isDebate ? "多方观点复盘卡" : t.cardBadge}</span>
        </span>
        <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium tabular-nums text-[#8590A6]">
          {trimmedUserName && (
            <>
              <span className="font-sans font-medium text-[#373A40]">为 {trimmedUserName} 整理</span>
              <span aria-hidden="true" className="text-[#DCDFE6]">
                ·
              </span>
            </>
          )}
          <span>{formattedDate}</span>
          <span aria-hidden="true" className="text-[#DCDFE6]">
            ·
          </span>
          <span>溯源 {card.sources.length} 篇知乎原帖</span>
        </span>
      </div>

      <div className="pt-3.5 pb-0.5">
        <h2 className="font-editorial break-words text-[24px] font-bold leading-[1.24] tracking-[-0.02em] text-[#191B1F] sm:text-[30px]">
          {card.dilemmaTitle}
        </h2>
      </div>

      {/* Deterministic Decision Archetype Slice (zero API / zero schema change) */}
      <div className="print-avoid-break mt-3.5 rounded-lg border border-[#DCE8FF] bg-[#F5F9FF] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tracking-[0.02em] text-[#0066FF]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>{archetype.tag}</span>
        </div>
        <p className="mt-1 text-sm font-bold text-[#191B1F]">{archetype.title}</p>
        <p className="mt-1 text-xs leading-relaxed text-[#373A40]">{archetype.insight}</p>
      </div>

      {card.leaning && (
        <LeaningTrajectoryCard
          leaning={card.leaning}
          isDebate={isDebate}
          onRecordReturnCheckIn={isDrafting ? undefined : onRecordReturnCheckIn}
        />
      )}

      {listeningMirror && (
        <div className="mt-4 border-t border-[#F0F2F7] pt-3 text-[#373A40]">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="inline-flex min-w-0 items-center gap-1.5 break-words text-xs font-semibold leading-snug text-[#191B1F]">
              <Eye
                className={`h-3.5 w-3.5 shrink-0 ${listeningMirror.balanced ? "text-[#00875A]" : "text-[#0066FF]"}`}
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>{listeningMirror.headline}</span>
            </span>
            {mirrorSentimentParts.length > 0 && (
              <span className="font-mono text-[11px] font-medium tabular-nums text-[#8590A6]">
                {mirrorSentimentParts.join(" · ")}
              </span>
            )}
          </div>
          <p className="mt-1 break-words text-xs leading-relaxed text-[#646A73]">
            {listeningMirror.note}
          </p>
        </div>
      )}

      {card.testedShocks && card.testedShocks.length > 0 && (
        <div className="mt-4 border-t border-[#F0F2F7] pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#191B1F]">
              <Flame className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
              <span>本场现实变数压测实录</span>
            </span>
            <span className="text-[11px] tabular-nums text-[#8590A6]">
              已推演 {card.testedShocks.length} 项极端变数
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {card.testedShocks.map((shock, sIdx) => (
              <div
                key={`${shock.title}_${sIdx}`}
                className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3 py-2 text-xs"
              >
                <span className="font-semibold text-[#191B1F]">「{shock.title}」</span>
                {shock.reactions.map((r, rIdx) => {
                  const cleanBadge = r.badge.replace(/^(?:🛡️|⚠️|🧭|💬)\s*/u, "");
                  return (
                    <span
                      key={`${shock.title}_${r.seatLabel}_${rIdx}`}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-[#EBEBEB] bg-white px-2 py-0.5 text-[11px] font-medium text-[#373A40]"
                    >
                      {r.tone === "shield" ? (
                        <ShieldCheck className="h-3 w-3 shrink-0 text-[#00875A]" strokeWidth={1.9} aria-hidden="true" />
                      ) : r.tone === "warn" ? (
                        <AlertTriangle className="h-3 w-3 shrink-0 text-[#D46B08]" strokeWidth={1.9} aria-hidden="true" />
                      ) : r.tone === "honest" ? (
                        <Compass className="h-3 w-3 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                      ) : (
                        <MessageSquare className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={1.9} aria-hidden="true" />
                      )}
                      <span>
                        {r.seatLabel}：{cleanBadge}
                      </span>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3.5 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {card.topFactors.map((factor, i) => (
          <div
            key={`${factor}_${i}`}
            className="flex items-baseline gap-2.5 border-b border-[#F0F2F7] pb-2 text-xs"
          >
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#0066FF]">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="font-semibold text-[#191B1F]">{factor}</span>
          </div>
        ))}
      </div>

      {isDrafting ? (
        <div className="mt-5 space-y-4">
          {card.resonatedPoints && card.resonatedPoints.length > 0 && (
            <div className="border-t border-[#F0F2F7] pt-4">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#191B1F]">
                <Lightbulb className="h-4 w-4 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                <span>{isDebate ? "本场最具启发的一线亲历者原话" : t.resonatedSectionTitle}</span>
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-[#373A40]">
                {card.resonatedPoints.map((pt) => (
                  <li
                    key={pt.turnId}
                    className="rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3.5 py-2.5 text-xs leading-relaxed text-[#373A40]"
                  >
                    <span className="font-semibold text-[#191B1F]">{pt.speakerName}：</span>
                    {pt.excerpt}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div
            role="status"
            aria-live="polite"
            className="stage-fade-in rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] p-5"
          >
            <div className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/kanshan/dribble.webp"
                alt="刘看山正在整理决策卡"
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 rounded-lg border border-[#EBEBEB] bg-white object-contain p-1"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#191B1F]">
                  刘看山正在结合本场原话与压力推演提炼共识、避坑与时间胶囊…
                </p>
                <p className="mt-0.5 text-xs text-[#646A73]">
                  已先为你锁定本场倾听镜像、心路轨迹与压力压测实录，成稿将在几秒内平滑落位
                </p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2" aria-hidden="true">
              <div className="space-y-2 rounded-md border border-[#EBEBEB] bg-white p-4">
                <div className="skeleton-shimmer h-3.5 w-28 rounded-md" />
                <div className="skeleton-shimmer h-3 w-full rounded-md" />
                <div className="skeleton-shimmer h-3 w-4/5 rounded-md" />
              </div>
              <div className="space-y-2 rounded-md border border-[#EBEBEB] bg-white p-4">
                <div className="skeleton-shimmer h-3.5 w-32 rounded-md" />
                <div className="skeleton-shimmer h-3 w-11/12 rounded-md" />
                <div className="skeleton-shimmer h-3 w-3/4 rounded-md" />
              </div>
            </div>
            <div className="mt-3 rounded-lg bg-[#191B1F] px-5 py-4" aria-hidden="true">
              <div className="h-3 w-24 rounded-md bg-white/20" />
              <div className="mt-2.5 h-3.5 w-5/6 rounded-md bg-white/15" />
            </div>
          </div>
        </div>
      ) : (
        <>
          {(card.consensusPoints?.length || card.coreDivergence) && (
            <div className="mt-4 grid gap-4 border-t border-[#F0F2F7] pt-4 sm:grid-cols-2 sm:gap-6">
              {card.consensusPoints && card.consensusPoints.length > 0 && (
                <div>
                  <h3 className="flex items-start gap-1.5 text-xs font-semibold text-[#191B1F]">
                    <Handshake className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
                    <span>
                      {card.participatingSeatCount &&
                      card.totalSeatCount &&
                      card.participatingSeatCount < card.totalSeatCount
                        ? `已发言 ${card.participatingSeatCount}/${card.totalSeatCount} 席共识`
                        : `${card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席"}共识底线`}
                    </span>
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#373A40]">
                    {card.consensusPoints.map((pt, idx) => (
                      <li key={`${pt}_${idx}`}>• {pt}</li>
                    ))}
                  </ul>
                </div>
              )}
              {card.coreDivergence && (
                <div className="border-t border-[#F0F2F7] pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
                  <h3 className="flex items-start gap-1.5 text-xs font-semibold text-[#191B1F]">
                    <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                    <span>核心分歧所在</span>
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#373A40]">
                    {card.coreDivergence}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Stage 3 Climax: Crisp #191B1F Liu Kanshan Verdict Anchor with #0066FF dot */}
          <div className="print-avoid-break relative mt-5 rounded-lg border border-[#191B1F] bg-[#191B1F] px-5 py-4 text-white print:border print:border-[#EBEBEB] print:bg-[#F6F7F9] print:text-[#191B1F]">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.04em] text-[#8590A6] print:text-[#646A73]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#0066FF]" />
              <span>{t.hostNoteTitle}</span>
            </p>
            <p className="font-editorial mt-1.5 text-[16px] font-medium leading-[1.68] text-white print:text-[#191B1F]">
              {card.hostNote}
            </p>
          </div>

          {card.nextStepActions && card.nextStepActions.length > 0 && (
            <div className="print-avoid-break mt-5 rounded-lg border border-[#EBEBEB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-[#191B1F]">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#0066FF]" />
                  <span className="truncate">{isDebate ? "一手信源核查与延伸观察" : t.nextStepTitle}</span>
                </h3>
                <span className="shrink-0 whitespace-nowrap rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
                  {completedIndices.length}/{card.nextStepActions.length} 已完成
                </span>
              </div>
              <ul className="mt-2.5 space-y-2">
                {card.nextStepActions.map((act, idx) => {
                  const done = Boolean(checkedActions[idx]);
                  return (
                    <li key={`${act}_${idx}`}>
                      <label className="flex min-h-9 cursor-pointer items-start gap-2.5 rounded-md border border-[#F0F2F7] bg-[#F6F7F9] px-3 py-2 text-xs leading-relaxed text-[#373A40] transition-colors hover:border-[#0066FF]/35 hover:bg-white">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => {
                            const next = { ...checkedActions, [idx]: !checkedActions[idx] };
                            setCheckedActions(next);
                            const completed = Object.entries(next)
                              .filter(([, v]) => Boolean(v))
                              .map(([k]) => Number(k));
                            onToggleAction?.(completed);
                          }}
                          className="mt-0.5 rounded border-[#DCDFE6] text-[#0066FF]"
                        />
                        <span className={done ? "text-[#8590A6] line-through" : ""}>{act}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Deep Review Archive Zone — Signature Zhihu 3px Bottom-Underline Tabs */}
          <div className="mt-7 border-t border-[#F0F2F7] pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.04em] text-[#646A73]">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={1.85} aria-hidden="true" />
            <span>深度复盘档案</span>
          </h3>
          <span className="print-hide text-[11px] text-[#8590A6]">
            按需切换深读 · 打印或存 PDF 时两栏将自动完整输出
          </span>
        </div>

        <div
          role="tablist"
          aria-label="深度复盘档案标签页"
          onKeyDown={handleTabKeyDown}
          className="print-hide no-scrollbar mt-3 flex flex-nowrap items-center gap-4 overflow-x-auto border-b border-[#F0F2F7] sm:gap-6"
        >
          <button
            ref={insightsTabRef}
            id="decision-tab-insights"
            type="button"
            role="tab"
            tabIndex={detailTab === "insights" ? 0 : -1}
            aria-selected={detailTab === "insights"}
            aria-controls="decision-tab-panel-insights"
            onClick={() => setDetailTab("insights")}
            className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[3px] pb-2.5 text-xs transition-colors ${
              detailTab === "insights"
                ? "border-[#0066FF] font-semibold text-[#0066FF]"
                : "border-transparent font-medium text-[#646A73] hover:text-[#191B1F]"
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="sm:hidden">观点深读</span>
            <span className="hidden sm:inline">观点与避坑深读</span>
            <span
              className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                detailTab === "insights"
                  ? "bg-[#0066FF]/[0.08] text-[#0066FF]"
                  : "bg-[#F6F7F9] text-[#8590A6]"
              }`}
            >
              {insightsCount}
            </span>
          </button>

          <button
            ref={sourcesTabRef}
            id="decision-tab-sources"
            type="button"
            role="tab"
            tabIndex={detailTab === "sources" ? 0 : -1}
            aria-selected={detailTab === "sources"}
            aria-controls="decision-tab-panel-sources"
            onClick={() => setDetailTab("sources")}
            className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[3px] pb-2.5 text-xs transition-colors ${
              detailTab === "sources"
                ? "border-[#0066FF] font-semibold text-[#0066FF]"
                : "border-transparent font-medium text-[#646A73] hover:text-[#191B1F]"
            }`}
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="tabular-nums sm:hidden">原帖溯源 ({card.sources.length})</span>
            <span className="hidden tabular-nums sm:inline">
              原帖溯源 ({card.sources.length}) 与延伸讨论
            </span>
            {relatedCount > 0 && (
              <span
                className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                  detailTab === "sources"
                    ? "bg-[#0066FF]/[0.08] text-[#0066FF]"
                    : "bg-[#F6F7F9] text-[#8590A6]"
                }`}
              >
                +{relatedCount}
              </span>
            )}
          </button>
        </div>

        <div
          id="decision-tab-panel-insights"
          role="tabpanel"
          aria-labelledby="decision-tab-insights"
          className={
            detailTab === "insights"
              ? "mt-4 space-y-4"
              : "hidden print:mt-4 print:block print:space-y-4"
          }
        >
          {card.futureLetters && card.futureLetters.length > 0 && (
            <div className="[&>div]:mt-0">
              <TimeCapsuleSection
                letters={card.futureLetters}
                sources={card.sources}
                topicKind={card.topicKind}
              />
            </div>
          )}

          {card.optionFits.length > 0 && (
            <div
              className={`grid gap-3 ${
                card.optionFits.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"
              }`}
            >
              {card.optionFits.map((item, idx) => (
                <div
                  key={`${item.option}_${idx}`}
                  className="rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] p-4"
                >
                  <h3 className="text-sm font-semibold text-[#191B1F]">{item.option}</h3>
                  <p className="mt-1.5 text-[14px] leading-[1.65] text-[#373A40]">{item.bestFor}</p>
                </div>
              ))}
            </div>
          )}

          {card.resonatedPoints && card.resonatedPoints.length > 0 && (
            <div className="border-t border-[#F0F2F7] pt-4">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#191B1F]">
                <Lightbulb className="h-4 w-4 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
                <span>{isDebate ? "本场最具启发的一线亲历者原话" : t.resonatedSectionTitle}</span>
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-[#373A40]">
                {card.resonatedPoints.map((pt) => (
                  <li
                    key={pt.turnId}
                    className="rounded-md border border-[#EBEBEB] bg-[#F6F7F9] px-3.5 py-2.5 text-xs leading-relaxed text-[#373A40]"
                  >
                    <span className="font-semibold text-[#191B1F]">{pt.speakerName}：</span>
                    {pt.excerpt}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="print-avoid-break border-t border-[#F0F2F7] pt-4">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#191B1F]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D46B08]" strokeWidth={1.9} aria-hidden="true" />
              <span>{isDebate ? "讨论中最容易踩的认知误区" : t.pitfallsTitle}</span>
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[14px] leading-[1.65] text-[#373A40]">
              {card.commonPitfalls.map((pit, idx) => (
                <li key={`${pit}_${idx}`}>{pit}</li>
              ))}
            </ol>
          </div>

          {card.unverifiedGaps && card.unverifiedGaps.length > 0 && (
            <div className="border-t border-[#F0F2F7] pt-4">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#191B1F]">
                {isDebate ? (
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
                ) : (
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
                )}
                <span>
                  {isDebate
                    ? "公开讨论尚待验证的盲区"
                    : "仍需亲自核实的盲区"}
                </span>
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#646A73]">
                {card.unverifiedGaps.map((gap, idx) => (
                  <li key={`${gap}_${idx}`}>• {gap}</li>
                ))}
              </ul>
            </div>
          )}

          {card.zhidaPerspective && (
            <div className="border-t border-[#F0F2F7] pt-4">
              <h3 className="text-xs font-semibold tracking-[0.04em] text-[#0066FF]">
                {t.zhidaTitle}
              </h3>
              <p className="mt-1.5 text-[14px] leading-[1.68] text-[#373A40]">
                {card.zhidaPerspective}
              </p>
            </div>
          )}
        </div>

        <div
          id="decision-tab-panel-sources"
          role="tabpanel"
          aria-labelledby="decision-tab-sources"
          className={
            detailTab === "sources"
              ? "mt-4 print:mt-6 print:border-t print:border-[#EBEBEB] print:pt-4"
              : "hidden print:mt-6 print:block print:border-t print:border-[#EBEBEB] print:pt-4"
          }
        >
          <div className="rounded-lg border border-[#EBEBEB] bg-[#F6F7F9] p-4">
            <p className="text-xs font-semibold text-[#191B1F]">
              {t.sourcesTitle(card.sources.length)}
            </p>
            <ul className="mt-2.5 space-y-2.5">
              {card.sources.map((src) => (
                <li
                  key={src.sourceId}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-xs leading-relaxed text-[#373A40]"
                >
                  {src.voteUpCount > 0 && (
                    <span className="shrink-0 rounded-[4px] bg-[#0066FF]/[0.08] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#0066FF]">
                      ▲ {src.voteUpCount} 赞
                    </span>
                  )}
                  {src.origin === "direct_question" && (
                    <span className="shrink-0 rounded-[4px] bg-[#0066FF]/[0.08] px-1.5 py-0.5 text-[11px] font-medium text-[#0066FF]">
                      原问题直连
                    </span>
                  )}
                  {src.mentionedYear && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-white px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#646A73]">
                      <Calendar className="h-3 w-3 shrink-0 text-[#8590A6]" strokeWidth={1.85} aria-hidden="true" />
                      <span>{src.mentionedYear}</span>
                    </span>
                  )}
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-baseline gap-0.5 text-[#191B1F] underline decoration-[#DCDFE6] hover:text-[#0066FF] hover:decoration-[#0066FF]/50"
                  >
                    <span>
                      《{src.title}》 — {src.authorName}
                      {src.voteUpCount <= 0
                        ? src.origin === "direct_question"
                          ? "（原问题直连回答）"
                          : "（知乎站内回答）"
                        : ""}
                    </span>
                    <ArrowUpRight className="inline h-3 w-3 shrink-0 self-center" strokeWidth={1.9} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {card.relatedQuestions && card.relatedQuestions.length > 0 && (
            <div className="mt-4 border-t border-[#F0F2F7] pt-4">
              <p className="text-xs font-semibold text-[#191B1F]">
                {isDebate ? "延伸讨论 · 知乎上大家还在热议的相关问题" : t.relatedTitle}
              </p>
              <ul className="mt-2 space-y-1.5">
                {card.relatedQuestions.map((q, idx) => (
                  <li key={`${q.url}_${idx}`} className="break-words text-xs leading-relaxed">
                    <a
                      href={q.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#0066FF] hover:text-[#005CE6] hover:underline"
                    >
                      <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>{q.title}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-[#8590A6]">{t.disclaimer}</p>
        </div>
      </div>

      <div className="print-hide mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F2F7] pt-3.5 text-xs text-[#8590A6]">
        <span>2026 知乎黑客松 S3 参赛作品 · 纠结圆桌</span>
        <a
          href="https://www.zhihu.com/hackathon/project/60117?activity_code=zhihu_hackathon_2026_p3"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-[#0066FF] hover:text-[#005CE6] hover:underline"
        >
          <span>觉得有帮助？去知乎作品页点赞支持</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        </a>
      </div>
        </>
      )}
    </section>

    {posterPreviewUrl && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="长按保存决策卡海报"
        onClick={(e) => {
          if (e.target === e.currentTarget) setPosterPreviewUrl(null);
        }}
        className="print-hide fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      >
        <div className="stage-fade-in flex max-h-[90dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-xl border border-[#EBEBEB] bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#F0F2F7] px-4 py-3">
            <span className="text-xs font-semibold text-[#191B1F]">
              长按下方海报即可保存到手机相册
            </span>
            <button
              ref={posterCloseBtnRef}
              type="button"
              aria-label="关闭海报预览"
              onClick={() => setPosterPreviewUrl(null)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#8590A6] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-y-auto bg-[#F6F6F6] p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={posterPreviewUrl}
              alt={`${card.dilemmaTitle} 决策卡海报`}
              className="mx-auto w-full rounded-lg shadow-sm"
            />
          </div>
        </div>
      </div>
    )}
    </div>
  );
}
