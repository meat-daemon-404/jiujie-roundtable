"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  Dices,
  Flame,
  Headphones,
  Link2,
  LogIn,
  Paperclip,
  RotateCcw,
  Square,
  UserCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { MESSAGES } from "@/lib/i18n/messages";
import {
  compressImageToDataUrl,
  isSupportedImageFile,
  isSupportedTextFile,
  MAX_EXTRACTED_TEXT_CHARS,
  MAX_IMAGE_FILE_BYTES,
  MAX_TEXT_FILE_BYTES,
} from "@/lib/roundtable/attachment";
import {
  getFeaturedPresetPreview,
  preloadPresets,
  type StarterDilemmaMeta,
} from "@/lib/roundtable/presets-meta";
import type { ActiveRoundtableSession } from "@/lib/roundtable/session";
import type { DecisionCard, ExperienceRecord, SavedRoundtableRecord } from "@/lib/roundtable/types";
import { speakPreviewUtterance } from "@/lib/roundtable/useRoundtableVoice";
import { ArchiveSection } from "./ArchiveSection";
import type { KanshanMood } from "./KanshanHost";
import { SeatAvatar } from "./SeatAvatar";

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

interface FeaturedRoundtableTopic {
  id: string;
  tabLabel: string;
  questionTitle: string;
  shock: {
    id: string;
    shortTitle: string;
    title: string;
    prompt: string;
  };
}

const FEATURED_TOPICS: readonly FeaturedRoundtableTopic[] = [
  {
    id: "ky-vs-work",
    tabLabel: "考研/考公",
    questionTitle: "考研、工作还是考公，怎么选不后悔？",
    shock: {
      id: "hero-shock-ky",
      shortTitle: "二战落榜无应届",
      title: "二战落榜且应届身份过期",
      prompt:
        "假设极端现实情况发生：二战最终差几分落榜，同时失去应届生身份，社招简历频频被卡。请各位结合自己的真实亲历，直接摊牌你的底牌、退路和最致命的硬伤。",
    },
  },
  {
    id: "bigtech-vs-soe",
    tabLabel: "大厂/国企",
    questionTitle: "互联网大厂高薪岗 vs 国企稳定岗，过来人怎么选？",
    shock: {
      id: "hero-shock-soe",
      shortTitle: "入职半年部门裁撤",
      title: "入职半年部门裁撤缩编",
      prompt:
        "假设极端现实情况发生：刚做完选择入职半年，所在大厂业务线裁撤或国企大幅降薪缩编。请各位结合自己的真实亲历，直接摊牌你的退路和承受底线。",
    },
  },
  {
    id: "sz-vs-hometown",
    tabLabel: "深圳/二线",
    questionTitle: "留在深圳拼前途，还是回二线省会安稳生活？",
    shock: {
      id: "hero-shock-sz",
      shortTitle: "二线薪资腰斩",
      title: "二线薪资腰斩且岗位锐减",
      prompt:
        "假设极端现实情况发生：离开一线回二线后薪资腰斩、同级岗位锐减，而留在深圳又面临裁员与高房租双重压力。请各位结合自己的真实亲历，直接摊牌怎么兜底。",
    },
  },
] as const;

const FEATURED_TOPIC_ID_SET = new Set<string>(FEATURED_TOPICS.map((t) => t.id));

/** Clockwise pointer angle (deg from 12 o'clock) for Top-Left / Top-Right / Bottom-Left / Bottom-Right */
const SEAT_DIAL_ANGLES = [-45, 45, -135, 135] as const;

const KANSHAN_3D_POSES: ReadonlyArray<{ src: string; label: string }> = [
  { src: "/assets/kanshan/wave.gif", label: "刘看山主持 · 欢迎入座" },
  { src: "/assets/kanshan/sway.gif", label: "刘看山主持 · 4 席对谈" },
  { src: "/assets/kanshan/laptop.gif", label: "刘看山主持 · 核对原帖" },
  { src: "/assets/kanshan/idle.gif", label: "刘看山主持 · 倾听真话" },
  { src: "/assets/kanshan/dribble.gif", label: "刘看山主持 · 黑天鹅热身" },
];

