"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/assets/kanshan/idle.gif"
        alt="刘看山"
        width={88}
        height={88}
        className="h-22 w-22 rounded-2xl bg-white/90 object-contain p-2 shadow-sm"
      />
      <h1 className="mt-5 text-xl font-bold text-stone-900">圆桌刚才开了个小差</h1>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        {error?.message || "页面加载时遇到一点波动，别担心，你的本地圆桌档案都在。"}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
        >
          重新入座
        </button>
        <Link
          href="/"
          className="rounded-xl border border-stone-200 bg-white px-5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
        >
          返回首页
        </Link>
      </div>
    </main>
  );
}
