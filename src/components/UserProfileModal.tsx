"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, LogIn, Sparkles, Trash2, UserRound, X } from "lucide-react";
import { toast } from "@/components/ToastHost";
import { copyTextToClipboard } from "@/lib/roundtable/clipboard";
import {
  AI_MEMORY_EXPORT_PROMPT,
  clearUserProfile,
  formatUserProfileSummary,
  PROFILE_BUDGET_OPTIONS,
  PROFILE_PRIORITY_OPTIONS,
  PROFILE_STAGE_OPTIONS,
  saveUserProfile,
  type UserBasicProfile,
} from "@/lib/roundtable/user-profile";

interface UserProfileModalProps {
  open: boolean;
  initialProfile: UserBasicProfile;
  zhihuHeadline?: string | null;
  isZhihuLoggedIn?: boolean;
  onSaved?: (summary: string) => void;
  onClose: () => void;
}

export function UserProfileModal({
  open,
  initialProfile,
  zhihuHeadline = null,
  isZhihuLoggedIn = false,
  onSaved,
  onClose,
}: UserProfileModalProps) {
  const [stageTag, setStageTag] = useState(initialProfile.stageTag);
  const [budgetTag, setBudgetTag] = useState(initialProfile.budgetTag);
  const [priorityTag, setPriorityTag] = useState(initialProfile.priorityTag);
  const [customBio, setCustomBio] = useState(initialProfile.customBio);
  const [promptCopied, setPromptCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    formRef.current?.querySelector("button")?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing && e.keyCode !== 229) onClose();
      const form = formRef.current;
      if (e.key !== "Tab" || !form) return;
      const controls = form.querySelectorAll<HTMLElement>("button:enabled, a[href], textarea:enabled");
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!form.contains(active) || active === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const trimmedHeadline = zhihuHeadline?.trim().slice(0, 60) || "";
  const hasAnyValue = Boolean(stageTag || budgetTag || priorityTag || customBio.trim());

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(AI_MEMORY_EXPORT_PROMPT);
    if (ok) {
      setPromptCopied(true);
      toast.success("已复制导出提示词", {
        description: "发给你常用的 AI（如 ChatGPT / DeepSeek / 豆包），把生成的个人简介粘贴到下方即可。",
      });
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setPromptCopied(false), 2500);
    } else {
      toast.error("复制失败，请手动输入个人情况");
    }
  };

  const handleImportZhihuHeadline = () => {
    if (!trimmedHeadline) return;
    setCustomBio((prev) => {
      const clean = prev.trim();
      if (!clean) return trimmedHeadline;
      if (clean.includes(trimmedHeadline)) return clean;
      return `${clean}；${trimmedHeadline}`.slice(0, 240);
    });
    toast.success("已带入你的知乎个人简介");
  };

  const handleClear = () => {
    if (!clearUserProfile()) {
      toast.error("未能清空个人档案，请检查浏览器的本地存储设置后重试");
      return;
    }
    onSaved?.("");
    toast("已清空本地个人档案");
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAnyValue) {
      handleClear();
      return;
    }
    const saved = saveUserProfile({ stageTag, budgetTag, priorityTag, customBio });
    if (!saved) {
      toast.error("未能保存个人档案，请检查浏览器的本地存储空间和权限后重试");
      return;
    }
    onSaved?.(formatUserProfileSummary(saved));
    toast.success("已记住你的基本情况，开桌时将自动带入");
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="stage-fade-in max-h-full w-full max-w-[540px] overflow-y-auto overscroll-contain rounded-xl border border-[#EBEBEB] bg-white shadow-[0_18px_48px_rgba(18,18,18,0.18)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#F0F2F7] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0066FF]/[0.08] text-[#0066FF]">
              <UserRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <div>
              <h2
                id="user-profile-modal-title"
                className="text-[16px] font-bold leading-snug text-[#191B1F]"
              >
                我的基本情况（每桌自动带入）
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#646A73]">
                填一次后仅保存在本地浏览器，之后每次开桌 4 位过来人都能直接结合你的底牌发言，不用重复自我介绍。
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭个人情况设置"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#8590A6] transition-colors hover:bg-[#F6F7F9] hover:text-[#191B1F]"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {/* Stage */}
          <div>
            <p className="text-xs font-semibold text-[#191B1F]">当前阶段</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PROFILE_STAGE_OPTIONS.map((opt) => {
                const active = stageTag === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStageTag(active ? "" : opt)}
                    className={`tactile-btn min-h-8 rounded-md border px-3 py-1 text-xs font-medium ${
                      active
                        ? "border-[#0066FF] bg-[#0066FF]/[0.08] text-[#0066FF]"
                        : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Budget */}
          <div>
            <p className="text-xs font-semibold text-[#191B1F]">经济缓冲 / 抗风险底牌</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PROFILE_BUDGET_OPTIONS.map((opt) => {
                const active = budgetTag === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBudgetTag(active ? "" : opt)}
                    className={`tactile-btn min-h-8 rounded-md border px-3 py-1 text-xs font-medium ${
                      active
                        ? "border-[#0066FF] bg-[#0066FF]/[0.08] text-[#0066FF]"
                        : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Priority */}
          <div>
            <p className="text-xs font-semibold text-[#191B1F]">做决定时你最在意</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PROFILE_PRIORITY_OPTIONS.map((opt) => {
                const active = priorityTag === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPriorityTag(active ? "" : opt)}
                    className={`tactile-btn min-h-8 rounded-md border px-3 py-1 text-xs font-medium ${
                      active
                        ? "border-[#0066FF] bg-[#0066FF]/[0.08] text-[#0066FF]"
                        : "border-[#EBEBEB] bg-white text-[#373A40] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Bio / Paste from other AI */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="user-profile-bio" className="text-xs font-semibold text-[#191B1F]">
                补充背景，或粘贴你常用 AI 对你的总结（选填）
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {trimmedHeadline ? (
                  <button
                    type="button"
                    onClick={handleImportZhihuHeadline}
                    className="tactile-btn inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                  >
                    <Sparkles className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>带入知乎简介</span>
                  </button>
                ) : !isZhihuLoggedIn ? (
                  <a
                    href="/api/auth/zhihu/login"
                    className="tactile-btn inline-flex items-center gap-1 rounded-[4px] bg-[#0066FF]/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#0066FF] hover:bg-[#0066FF]/[0.14]"
                  >
                    <LogIn className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>登录知乎自动带入简介</span>
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="tactile-btn inline-flex items-center gap-1 rounded-[4px] border border-[#EBEBEB] bg-[#F6F7F9] px-2 py-0.5 text-[11px] font-medium text-[#373A40] hover:border-[#0066FF]/40 hover:text-[#0066FF]"
                >
                  {promptCopied ? (
                    <Check className="h-3 w-3 shrink-0 text-[#00875A]" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  )}
                  <span>{promptCopied ? "已复制提示词" : "复制提示词去其他 AI 导出"}</span>
                </button>
              </div>
            </div>
            <textarea
              id="user-profile-bio"
              rows={3}
              maxLength={240}
              value={customBio}
              onChange={(e) => setCustomBio(e.target.value)}
              placeholder="例如：双非计算机大三，在深圳有一段小厂前端实习，家里希望考公，最怕二战落榜失去应届身份…（也可直接粘贴其他 AI 帮写的个人情况总结）"
              className="mt-2 w-full resize-none rounded-md border border-[#E6E8EE] bg-[#F6F7F9] px-3 py-2 text-[13px] leading-relaxed text-[#191B1F] placeholder:text-[#8590A6] transition-colors focus:border-[#0066FF] focus:bg-white focus:outline-none"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-[#8590A6]">
              <span>仅存当前设备本地，随时可一键清空</span>
              <span className="tabular-nums">{customBio.length}/240</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F2F7] bg-[#FAFBFD] px-5 py-3">
          {hasAnyValue ? (
            <button
              type="button"
              onClick={handleClear}
              className="tactile-btn inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[#646A73] hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>清空档案</span>
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="tactile-btn min-h-9 rounded-md border border-[#EBEBEB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#373A40] hover:bg-[#F6F7F9]"
            >
              取消
            </button>
            <button
              type="submit"
              className="tactile-btn min-h-9 rounded-md bg-[#0066FF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#005CE6]"
            >
              保存并自动带入每桌
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
