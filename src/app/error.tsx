"use client";

import { useEffect } from "react";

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
    <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-xl text-amber-200 shadow-xs">
        ◯
      </div>
      <h1 className="mt-4 text-xl font-bold text-stone-900">圆桌暂时出现了一点小波动</h1>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        别担心，你已保存的本地圆桌档案仍然安全。可以点击下方按钮立即重试，或返回首页重新开桌。
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="min-h-10 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          重新加载圆桌
        </button>
        <button
          type="button"
          onClick={() => {
            window.location.assign(window.location.origin);
          }}
          className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-5 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
        >
          返回首页
        </button>
      </div>
    </div>
  );
}
