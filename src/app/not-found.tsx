import Link from "next/link";
import { Compass, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-12 sm:px-6">
      <div className="salon-desk-card relative w-full overflow-hidden rounded-[28px] border border-[#d4b88f]/90 bg-[#fffdf9] p-6 text-center sm:p-8">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#c89d66]/65 to-transparent"
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#c89d66]/45 bg-[#1c1917] text-amber-200 shadow-xs">
          <Compass className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
        </div>
        <p className="mt-4 font-mono text-xs font-semibold tabular-nums tracking-wider text-[#1763e8] uppercase">
          404
        </p>
        <h1 className="font-editorial mt-1.5 text-xl font-bold leading-[1.24] tracking-[-0.015em] text-[#1c1917] sm:text-[26px]">
          这间圆桌会议室不存在
        </h1>
        <p className="mt-2.5 text-sm leading-[1.65] text-[#6c655d]">
          你访问的链接可能已过期或拼写有误。回到大厅，随时请刘看山和知乎过来人重新开桌。
        </p>
        <Link
          href="/"
          className="tactile-btn mt-6 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1c1917] px-5 py-2 text-sm font-semibold text-[#fbf7ef] shadow-xs hover:bg-[#1763e8] hover:text-white"
        >
          <Home className="h-4 w-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span>回到「纠结圆桌」大厅</span>
        </Link>
      </div>
    </div>
  );
}
