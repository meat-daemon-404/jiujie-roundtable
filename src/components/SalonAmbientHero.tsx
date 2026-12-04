"use client";

import { useId } from "react";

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
 * Compact ruled 4-column editorial trust & capability strip between
 * the landing composer hero and the 8 instant-join preset roundtable cards.
 * Keeps quick-action buttons exclusively in the composer above to prevent
 * duplicate CTAs and let preset cards peek cleanly above the 1440x900 fold.
 */
export function SalonAmbientHero() {
  const uid = useId();

  return (
    <section aria-label="圆桌沙龙特色能力" className="w-full min-w-0 border-y border-[#dfd2be]/85 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#c89d66]" />
          <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[#575049]">
            圆桌沙龙 · 四重硬核底座
          </h3>
        </div>
        <span className="text-[11px] font-medium text-[#8b5e2b]">
          真实原帖 · 实时校对 · 拒绝玄学
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[#e5d8c3]">
        {/* 01: Direct Zhihu Thread Grounding */}
        <article className="flex min-w-0 items-start gap-2.5 lg:pr-4">
          <ZhihuLinkBadgeIcon uid={uid} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#8b5e2b]">
                01
              </span>
              <h4 className="text-[13px] font-bold leading-[1.35] tracking-[-0.01em] text-[#1c1917]">
                知乎原帖直连
              </h4>
            </div>
            <p className="mt-0.5 break-words text-xs leading-[1.52] text-[#575049]">
              贴任意 zhihu.com/question/ 链接，直请原题答主入座
            </p>
          </div>
        </article>

        {/* 02: Anti-Hallucination Fact Guard */}
        <article className="flex min-w-0 items-start gap-2.5 lg:px-4">
          <FactGuardBadgeIcon uid={uid} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#8b5e2b]">
                02
              </span>
              <h4 className="text-[13px] font-bold leading-[1.35] tracking-[-0.01em] text-[#1c1917]">
                零幻觉防洗白
              </h4>
            </div>
            <p className="mt-0.5 break-words text-xs leading-[1.52] text-[#575049]">
              先核校后吐字，中阿数字防编造守门员逐句守护原帖出处
            </p>
          </div>
        </article>

        {/* 03: Anti-Bias Mirror & Reality Shock Sandbox */}
        <article className="flex min-w-0 items-start gap-2.5 lg:px-4">
          <BlindspotLensBadgeIcon uid={uid} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#8b5e2b]">
                03
              </span>
              <h4 className="text-[13px] font-bold leading-[1.35] tracking-[-0.01em] text-[#1c1917]">
                防偏听 &amp; 压力沙盘
              </h4>
            </div>
            <p className="mt-0.5 break-words text-xs leading-[1.52] text-[#575049]">
              单边共鸣主动拉偏听，一键砸入现实黑天鹅测抗压底线
            </p>
          </div>
        </article>

        {/* 04: Veteran Time Capsule */}
        <article className="flex min-w-0 items-start gap-2.5 lg:pl-4">
          <TimeCapsuleBadgeIcon uid={uid} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#8b5e2b]">
                04
              </span>
              <h4 className="text-[13px] font-bold leading-[1.35] tracking-[-0.01em] text-[#1c1917]">
                过来人时间胶囊
              </h4>
            </div>
            <p className="mt-0.5 break-words text-xs leading-[1.52] text-[#575049]">
              保留原帖真实原话、7 日复盘日历与回访心路曲线
            </p>
          </div>
        </article>
      </div>
    </section>
  );
}
