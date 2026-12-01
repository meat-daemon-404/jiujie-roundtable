"use client";

import { useId } from "react";
import { ArrowUpRight } from "lucide-react";

interface SalonAmbientHeroProps {
  onTryZhihuUrl: () => void;
  onTryRandom: () => void;
  disabled?: boolean;
}

function ZhihuLinkBadgeIcon({ uid }: { uid: string }) {
  const goldId = `${uid}-link-gold`;
  const blueId = `${uid}-link-blue`;
  return (
    <svg width={32} height={32} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={blueId} x1="4" y1="5" x2="26" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1749b8" />
        </linearGradient>
        <linearGradient id={goldId} x1="15" y1="6" x2="28" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e8b86d" />
          <stop offset="100%" stopColor="#b87e34" />
        </linearGradient>
      </defs>
      {/* Question thread card */}
      <rect
        x="4"
        y="6"
        width="16"
        height="19"
        rx="3.5"
        fill="#eff6ff"
        stroke={`url(#${blueId})`}
        strokeWidth="1.6"
      />
      <path d="M8 11.5h8M8 15.5h6M8 19.5h4.5" stroke="#1763e8" strokeWidth="1.5" strokeLinecap="round" />
      {/* Interlocking warm gold direct-link ring */}
      <rect
        x="15.2"
        y="12.5"
        width="12.8"
        height="8.2"
        rx="4.1"
        transform="rotate(-32 21.6 16.6)"
        fill="#fffbeb"
        stroke={`url(#${goldId})`}
        strokeWidth="1.8"
      />
      <path
        d="M17.5 19.2l4.4-2.8"
        stroke="#1763e8"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Live spark */}
      <circle cx="25.5" cy="7.5" r="2.2" fill="#f59e0b" fillOpacity="0.24" />
      <circle cx="25.5" cy="7.5" r="1.15" fill="#d97706" />
    </svg>
  );
}

