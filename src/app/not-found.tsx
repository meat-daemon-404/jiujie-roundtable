import Link from "next/link";
import { Compass, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-12 sm:px-6">
      <div className="salon-desk-card w-full rounded-[28px] border border-[#dcc8a9]/90 bg-gradient-to-b from-[#fffdf9] via-[#fbf7ef] to-[#f4ebdc]/85 p-6 text-center sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#c89d66]/55 bg-stone-900 text-amber-200 shadow-xs">
          <Compass className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
        </div>
        <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-blue-700 uppercase">
          404
        </p>
        <h1 className="font-editorial mt-1.5 text-2xl font-bold tracking-tight text-stone-900">
          这间圆桌会议室不存在
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-stone-600">
          你访问的链接可能已过期或拼写有误。回到大厅，随时请刘看山和知乎过来人重新开桌。
        </p>
        <Link
          href="/"
          className="tactile-btn mt-6 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-stone-900 px-5 py-2 text-sm font-semibold text-amber-50 shadow-xs hover:bg-stone-800"
        >
          <Home className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span>回到「纠结圆桌」大厅</span>
        </Link>
      </div>
    </div>
  );
}