const SENTIMENT_META: Record<
  ExperienceRecord["outcomeSentiment"],
  { label: string; badgeClass: string }
> = {
  positive: {
    label: "正向亲历",
    badgeClass: "bg-[#E6F7F0] text-[#00875A]",
  },
  regret: {
    label: "避坑复盘",
    badgeClass: "bg-[#FFF1F0] text-[#CF1322]",
  },
  mixed: {
    label: "折中权衡",
    badgeClass: "bg-[#F6F7F9] text-[#646A73]",
  },
};

const SAMPLE_ZHIHU_QUESTION_INPUT =
  "计算机考研还是直接工作？我也在纠结这个问题 https://www.zhihu.com/question/272058469";

const ASK_STRIP_PLACEHOLDER =
  "说说你正在权衡的决定，或直接粘贴任意知乎问题链接…";

const CATEGORIES: Array<{ key: CategoryFilter; label: string }> = [
  { key: "ALL", label: "推荐" },
  { key: "升学深造", label: "升学深造" },
  { key: "求职职场", label: "求职职场" },
  { key: "湾区与生活", label: "湾区与生活" },
];

const HOT_RANK_COLOR = [
  "text-[#F1403C]",
  "text-[#FF6A00]",
  "text-[#FAAD14]",
] as const;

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

const SEAT_PREVIEW_VOICE_PROFILE = [
  { rate: 1.06, pitch: 0.96 },
  { rate: 1.0, pitch: 1.08 },
  { rate: 1.04, pitch: 0.9 },
  { rate: 0.97, pitch: 1.12 },
] as const;

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

