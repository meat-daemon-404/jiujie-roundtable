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
        className="salon-desk-card w-full rounded-[28px] border border-[#dcc8a9]/90 bg-gradient-to-b from-[#fffdf9] via-[#fbf7ef] to-[#f4ebdc]/85 p-6 text-center sm:p-8"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/80 bg-amber-50 text-amber-800 shadow-2xs">
          <AlertTriangle className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </div>
        <h1 className="font-editorial mt-4 text-2xl font-bold tracking-tight text-stone-900">
          圆桌暂时出现了一点小波动
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-stone-600">
          别担心，你已保存的本地圆桌档案仍然安全。可以点击下方按钮立即重试，或返回首页重新开桌。
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="tactile-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
          >
            <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>重新加载圆桌</span>
          </button>
          <button
            type="button"
            onClick={() => {
              window.location.assign(window.location.origin);
            }}
            className="tactile-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#dfd2be] bg-white px-5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            <Home className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>返回首页</span>
          </button>
        </div>
      </div>
    </div>
  );
}
