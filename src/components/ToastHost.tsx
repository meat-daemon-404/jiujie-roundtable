"use client";

import { useEffect, useSyncExternalStore } from "react";

export type ToastVariant = "default" | "success" | "error" | "info" | "warning";

export interface ToastOptions {
  description?: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface ToastItem {
  id: number;
  title: string;
  variant: ToastVariant;
  description?: string;
  action?: ToastOptions["action"];
}

let seq = 0;
let toasts: ToastItem[] = [];
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function dismissToast(id?: number) {
  if (id === undefined) {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    if (toasts.length === 0) return;
    toasts = [];
    emit();
    return;
  }
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = toasts.filter((item) => item.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

function pushToast(title: string, variant: ToastVariant = "default", opts?: ToastOptions): number {
  const id = ++seq;
  const item: ToastItem = {
    id,
    title,
    variant,
    description: opts?.description,
    action: opts?.action,
  };
  const next = [...toasts, item];
  while (next.length > 3) {
    const evicted = next.shift();
    if (evicted) {
      const evictedTimer = timers.get(evicted.id);
      if (evictedTimer) {
        clearTimeout(evictedTimer);
        timers.delete(evicted.id);
      }
    }
  }
  toasts = next;
  emit();

  const duration = opts?.duration ?? (opts?.action ? 5000 : 3600);
  if (duration > 0 && Number.isFinite(duration)) {
    const timer = setTimeout(() => dismissToast(id), duration);
    timers.set(id, timer);
  }
  return id;
}

type ToastCallable = ((message: string, opts?: ToastOptions) => number) & {
  success: (message: string, opts?: ToastOptions) => number;
  error: (message: string, opts?: ToastOptions) => number;
  info: (message: string, opts?: ToastOptions) => number;
  warning: (message: string, opts?: ToastOptions) => number;
  dismiss: (id?: number) => void;
};

export const toast: ToastCallable = Object.assign(
  (message: string, opts?: ToastOptions) => pushToast(message, "default", opts),
  {
    success: (message: string, opts?: ToastOptions) => pushToast(message, "success", opts),
    error: (message: string, opts?: ToastOptions) => pushToast(message, "error", opts),
    info: (message: string, opts?: ToastOptions) => pushToast(message, "info", opts),
    warning: (message: string, opts?: ToastOptions) => pushToast(message, "warning", opts),
    dismiss: dismissToast,
  }
);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const EMPTY_TOASTS: ToastItem[] = [];
const getSnapshot = () => toasts;
const getServerSnapshot = () => EMPTY_TOASTS;

const VARIANT_DOT: Record<ToastVariant, string> = {
  default: "bg-[#c89d66]",
  success: "bg-[#10b981]",
  error: "bg-[#f43f5e]",
  info: "bg-[#3b82f6]",
  warning: "bg-[#f59e0b]",
};

export function ToastHost() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      data-toast-host=""
      aria-live="polite"
      aria-atomic="false"
      className="print-hide pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-32px)] max-w-[420px] -translate-x-1/2 flex-col items-center gap-2 sm:bottom-5"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role={item.variant === "error" ? "alert" : "status"}
          style={{
            background: "rgba(28, 25, 23, 0.96)",
            color: "#fbf7ef",
            border: "1px solid rgba(200, 157, 102, 0.38)",
            boxShadow:
              "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 16px 38px -12px rgba(28, 25, 23, 0.45)",
          }}
          className="stage-fade-in pointer-events-auto flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px]"
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${VARIANT_DOT[item.variant]}`}
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-snug text-[#fafafa]">{item.title}</p>
            {item.description && (
              <p className="mt-0.5 text-xs leading-snug text-[#d4d4d8]">{item.description}</p>
            )}
          </div>
          {item.action && (
            <button
              type="button"
              onClick={() => {
                item.action?.onClick();
                dismissToast(item.id);
              }}
              className="shrink-0 rounded-md bg-[#0066ff] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#005ce6]"
            >
              {item.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => dismissToast(item.id)}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#a1a1aa] transition-colors hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
