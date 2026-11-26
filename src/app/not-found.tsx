import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/assets/kanshan/wave.gif"
        alt="刘看山"
        width={88}
        height={88}
        className="h-22 w-22 rounded-2xl bg-white/90 object-contain p-2 shadow-sm"
      />
      <p className="mt-4 text-xs font-semibold tracking-wider text-blue-600 uppercase">404</p>
      <h1 className="mt-1 text-xl font-bold text-stone-900">这张圆桌还没摆出来</h1>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        你访问的页面地址不存在或已移动。回到首页，把你最近的纠结放到圆桌中央吧。
      </p>
      <Link
        href="/"
        className="mt-6 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
      >
        回到纠结圆桌首页 →
      </Link>
    </main>
  );
}