function FactGuardBadgeIcon({ uid }: { uid: string }) {
  const shieldId = `${uid}-shield`;
  const sealId = `${uid}-seal`;
  return (
    <svg width={32} height={32} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={shieldId} x1="6" y1="4" x2="25" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#eff6ff" />
          <stop offset="100%" stopColor="#dbeafe" />
        </linearGradient>
        <linearGradient id={sealId} x1="16" y1="15" x2="28" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f0c274" />
          <stop offset="100%" stopColor="#b87c2e" />
        </linearGradient>
      </defs>
      {/* Editorial verification shield */}
      <path
        d="M15.5 4.2L6 7.8v7.6c0 5.9 3.9 10.6 9.5 12.4 5.6-1.8 9.5-6.5 9.5-12.4V7.8l-9.5-3.6Z"
        fill={`url(#${shieldId})`}
        stroke="#1763e8"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Numeric & citation bars inside shield */}
      <path
        d="M10.8 12.2h6.8M10.8 15.8h4.8"
        stroke="#1e40af"
        strokeOpacity="0.7"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      {/* Warm gold wax-seal checkmark */}
      <circle cx="22.2" cy="21.5" r="6" fill="#fffdf8" stroke={`url(#${sealId})`} strokeWidth="1.7" />
      <path
        d="M19.5 21.5l1.9 1.9 3.6-3.8"
        stroke="#b45309"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BlindspotLensBadgeIcon({ uid }: { uid: string }) {
  const wedgeId = `${uid}-wedge`;
  return (
    <svg width={32} height={32} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={wedgeId} x1="16" y1="6" x2="26" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#c89d66" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      {/* Outer coordinate lens */}
      <circle cx="16" cy="16" r="11" fill="#f8fbff" stroke="#1763e8" strokeWidth="1.55" />
      <circle
        cx="16"
        cy="16"
        r="6.2"
        stroke="#1763e8"
        strokeOpacity="0.4"
        strokeWidth="1.1"
        strokeDasharray="2.5 2.5"
      />
      {/* Highlighted uncovered blind-spot quadrant */}
      <path d="M16 16V5.4A10.6 10.6 0 0 1 26.6 16H16Z" fill={`url(#${wedgeId})`} />
      {/* Precision crosshairs */}
      <path
        d="M16 3.2v4.2M16 24.6v4.2M3.2 16h4.2M24.6 16h4.2"
        stroke="#1763e8"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      {/* Spotlight ray + amber blindspot beacon */}
      <path d="M16 16l6.4-6.4" stroke="#b45309" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="21.2" cy="10.8" r="2.2" fill="#f59e0b" stroke="#fffbeb" strokeWidth="1.1" />
      <circle cx="16" cy="16" r="2" fill="#1763e8" />
    </svg>
  );
}

function TimeCapsuleBadgeIcon({ uid }: { uid: string }) {
  const capId = `${uid}-cap`;
  return (
    <svg width={32} height={32} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={capId} x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="100%" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      {/* Brass-rimmed 7-day capsule frame */}
      <rect
        x="5"
        y="6.5"
        width="22"
        height="19"
        rx="5"
        fill="#fffdf8"
        stroke="#c89d66"
        strokeWidth="1.65"
      />
      {/* Top calendar header band */}
      <path
        d="M5.8 11.5h20.4V10a3.5 3.5 0 0 0-3.5-3.5H9.3A3.5 3.5 0 0 0 5.8 10v1.5Z"
        fill={`url(#${capId})`}
      />
      <path
        d="M11 4.8v3.2M21 4.8v3.2"
        stroke="#b45309"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      {/* Heart-journey curve inside capsule */}
      <path
        d="M9 20.8c2.6 0 3.4-4.6 6-4.6 2.2 0 3 2.4 4.8 1.6 1.4-.6 2.2-2.6 3.4-3.8"
        stroke="#1763e8"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.2" cy="20.8" r="1.5" fill="#c89d66" />
      <circle cx="23.2" cy="14" r="1.9" fill="#1763e8" stroke="#eff6ff" strokeWidth="1" />
    </svg>
  );
}

/**
 * Warm cream editorial 4-card Salon Feature Gallery Strip placed between
 * the landing input hero and the 8 preset roundtable cards.
 * Zero overflow at 375px, all typography >= 11px, honors prefers-reduced-motion.
 */
export function SalonAmbientHero({
  onTryZhihuUrl,
  onTryRandom,
  disabled = false,
}: SalonAmbientHeroProps) {
  const uid = useId();

  const staticCardClass =
    "relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#dcc7a7]/80 bg-gradient-to-b from-[#fffdf9] via-[#fbf7ef] to-[#f6eee0]/75 p-3 text-left shadow-[0_2px_10px_-6px_rgba(92,58,20,0.18)] sm:p-4";

  const interactiveCardClass = `${staticCardClass} transition-[border-color,background-color,box-shadow] duration-200 motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500/60 has-[:focus-visible]:ring-offset-1 ${
    disabled
      ? "opacity-55"
      : "salon-hover-lift group hover:border-[#c89d66] hover:bg-[#fffdf9] hover:shadow-[0_12px_24px_-16px_rgba(120,82,36,0.3)]"
  }`;

  return (
    <section aria-label="圆桌沙龙特色能力" className="w-full min-w-0">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#c89d66]" />
          <h3 className="text-[11px] font-semibold tracking-wider text-stone-500">
            圆桌沙龙 · 四重硬核底座
          </h3>
        </div>
        <span className="text-[11px] font-medium text-[#926934]">
          真实原帖 · 实时校对 · 拒绝玄学
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {/* 01: Interactive — Try Zhihu URL */}
        <article className={interactiveCardClass}>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[#d8b784]/75 to-transparent"
          />
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e5d4b9] bg-white/95 shadow-2xs">
                <ZhihuLinkBadgeIcon uid={uid} />
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#b38a52]/80">01</span>
            </div>
            <h4 className="mt-2.5 text-xs font-bold leading-snug text-stone-900 sm:text-[13px]">
              知乎原帖直连
            </h4>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-stone-600 sm:text-xs">
              贴任意 zhihu.com/question/ 链接，直请原题答主入座
            </p>
          </div>
          <div className="mt-3 border-t border-[#e8d9c0]/80 pt-2">
            <button
              type="button"
              disabled={disabled}
              onClick={onTryZhihuUrl}
              className="flex w-full cursor-pointer items-center justify-between gap-1 text-left after:absolute after:inset-0 focus-visible:outline-none disabled:cursor-not-allowed"
            >
              <span className="truncate text-[11px] font-semibold text-blue-700 group-hover:text-blue-800">
                试贴原帖链接
              </span>
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0 text-blue-700 transition-transform duration-200 motion-reduce:transition-none motion-safe:group-hover:translate-x-0.5"
                strokeWidth={2}
                aria-hidden="true"
              />
            </button>
          </div>
        </article>

        {/* 02: Static Trust Pillar — Anti-Hallucination Fact Guard */}
        <article className={staticCardClass}>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[#d8b784]/75 to-transparent"
          />
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e5d4b9] bg-white/95 shadow-2xs">
                <FactGuardBadgeIcon uid={uid} />
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#b38a52]/80">02</span>
            </div>
            <h4 className="mt-2.5 text-xs font-bold leading-snug text-stone-900 sm:text-[13px]">
              零幻觉防洗白
            </h4>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-stone-600 sm:text-xs">
              先核校后吐字，中阿数字防编造守门员实时守护原帖出处
            </p>
          </div>
          <div className="mt-3 flex items-center justify-between gap-1 border-t border-[#e8d9c0]/80 pt-2">
            <span className="truncate text-[11px] font-medium text-stone-600">逐句可点原帖</span>
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600/80" />
          </div>
        </article>

        {/* 03: Static Trust Pillar — Anti-Bias Mirror & Reality Shock Sandbox */}
        <article className={staticCardClass}>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[#d8b784]/75 to-transparent"
          />
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e5d4b9] bg-white/95 shadow-2xs">
                <BlindspotLensBadgeIcon uid={uid} />
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#b38a52]/80">03</span>
            </div>
            <h4 className="mt-2.5 text-xs font-bold leading-snug text-stone-900 sm:text-[13px]">
              防偏听 &amp; 压力沙盘
            </h4>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-stone-600 sm:text-xs">
              单边共鸣主动拉偏听，一键砸入现实黑天鹅测抗压底线
            </p>
          </div>
          <div className="mt-3 flex items-center justify-between gap-1 border-t border-[#e8d9c0]/80 pt-2">
            <span className="truncate text-[11px] font-medium text-stone-600">盲区与抗压双照</span>
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600/85" />
          </div>
        </article>

        {/* 04: Interactive — Veteran Time Capsule / Random Starter */}
        <article className={interactiveCardClass}>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[#d8b784]/75 to-transparent"
          />
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e5d4b9] bg-white/95 shadow-2xs">
                <TimeCapsuleBadgeIcon uid={uid} />
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#b38a52]/80">04</span>
            </div>
            <h4 className="mt-2.5 text-xs font-bold leading-snug text-stone-900 sm:text-[13px]">
              过来人时间胶囊
            </h4>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-stone-600 sm:text-xs">
              保留原帖真实原话、7 日复盘日历与回访心路曲线
            </p>
          </div>
          <div className="mt-3 border-t border-[#e8d9c0]/80 pt-2">
            <button
              type="button"
              disabled={disabled}
              onClick={onTryRandom}
              className="flex w-full cursor-pointer items-center justify-between gap-1 text-left after:absolute after:inset-0 focus-visible:outline-none disabled:cursor-not-allowed"
            >
              <span className="truncate text-[11px] font-semibold text-amber-900 group-hover:text-blue-700">
                立即随机体验
              </span>
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0 text-amber-800 transition-transform duration-200 motion-reduce:transition-none motion-safe:group-hover:translate-x-0.5 group-hover:text-blue-700"
                strokeWidth={2}
                aria-hidden="true"
              />
            </button>
          </div>
        </article>
      </div>
    </section>
  );
}
