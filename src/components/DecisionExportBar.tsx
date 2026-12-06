"use client";

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronDown,
  Download,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Share2,
} from "lucide-react";
import { MESSAGES } from "@/lib/i18n/messages";

interface DecisionExportBarProps {
  dilemmaTitle: string;
  isDebate: boolean;
  copied: boolean;
  onSavePng: () => void;
  onCopyShare: () => void;
  onExportMarkdown: () => void;
  onExportIcs: () => void;
  onPrint: () => void;
  onBackToRoundtable?: () => void;
  onReopenTopic?: (title: string) => void;
  onRestart: () => void;
}

export function DecisionExportBar({
  dilemmaTitle,
  isDebate,
  copied,
  onSavePng,
  onCopyShare,
  onExportMarkdown,
  onExportIcs,
  onPrint,
  onBackToRoundtable,
  onReopenTopic,
  onRestart,
}: DecisionExportBarProps) {
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [menuAlign, setMenuAlign] = useState<"left" | "right">("right");
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const exportButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const t = MESSAGES;

  const computeMenuAlign = () => {
    if (typeof window === "undefined" || !exportButtonRef.current) return;
    const rect = exportButtonRef.current.getBoundingClientRect();
    const menuWidth = 176;
    const margin = 16;
    const fitsLeftAligned = rect.left + menuWidth <= window.innerWidth - margin;
    const fitsRightAligned = rect.right - menuWidth >= margin;
    if (fitsRightAligned && !fitsLeftAligned) {
      setMenuAlign("right");
    } else if (fitsLeftAligned && !fitsRightAligned) {
      setMenuAlign("left");
    } else {
      // Both fit: align right on desktop, left when near left edge on narrow viewports
      setMenuAlign(rect.left < window.innerWidth / 2 ? "left" : "right");
    }
  };

  const openExportMenu = (focusFirstItem: boolean) => {
    computeMenuAlign();
    setShowExportMenu(true);
    if (focusFirstItem) {
      requestAnimationFrame(() => {
        exportMenuItemRefs.current[0]?.focus();
      });
    }
  };

  const toggleExportMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const next = !showExportMenu;
    if (next) {
      openExportMenu(event.detail === 0);
    } else {
      setShowExportMenu(false);
    }
  };

  const handleExportButtonKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!showExportMenu) {
        openExportMenu(true);
      } else {
        exportMenuItemRefs.current[0]?.focus();
      }
    }
  };

  const closeMenuAndRestoreFocus = () => {
    setShowExportMenu(false);
    exportButtonRef.current?.focus();
  };

  useEffect(() => {
    if (!showExportMenu) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        exportMenuRef.current &&
        event.target instanceof Node &&
        !exportMenuRef.current.contains(event.target)
      ) {
        setShowExportMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowExportMenu(false);
        exportButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showExportMenu]);

  const handleExportMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = exportMenuItemRefs.current.filter((el): el is HTMLButtonElement => Boolean(el));
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx: number | null = null;
    if (event.key === "ArrowDown") {
      nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = items.length - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    items[nextIdx]?.focus();
  };

  return (
    <div className="print-hide flex w-full flex-wrap items-center justify-between gap-1.5 sm:gap-2">
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
        {onBackToRoundtable && (
          <button
            type="button"
            onClick={onBackToRoundtable}
            className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span className="sm:hidden">返回</span>
            <span className="hidden sm:inline">{t.backToTable}</span>
          </button>
        )}
        {!onBackToRoundtable && onReopenTopic && (
          <button
            type="button"
            onClick={() => onReopenTopic(dilemmaTitle)}
            className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>以此议题新开一桌</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={onSavePng}
          className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1763e8] sm:px-4"
        >
          <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span className="sm:hidden">存海报</span>
          <span className="hidden sm:inline">{isDebate ? "保存高清复盘卡" : t.savePng}</span>
        </button>
        <button
          type="button"
          onClick={onCopyShare}
          className={`tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium sm:px-3 ${
            copied
              ? "bg-emerald-50 text-emerald-700"
              : "text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111]"
          }`}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          )}
          <span className="sm:hidden">{copied ? "已复制" : "复制想法"}</span>
          <span className="hidden sm:inline">{copied ? t.copiedIdea : t.copyIdea}</span>
        </button>
        <div ref={exportMenuRef} className="relative">
          <button
            ref={exportButtonRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={showExportMenu}
            onClick={toggleExportMenu}
            onKeyDown={handleExportButtonKeyDown}
            className="tactile-btn inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111] sm:gap-1.5 sm:px-3"
          >
            <span className="sm:hidden">导出</span>
            <span className="hidden sm:inline">更多导出</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                showExportMenu ? "rotate-180" : ""
              }`}
              strokeWidth={1.85}
              aria-hidden="true"
            />
          </button>
          {showExportMenu && (
            <div
              role="menu"
              onKeyDown={handleExportMenuKeyDown}
              className={`popover-enter absolute z-20 mt-1.5 flex w-44 max-w-[calc(100vw-2rem)] flex-col gap-0.5 rounded-xl border border-[#E5E5E2] bg-white p-1.5 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.12)] ${
                menuAlign === "left" ? "left-0 origin-top-left" : "right-0 origin-top-right"
              }`}
            >
              <button
                ref={(el) => {
                  exportMenuItemRefs.current[0] = el;
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  onExportMarkdown();
                  closeMenuAndRestoreFocus();
                }}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#27272A] transition-colors hover:bg-[#F4F4F2]"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                <span>{t.exportMd}</span>
              </button>
              <button
                ref={(el) => {
                  exportMenuItemRefs.current[1] = el;
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  onExportIcs();
                  closeMenuAndRestoreFocus();
                }}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#27272A] transition-colors hover:bg-[#F4F4F2]"
              >
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                <span>{t.exportIcs}</span>
              </button>
              <button
                ref={(el) => {
                  exportMenuItemRefs.current[2] = el;
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenuAndRestoreFocus();
                  requestAnimationFrame(() => onPrint());
                }}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#27272A] transition-colors hover:bg-[#F4F4F2]"
              >
                <Printer className="h-3.5 w-3.5 shrink-0 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                <span>打印 / 存 PDF</span>
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onRestart}
          className="tactile-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F2] hover:text-[#111111] sm:px-3"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="sm:hidden">新开一桌</span>
          <span className="hidden sm:inline">{isDebate ? "新开一桌讨论" : t.newDilemma}</span>
        </button>
      </div>
    </div>
  );
}