interface LandingViewProps {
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
 * Stage 1 homepage landing view (Wave 33 — Authentic Native Zhihu 2-Column Layout from y=0):
 * - Left 8 cols (~660px): Compact Zhihu Ask Box + Unified Tabbed Zhihu Feed (with interactive 4-seat featured post #1)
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
  const t = MESSAGES;
  const [showAllStarters, setShowAllStarters] = useState(false);
  const [activeTopicIdx, setActiveTopicIdx] = useState(0);
  const [activeSeatIdx, setActiveSeatIdx] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [isFeaturedHovered, setIsFeaturedHovered] = useState(false);
  const [manualKanshanPose, setManualKanshanPose] = useState<number | null>(null);
  const [isShockHovered, setIsShockHovered] = useState(false);
  const [speakingPreviewKey, setSpeakingPreviewKey] = useState<string | null>(null);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extractAbortRef = useRef<AbortController | null>(null);
  const stopPreviewCancelRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      setIsPageHidden(typeof document !== "undefined" && document.hidden);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      extractAbortRef.current?.abort();
      extractAbortRef.current = null;
      stopPreviewCancelRef.current?.();
      stopPreviewCancelRef.current = null;
    };
  }, []);

  const handleAttachmentFile = async (file: File) => {
    if (isBusy || isExtractingFile) return;
    const isImg = isSupportedImageFile(file);
    const isTxt = isSupportedTextFile(file);
    if (!isImg && !isTxt) {
      toast.error("暂仅支持 PNG/JPG/WebP 截图，或 TXT/MD/CSV/JSON 文本文件");
      return;
    }
    if (isImg && file.size > MAX_IMAGE_FILE_BYTES) {
      toast.error("图片请控制在 10MB 以内");
      return;
    }
    if (isTxt && file.size > MAX_TEXT_FILE_BYTES) {
      toast.error("文本文件请控制在 2MB 以内");
      return;
    }

    setIsAutoPlaying(false);
    setIsExtractingFile(true);
    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 25_000);
    try {
      const payload = isImg
        ? { imageDataUrl: await compressImageToDataUrl(file) }
        : {
            fileText: (await file.text()).slice(0, MAX_EXTRACTED_TEXT_CHARS),
            fileName: file.name,
          };
      if (controller.signal.aborted || !mountedRef.current) return;

      const resp = await fetch("/api/roundtable/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (controller.signal.aborted || !mountedRef.current) return;
      const data = (await resp.json().catch(() => ({}))) as {
        safe?: boolean;
        safety?: { guidance?: string };
        text?: string;
        error?: string;
      };
      if (controller.signal.aborted || !mountedRef.current) return;
      if (!resp.ok) {
        toast.error(data.error || "材料识别失败，请稍后重试");
        return;
      }
      if (data.safe === false) {
        toast.error(data.safety?.guidance || "当前内容触发安全保护提醒，请优先寻求专业支持");
        return;
      }
      const extracted = typeof data.text === "string" ? data.text.trim() : "";
      if (!extracted) {
        toast.error("未识别到有效文字内容，请换一张清晰截图");
        return;
      }
      const existing = rawInput.trim();
      const merged = existing ? `${existing}\n${extracted}`.slice(0, 800) : extracted.slice(0, 800);
      onChangeRawInput(merged);
      toast.success("已提炼材料并自动脱敏，核对后即可开桌");
      document.getElementById("dilemma-input")?.focus();
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof DOMException && err.name === "AbortError") {
        toast.error("材料识别超时，请重试或换一张更清晰的截图");
        return;
      }
      toast.error(err instanceof Error ? err.message : "材料识别失败，请稍后重试");
    } finally {
      clearTimeout(timeoutId);
      if (extractAbortRef.current === controller) {
        extractAbortRef.current = null;
      }
      if (mountedRef.current) {
        setIsExtractingFile(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    }
  };
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const stopPreviewSpeech = () => {
    stopPreviewCancelRef.current?.();
    stopPreviewCancelRef.current = null;
    setSpeakingPreviewKey(null);
  };

  const activeTopic = FEATURED_TOPICS[activeTopicIdx] ?? FEATURED_TOPICS[0];
  const activePreview = getFeaturedPresetPreview(activeTopic.id);
  const featuredSeats = activePreview ? activePreview.seats : [];
  const seatCount = featuredSeats.length;
  const safeSeatIdx = activeSeatIdx < seatCount ? activeSeatIdx : 0;
  const activeSeat = featuredSeats[safeSeatIdx];
  const activeSentiment = activeSeat
    ? SENTIMENT_META[activeSeat.outcomeSentiment]
    : SENTIMENT_META.mixed;
  const activeExcerpt = (activeSeat?.quote || "").trim();
  const activeVotes = activeSeat?.voteUpCount ?? 0;
  const activeSourceTitle = activeSeat?.sourceTitle ?? activePreview?.title ?? "";
  const activePreviewKey = activeSeat ? `${activeTopic.id}_${activeSeat.seatId}` : "";
  const isSpeakingThisPreview = Boolean(activePreviewKey) && speakingPreviewKey === activePreviewKey;

  const handleTogglePreviewSpeech = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !activeSeat) {
      return;
    }
    if (isSpeakingThisPreview) {
      stopPreviewSpeech();
      return;
    }
    setIsAutoPlaying(false);
    stopPreviewCancelRef.current?.();
    const profile = SEAT_PREVIEW_VOICE_PROFILE[safeSeatIdx % SEAT_PREVIEW_VOICE_PROFILE.length];
    const targetKey = activePreviewKey;
    setSpeakingPreviewKey(targetKey);
    stopPreviewCancelRef.current = speakPreviewUtterance({
      text: `${activeSeat.label}说：${activeExcerpt.slice(0, 120)}`,
      rate: profile.rate,
      pitch: profile.pitch,
      onEnd: () => {
        if (mountedRef.current) {
          setSpeakingPreviewKey((cur) => (cur === targetKey ? null : cur));
        }
      },
    });
  };

  const activeKanshanPoseIdx = isShockHovered
    ? 4
    : isSpeakingThisPreview
      ? 1
      : manualKanshanPose !== null
        ? manualKanshanPose
        : safeSeatIdx % 4;
  const activeKanshanPose = KANSHAN_3D_POSES[activeKanshanPoseIdx] ?? KANSHAN_3D_POSES[0];

  const isAmbientActive =
    isAutoPlaying && !prefersReducedMotion && !isPageHidden && rawInput.length === 0;

  useEffect(() => {
    if (!isAmbientActive || isFeaturedHovered || isBusy || seatCount <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveSeatIdx((prev) => (prev + 1) % seatCount);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [isAmbientActive, isFeaturedHovered, isBusy, seatCount]);

  const warmPresetsOnIntent = () => {
    void preloadPresets().catch(() => {});
  };

  const handleSelectFeaturedTopic = (idx: number) => {
    stopPreviewSpeech();
    setIsAutoPlaying(false);
    setActiveTopicIdx(idx);
    setActiveSeatIdx(0);
  };

  // Deduplicate: when viewing "推荐" (ALL), show the 5 non-featured dilemmas first so Feed Row #2+ never repeats Featured Post #1.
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
    <div className="stage-fade-in mx-auto grid w-full max-w-[1000px] grid-cols-1 items-start gap-2 pb-4 sm:gap-3 sm:pb-6 lg:grid-cols-12">
      {/* === LEFT MAIN COLUMN (8 cols): Native Zhihu Ask Box + Unified Tabbed Feed === */}
      <div className="min-w-0 space-y-2 sm:space-y-2.5 lg:col-span-8">
        {/* Returning-User Active Session Resume Banner */}
        {activeSession && activeSession.seats.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-none border-x-0 border-y border-[#EBEBEB] bg-white px-4 py-2.5 sm:rounded-[4px] sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
            <div className="flex min-w-0 items-center gap-2">
              <RotateCcw className="h-4 w-4 shrink-0 text-[#0066FF]" strokeWidth={1.9} aria-hidden="true" />
              <p className="min-w-0 truncate text-xs text-[#191B1F]">
                <span className="font-semibold">发现未散场的圆桌</span>
                <span className="mx-1.5 text-[#646A73]">·</span>
                <span className="text-[#646A73]">
                  「{activeSession.breakdown.summary}」（已聊{" "}
                  <span className="tabular-nums">{activeSession.turns.length}</span> 条）
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onResumeActiveSession}
                className="tactile-btn min-h-8 rounded-[3px] bg-[#0066FF]/[0.08] px-3 py-1 text-xs font-medium text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-40"
              >
                继续本场
              </button>
              <button
                type="button"
                onClick={onClearActiveSession}
                className="tactile-btn min-h-8 rounded-[3px] px-2 py-1 text-xs font-medium text-[#646A73] hover:bg-[#F6F7F9] hover:text-[#191B1F]"
              >
                忽略
              </button>
            </div>
          </div>
        )}

        {/* Native Zhihu Quick-Ask Composer */}
        <section
          aria-label="发起你的圆桌"
          className="rounded-none border-x-0 border-y border-[#EBEBEB] bg-white px-4 py-3.5 sm:rounded-[4px] sm:border sm:px-5 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]"
        >
          <div className="flex items-start gap-2 sm:items-center">
            <span
              aria-hidden="true"
              className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-[#0066FF] sm:mt-0"
            />
            <h2 className="font-editorial flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
              <span className="text-[16px] font-bold tracking-[-0.015em] text-[#191B1F]">
                别在 200 条回答里独自内耗
              </span>
              <span aria-hidden="true" className="hidden text-xs text-[#8590A6] sm:inline">
                ·
              </span>
              <span className="text-xs font-normal text-[#646A73]">
                请 4 位知乎过来人围桌聊透、当面把你问醒
              </span>
            </h2>
          </div>

          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                setIsDragOverComposer(true);
              }
            }}
            onDragLeave={() => setIsDragOverComposer(false)}
            onDrop={(e) => {
              setIsDragOverComposer(false);
              const dropped = Array.from(e.dataTransfer.files ?? []).find(
                (f) => isSupportedImageFile(f) || isSupportedTextFile(f)
              );
              if (dropped) {
                e.preventDefault();
                void handleAttachmentFile(dropped);
              }
            }}
            className={`mt-2.5 rounded-[4px] border px-3 py-2 transition-[border-color,background-color] focus-within:border-[#0066FF] focus-within:bg-white ${
              isDragOverComposer
                ? "border-dashed border-[#0066FF] bg-[#F2F7FF]"
                : "border-[#EBEBEB] bg-[#F6F6F6]"
            }`}
          >
            <label htmlFor="dilemma-input" className="sr-only">
              {t.inputLabel}
            </label>
            <textarea
              id="dilemma-input"
              rows={2}
              maxLength={800}
              value={rawInput}
              onFocus={() => setIsAutoPlaying(false)}
              onChange={(e) => {
                setIsAutoPlaying(false);
                onChangeRawInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isBusy && !isExtractingFile) {
                  e.preventDefault();
                  onAnalyze();
                }
              }}
              onPaste={(e) => {
                const pastedFile = Array.from(e.clipboardData?.files ?? []).find((f) =>
                  isSupportedImageFile(f)
                );
                if (pastedFile) {
                  e.preventDefault();
                  void handleAttachmentFile(pastedFile);
                }
              }}
              placeholder={ASK_STRIP_PLACEHOLDER}
              className="w-full resize-none border-0 bg-transparent px-0 py-0.5 text-[14px] leading-[1.58] text-[#191B1F] placeholder:text-[#8590A6] focus:outline-none"
            />
            <div className="mt-1.5 flex flex-col gap-2 border-t border-[#E6E8EE]/80 pt-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.txt,.md,.markdown,.csv,.json"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) {
                      void handleAttachmentFile(selected);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={isBusy || isExtractingFile}
                  title="上传 Offer/聊天截图或 TXT/MD 文档（自动隐私脱敏，不保存原文件）"
                  onClick={() => fileInputRef.current?.click()}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] px-1.5 py-1 text-xs font-medium text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF] disabled:opacity-40 sm:px-2"
                >
                  <Paperclip className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span className="sm:hidden">{isExtractingFile ? "提炼中…" : "传图/文档"}</span>
                  <span className="hidden sm:inline">{isExtractingFile ? "提炼中…" : "传截图/文档"}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy || isExtractingFile}
                  title="填入真实知乎问题：一个二战失败的计算机学生如何求职？（zhihu.com/question/272058469）"
                  onClick={() => {
                    onChangeRawInput(SAMPLE_ZHIHU_QUESTION_INPUT);
                    document.getElementById("dilemma-input")?.focus();
                  }}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] px-1.5 py-1 text-xs font-medium text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF] disabled:opacity-40 sm:px-2"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span className="sm:hidden">知乎链接</span>
                  <span className="hidden sm:inline">粘贴知乎链接试试</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRandomStarter}
                  className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] px-1.5 py-1 text-xs font-medium text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#0066FF] disabled:opacity-40 sm:px-2"
                >
                  <Dices className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span className="sm:hidden">随机开桌</span>
                  <span className="hidden sm:inline">随机开一桌</span>
                </button>
                {loadingText ? (
                  <span role="status" className="text-xs font-medium text-[#0066FF]">
                    {loadingText}
                  </span>
                ) : rawInput.length > 0 ? (
                  <span className="text-[11px] tabular-nums text-[#8590A6]">
                    {rawInput.length}/800
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAnalyze()}
                className="tactile-btn inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#0066FF] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#005CE6] disabled:opacity-50 sm:min-h-8 sm:w-auto sm:rounded-[3px] sm:py-1.5 sm:text-[13px]"
              >
                <span>{loadingText ? t.analyzingCta : t.analyzeCta}</span>
                {!loadingText && (
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {detectedQuestionUrl && (
            <div className="mt-2 flex items-center gap-1.5 rounded-[3px] bg-[#0066FF]/[0.08] px-3 py-1.5 text-xs font-medium text-[#0066FF]">
              <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>{t.zhihuUrlDetected}</span>
            </div>
          )}
        </section>

        {/* Unified Native Zhihu Tabbed Feed Card */}
        <section className="overflow-hidden rounded-none border-x-0 border-y border-[#EBEBEB] bg-white sm:rounded-[4px] sm:border sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          {/* Signature Zhihu 3px Bottom-Underline Tab Bar */}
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
            {/* FEED ITEM #1: Native Zhihu Featured Interactive Roundtable Post (shown on "推荐") */}
            {categoryFilter === "ALL" && activeSeat && (
              <article
                aria-label="精选圆桌试听"
                onMouseEnter={() => setIsFeaturedHovered(true)}
                onMouseLeave={() => setIsFeaturedHovered(false)}
                className="px-4 py-4 sm:px-5"
              >
                {/* Header Row: Question Title + Compact Featured Topic Switcher */}
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onMouseEnter={warmPresetsOnIntent}
                    onFocus={warmPresetsOnIntent}
                    onClick={() => onOpenStarter(activeTopic.id, true)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <h3 className="text-[18px] font-bold leading-snug text-[#191B1F] transition-colors hover:text-[#0066FF]">
                      {activeTopic.questionTitle}
                    </h3>
                  </button>
                  <div
                    role="tablist"
                    aria-label="切换精选圆桌议题"
                    className="flex shrink-0 items-center gap-1.5 sm:gap-1"
                  >
                    {FEATURED_TOPICS.map((topic, idx) => {
                      const isActive = idx === activeTopicIdx;
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => handleSelectFeaturedTopic(idx)}
                          className={`min-h-8 rounded-full px-2.5 py-1 text-xs transition-colors sm:min-h-0 sm:rounded-[3px] sm:px-2 sm:py-0.5 sm:text-[11.5px] ${
                            isActive
                              ? "bg-[#0066FF]/[0.10] font-semibold text-[#0066FF]"
                              : "bg-[#F6F6F6] text-[#646A73] hover:bg-[#EBEFF5] hover:text-[#191B1F] sm:bg-transparent sm:text-[#8590A6] sm:hover:bg-[#F6F6F6]"
                          }`}
                        >
                          {topic.tabLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Native-Zhihu 3D Liu Kanshan Circular Roundtable (Left) + Active Veteran Quote (Right) */}
                <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-center">
                  {/* Left: 4-Seat Circular Roundtable with Large Pop-Out 3D Liu Kanshan */}
                  <div className="relative w-full max-w-[320px] shrink-0 sm:w-[272px] sm:max-w-[280px]">
                    {/* Subtle Circular Orbit Ring Connecting All 4 Seats Around the Table */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 272 216"
                      fill="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <circle
                        cx="136"
                        cy="108"
                        r="84"
                        stroke="#DCE9FF"
                        strokeWidth="1.25"
                        strokeDasharray="3 3"
                      />
                    </svg>

                    {/* Top 2 Seats */}
                    <div className="relative z-10 grid grid-cols-2 gap-2">
                      {[0, 1].map((idx) => {
                        const seat = featuredSeats[idx];
                        if (!seat) return null;
                        const isActive = idx === safeSeatIdx;
                        const votes = seat.voteUpCount ?? 0;
                        return (
                          <button
                            key={seat.seatId}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              stopPreviewSpeech();
                              setIsAutoPlaying(false);
                              setManualKanshanPose(null);
                              setActiveSeatIdx(idx);
                            }}
                            className={`tactile-btn flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-left transition-[border-color,background-color,box-shadow] ${
                              isActive
                                ? "border-[#0066FF] bg-[#F2F7FF] shadow-[0_0_0_2px_rgba(0,102,255,0.14)]"
                                : "border-[#EBEBEB] bg-white hover:border-[#0066FF]/45 hover:bg-[#FAFBFD]"
                            }`}
                          >
                            <SeatAvatar index={idx} name={seat.label} size={22} speaking={isActive} />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-[11.5px] leading-tight ${
                                  isActive ? "font-semibold text-[#0066FF]" : "font-medium text-[#191B1F]"
                                }`}
                              >
                                {seat.label}
                              </p>
                              <p className="mt-0.5 truncate text-[10px] tabular-nums text-[#8590A6]">
                                {votes > 0 ? `▲ ${votes} 赞` : seat.stanceTag}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Center 3D Roundtable Pedestal + Big Transparent 3D Animated Liu Kanshan */}
                    <div className="relative z-10 my-2 flex flex-col items-center justify-center">
                      <button
                        type="button"
                        title="点击切换 3D 刘看山互动动作"
                        onClick={() => {
                          setIsAutoPlaying(false);
                          setManualKanshanPose((prev) =>
                            ((prev ?? activeKanshanPoseIdx) + 1) % KANSHAN_3D_POSES.length
                          );
                        }}
                        className="group relative flex h-[112px] w-[112px] cursor-pointer items-center justify-center rounded-full border-2 border-[#0066FF]/20 border-b-[4px] border-b-[#C7DDFF] bg-[radial-gradient(circle_at_50%_30%,#FFFFFF_0%,#F4F8FF_74%,#E5F0FF_100%)] shadow-[0_12px_24px_-12px_rgba(0,102,255,0.34),inset_0_-6px_12px_rgba(0,102,255,0.06)] transition-transform duration-200 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
                      >
                        {/* Rotating Zhihu-Blue Spotlight Beam Pointing Toward Speaking Seat */}
                        <div
                          aria-hidden="true"
                          className="salon-spotlight pointer-events-none absolute inset-0 overflow-hidden rounded-full"
                          style={{
                            transform: `rotate(${SEAT_DIAL_ANGLES[safeSeatIdx] ?? 0}deg)`,
                            background:
                              "conic-gradient(from -24deg at 50% 50%, rgba(0,102,255,0.22) 0deg, rgba(0,102,255,0.05) 38deg, transparent 54deg)",
                          }}
                        />
                        {/* Subtle 3D Ground Contact Shadow Under Liu Kanshan's Feet */}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-3 h-3 w-14 rounded-full bg-[#0066FF]/15 blur-[3px]"
                        />
                        {/* Large Hero 3D Official Animated Liu Kanshan (transparent alpha, pops cleanly above table) */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeKanshanPose.src}
                          alt={activeKanshanPose.label}
                          width={92}
                          height={92}
                          className="relative z-10 -mt-3 h-[92px] w-[92px] object-contain drop-shadow-[0_8px_12px_rgba(0,102,255,0.2)] transition-transform duration-200 group-hover:-translate-y-0.5"
                        />
                        <span className="absolute -bottom-2 z-20 whitespace-nowrap rounded-full border border-[#DCE8FF] bg-white px-2 py-0.5 text-[10px] font-semibold leading-none text-[#0066FF] shadow-[0_1px_3px_rgba(0,102,255,0.12)]">
                          {activeKanshanPose.label}
                        </span>
                      </button>
                    </div>

                    {/* Bottom 2 Seats */}
                    <div className="relative z-10 grid grid-cols-2 gap-2 pt-1">
                      {[2, 3].map((idx) => {
                        const seat = featuredSeats[idx];
                        if (!seat) return null;
                        const isActive = idx === safeSeatIdx;
                        const votes = seat.voteUpCount ?? 0;
                        return (
                          <button
                            key={seat.seatId}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              stopPreviewSpeech();
                              setIsAutoPlaying(false);
                              setManualKanshanPose(null);
                              setActiveSeatIdx(idx);
                            }}
                            className={`tactile-btn flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-left transition-[border-color,background-color,box-shadow] ${
                              isActive
                                ? "border-[#0066FF] bg-[#F2F7FF] shadow-[0_0_0_2px_rgba(0,102,255,0.14)]"
                                : "border-[#EBEBEB] bg-white hover:border-[#0066FF]/45 hover:bg-[#FAFBFD]"
                            }`}
                          >
                            <SeatAvatar index={idx} name={seat.label} size={22} speaking={isActive} />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-[11.5px] leading-tight ${
                                  isActive ? "font-semibold text-[#0066FF]" : "font-medium text-[#191B1F]"
                                }`}
                              >
                                {seat.label}
                              </p>
                              <p className="mt-0.5 truncate text-[10px] tabular-nums text-[#8590A6]">
                                {votes > 0 ? `▲ ${votes} 赞` : seat.stanceTag}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Active Veteran Voice + Native Zhihu Action Row */}
                  <div className="flex min-w-0 w-full flex-1 flex-col justify-between self-stretch border-t border-[#F0F2F7] pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                    <div className="transition-opacity duration-150">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-[#191B1F]">{activeSeat.label}</span>
                        <span
                          className={`rounded-[3px] px-1.5 py-0.5 text-[11px] font-medium ${activeSentiment.badgeClass}`}
                        >
                          {activeSentiment.label}
                        </span>
                        {activeVotes > 0 && (
                          <span className="ml-auto text-[11px] font-medium tabular-nums text-[#8590A6]">
                            ▲ {activeVotes} 赞同
                          </span>
                        )}
                      </div>
                      <p className="mt-2 line-clamp-3 text-[14px] leading-[1.68] text-[#191B1F]">
                        “{activeExcerpt}”
                      </p>
                      <p className="mt-2 truncate text-[11.5px] text-[#8590A6]">
                        源自知乎原帖：《{activeSourceTitle}》
                      </p>
                    </div>

                    {/* Native Zhihu Feed Bottom Action Row */}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onMouseEnter={warmPresetsOnIntent}
                        onFocus={warmPresetsOnIntent}
                        onClick={() => {
                          stopPreviewSpeech();
                          onOpenStarter(activeTopic.id, true);
                        }}
                        className="tactile-btn inline-flex min-h-8 items-center gap-1.5 rounded-[3px] bg-[#0066FF]/[0.08] px-3 py-1 text-xs font-semibold text-[#0066FF] hover:bg-[#0066FF] hover:text-white disabled:opacity-50"
                      >
                        <span aria-hidden="true" className="text-[10px] leading-none">
                          ▲
                        </span>
                        <span>进入圆桌</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleTogglePreviewSpeech}
                        title="0ms 试听当前席位过来人亲口说出知乎原话"
                        className={`tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] border px-2.5 py-1 text-xs font-medium ${
                          isSpeakingThisPreview
                            ? "border-[#0066FF] bg-[#0066FF] text-white"
                            : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/45 hover:text-[#0066FF]"
                        }`}
                      >
                        {isSpeakingThisPreview ? (
                          <Square className="h-3 w-3 shrink-0 fill-current" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Headphones className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
                        )}
                        <span>{isSpeakingThisPreview ? "停止试听" : "听一句"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onMouseEnter={() => setIsShockHovered(true)}
                        onMouseLeave={() => setIsShockHovered(false)}
                        onClick={() => {
                          stopPreviewSpeech();
                          onOpenStarter(activeTopic.id, true, {
                            initialShock: {
                              id: activeTopic.shock.id,
                              title: activeTopic.shock.title,
                              prompt: activeTopic.shock.prompt,
                            },
                          });
                        }}
                        className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-[3px] px-1.5 py-1 text-xs font-medium text-[#646A73] hover:bg-[#FFF6F0] hover:text-[#D94E00] disabled:opacity-50"
                      >
                        <Flame className="h-3.5 w-3.5 shrink-0 text-[#FF6A00]" strokeWidth={2} aria-hidden="true" />
                        <span>
                          砸黑天鹅
                          <span className="hidden sm:inline">：{activeTopic.shock.shortTitle}</span>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            )}

            {/* FEED ITEMS #2+: Classic Native Zhihu Feed Rows */}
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
      </div>

      {/* === RIGHT STICKY SIDEBAR (4 cols on lg+, 2-col balanced grid on md tablet): Authentic Zhihu Right Rail === */}
      <aside className="grid min-w-0 grid-cols-1 items-start gap-2 sm:gap-2.5 md:grid-cols-2 lg:sticky lg:top-[64px] lg:col-span-4 lg:grid-cols-1">
        {/* Card 1: Compact Zhihu Right-Rail Personal Profile Card */}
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

        {/* Card 2: Authentic Numbered Zhihu Hot List — 100% Above the Fold */}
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

        {/* Card 3: Saved Roundtable Archive (if user has saved cards) */}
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
    </div>
  );
}
