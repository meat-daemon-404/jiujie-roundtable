import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-xl text-amber-200 shadow-xs">
        ◯
      </div>
      <p className="mt-4 text-xs font-semibold tracking-wider text-blue-700 uppercase">404</p>
      <h1 className="mt-1 text-xl font-bold text-stone-900">这间圆桌会议室不存在</h1>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        你访问的链接可能已过期或拼写有误。回到大厅，随时请刘看山和知乎过来人重新开桌。
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-10 items-center rounded-xl bg-stone-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-stone-800"
      >
        回到「纠结圆桌」大厅 →
      </Link>
    </div>
  );
}
