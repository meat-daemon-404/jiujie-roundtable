"use client";

import { useEffect } from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError]", error.message);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-12 sm:px-6">
      <div
        role="alert"
        className="salon-desk-card relative w-full overflow-hidden rounded-[28px] border border-[#d4b88f]/90 bg-[#fffdf9] p-6 text-center sm:p-8"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent"
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/80 bg-amber-50 text-amber-800 shadow-2xs">
          <AlertTriangle className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </div>
        <h1 className="font-editorial mt-4 text-xl font-bold leading-[1.24] tracking-[-0.015em] text-[#1c1917] sm:text-[26px]">
          圆桌暂时出现了一点小波动
        </h1>
        <p className="mt-2.5 text-sm leading-[1.65] text-[#6c655d]">
          别担心，你已保存的本地圆桌档案仍然安全。可以点击下方按钮立即重试，或返回首页重新开桌。
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="tactile-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1763e8] px-5 py-2 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_-8px_rgba(23,99,232,0.58)] hover:bg-[#1354c7]"
          >
            <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>重新加载圆桌</span>
          </button>
          <button
            type="button"
            onClick={() => {
              window.location.assign(window.location.origin);
            }}
            className="tactile-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#dfd2be] bg-[#fffdf9] px-5 py-2 text-sm font-medium text-[#292524] hover:border-[#c89d66] hover:bg-white"
          >
            <Home className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>返回首页</span>
          </button>
        </div>
      </div>
    </div>
  );
}
