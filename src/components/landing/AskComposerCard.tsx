"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Dices, Link2, Paperclip, RotateCcw } from "lucide-react";
import { toast } from "@/components/ToastHost";
import { MESSAGES } from "@/lib/i18n/messages";
import type { ActiveRoundtableSession } from "@/lib/roundtable/session";

const SAMPLE_ZHIHU_QUESTION_INPUT =
  "计算机考研还是直接工作？我也在纠结这个问题 https://www.zhihu.com/question/272058469";

const ASK_STRIP_PLACEHOLDER =
  "说说你正在权衡的决定，或直接粘贴任意知乎问题链接…";

export interface AskComposerCardProps {
  rawInput: string;
  detectedQuestionUrl: string | null;
  loadingText: string | null;
  isBusy: boolean;
  activeSession: ActiveRoundtableSession | null;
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
  onUserInteraction?: () => void;
}

export function AskComposerCard({
  rawInput,
  detectedQuestionUrl,
  loadingText,
  isBusy,
  activeSession,
  onChangeRawInput,
  onAnalyze,
  onRandomStarter,
  onResumeActiveSession,
  onClearActiveSession,
  onUserInteraction,
}: AskComposerCardProps) {
  const t = MESSAGES;
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extractAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      extractAbortRef.current?.abort();
      extractAbortRef.current = null;
    };
  }, []);

  const handleAttachmentFile = async (file: File) => {
    if (isBusy || isExtractingFile) return;
    const {
      compressImageToDataUrl,
      isSupportedImageFile,
      isSupportedTextFile,
      MAX_EXTRACTED_TEXT_CHARS,
      MAX_IMAGE_FILE_BYTES,
      MAX_TEXT_FILE_BYTES,
    } = await import("@/lib/roundtable/attachment");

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

    onUserInteraction?.();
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

  return (
    <>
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
            const dropped = Array.from(e.dataTransfer.files ?? [])[0];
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
            onFocus={() => onUserInteraction?.()}
            onChange={(e) => {
              onUserInteraction?.();
              onChangeRawInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isBusy && !isExtractingFile) {
                e.preventDefault();
                onAnalyze();
              }
            }}
            onPaste={(e) => {
              const pastedFile = Array.from(e.clipboardData?.files ?? []).find((f) =>
                /^image\/(png|jpeg|webp)$/i.test(f.type)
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
    </>
  );
}
