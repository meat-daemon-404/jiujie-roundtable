"use client";

import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { Send } from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";

export interface DraftRestoreSignal {
  seq: number;
  text: string;
}

export interface MinutesComposerProps {
  disabled: boolean;
  targetSeatLabel?: string;
  placeholder?: string;
  draftRestore?: DraftRestoreSignal | null;
  followUpInputRef?: RefObject<HTMLInputElement | null>;
  onSubmitDraft: (text: string) => void;
  onClearTarget?: () => void;
}

export const MinutesComposer = memo(function MinutesComposer({
  disabled,
  targetSeatLabel,
  placeholder,
  draftRestore = null,
  followUpInputRef,
  onSubmitDraft,
}: MinutesComposerProps) {
  const t = MESSAGES;
  const [draft, setDraft] = useState("");
  const lastRestoredSeqRef = useRef<number>(0);
  const submitRef = useRef(onSubmitDraft);

  useEffect(() => {
    submitRef.current = onSubmitDraft;
  }, [onSubmitDraft]);

  // Explicitly restore user draft when controller signals an error / 429 / safety_block
  useEffect(() => {
    if (draftRestore && draftRestore.seq !== lastRestoredSeqRef.current) {
      lastRestoredSeqRef.current = draftRestore.seq;
      setDraft(draftRestore.text);
      followUpInputRef?.current?.focus();
    }
  }, [draftRestore, followUpInputRef]);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || disabled) return;
    setDraft("");
    submitRef.current(trimmed);
  };

  const resolvedPlaceholder =
    placeholder ??
    (targetSeatLabel ? `向「${targetSeatLabel}」追问…` : t.speakPlaceholder);

  return (
    <div className="flex items-center gap-1.5 rounded-md border border-[#E6E8EE] bg-white p-1 pl-3 transition-[border-color,box-shadow] focus-within:border-[#0066FF] focus-within:ring-2 focus-within:ring-[#0066FF]/10">
      <input
        ref={followUpInputRef}
        type="text"
        aria-label="向圆桌插话或点名追问"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          // Guard against CJK IME composition Enter keystrokes (isComposing / keyCode 229)
          if (e.nativeEvent.isComposing || e.keyCode === 229) {
            return;
          }
          if (e.key === "Enter" && !e.shiftKey && draft.trim() && !disabled) {
            e.preventDefault();
            handleSubmit();
          }
        }}
        placeholder={resolvedPlaceholder}
        className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[#191B1F] placeholder:text-[#8590A6] focus:outline-none"
      />
      <button
        type="button"
        disabled={disabled || !draft.trim()}
        onClick={handleSubmit}
        className="tactile-btn inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[4px] bg-[#191B1F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0066FF] disabled:opacity-35"
      >
        <Send className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
        <span>{t.speakBtn}</span>
      </button>
    </div>
  );
});
