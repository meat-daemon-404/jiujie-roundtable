"use client";

import { useId } from "react";

const AVATAR_SPEAKING_COLORS = [
  { ring: "#2563EB", glow: "#60A5FA" }, // 0: Cobalt
  { ring: "#D97706", glow: "#FBBF24" }, // 1: Amber
  { ring: "#059669", glow: "#34D399" }, // 2: Emerald
  { ring: "#7C3AED", glow: "#A78BFA" }, // 3: Violet
] as const;

/**
 * 4 magazine-editorial SVG portraits for roundtable veteran seats.
 * Preserves circular clipPath & 4 brand palettes (cobalt / amber / emerald / violet),
 * upgraded with studio radial backdrops, layered apparel/accessories, natural ears & neck,
 * warm cheek blush, and an optional speaking breathing halo.
 */
export function SeatAvatar({
  index,
  size = 32,
  speaking = false,
}: {
  index: number;
  size?: number;
  speaking?: boolean;
}) {
  const uid = useId();
  const clipId = `${uid}-clip`;
  const bgGlowId = `${uid}-bg`;
  const skinGradId = `${uid}-skin`;
  const variant = ((index % 4) + 4) % 4;
  const speakingPalette = AVATAR_SPEAKING_COLORS[variant];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="20" cy="20" r="19.3" />
        </clipPath>

        {variant === 0 && (
          <radialGradient id={bgGlowId} cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#EFF6FF" />
            <stop offset="56%" stopColor="#DBEAFE" />
            <stop offset="100%" stopColor="#B8D4FE" />
          </radialGradient>
        )}
        {variant === 1 && (
          <radialGradient id={bgGlowId} cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="56%" stopColor="#FEF3C7" />
            <stop offset="100%" stopColor="#FCD88B" />
          </radialGradient>
        )}
        {variant === 2 && (
          <radialGradient id={bgGlowId} cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#ECFDF5" />
            <stop offset="56%" stopColor="#D1FAE5" />
            <stop offset="100%" stopColor="#9FE8C6" />
          </radialGradient>
        )}
        {variant === 3 && (
          <radialGradient id={bgGlowId} cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#F5F3FF" />
            <stop offset="56%" stopColor="#EDE9FE" />
            <stop offset="100%" stopColor="#D4C7FD" />
          </radialGradient>
        )}

        <radialGradient id={skinGradId} cx="42%" cy="34%" r="68%">
          <stop offset="0%" stopColor="#FFF1E4" />
          <stop offset="65%" stopColor="#FDE2CA" />
          <stop offset="100%" stopColor="#F2C8A5" />
        </radialGradient>
      </defs>

      {/* Subtle luminous breathing outer stroke when speaking */}
      {speaking && (
        <circle
          cx="20"
          cy="20"
          r="20.6"
          stroke={speakingPalette.glow}
          strokeWidth="2.1"
          strokeOpacity="0.55"
          className="seat-speaking-halo"
          style={{ transformOrigin: "20px 20px" }}
        />
      )}

      <g clipPath={`url(#${clipId})`}>
        {/* Soft studio radial backdrop + editorial halo arc */}
        <circle cx="20" cy="20" r="20" fill={`url(#${bgGlowId})`} />
        <circle cx="20" cy="17.5" r="12.5" fill="#FFFFFF" fillOpacity="0.28" />

        {/* === VARIANT 0: COBALT — Scholarly Glasses Veteran === */}
        {variant === 0 && (
          <>
            {/* Blazer shoulders & lapel hierarchy */}
            <path d="M5.5 42c1.6-9.6 7-15.4 14.5-15.4S32.9 32.4 34.5 42H5.5Z" fill="#1D4ED8" />
            <path d="M13.6 27.6L20 35.6l6.4-8-2.4-1.3L20 31.6l-4-5.3-2.4 1.3Z" fill="#1E3A8A" />
            <path d="M16.2 26.2L20 32.8l3.8-6.6h-7.6Z" fill="#F8FAFC" />
            <path d="M11 33.4c2.1-3.2 4.5-5.1 7.2-5.9" stroke="#60A5FA" strokeOpacity="0.4" strokeWidth="1" strokeLinecap="round" />

            {/* Neck & chin shadow */}
            <rect x="17.4" y="22.4" width="5.2" height="5.4" rx="2.4" fill="#F5CFAF" />
            <path d="M17.5 23.6c1.5 1.1 3.5 1.1 5 0v1.5c-1.5.9-3.5.9-5 0v-1.5Z" fill="#DDA985" fillOpacity="0.65" />

            {/* Ears */}
            <ellipse cx="12.6" cy="17.8" rx="1.65" ry="2.2" fill="#F6D0B1" />
            <ellipse cx="27.4" cy="17.8" rx="1.65" ry="2.2" fill="#F6D0B1" />
            <path d="M12.4 17.2c-.3.5-.3 1.1 0 1.4M27.6 17.2c.3.5.3 1.1 0 1.4" stroke="#D9A380" strokeWidth="0.7" strokeLinecap="round" />

            {/* Face */}
            <circle cx="20" cy="17.2" r="7.4" fill={`url(#${skinGradId})`} />

            {/* Warm cheek blush */}
            <ellipse cx="14.9" cy="19.6" rx="1.75" ry="1" fill="#F08A7C" fillOpacity="0.3" />
            <ellipse cx="25.1" cy="19.6" rx="1.75" ry="1" fill="#F08A7C" fillOpacity="0.3" />

            {/* Structured side-parted hair + subtle highlight */}
            <path
              d="M12.3 16.2c.6-5.4 4.1-7.8 7.9-7.8 4.2 0 7.4 2.7 7.6 7.8-1.9-1.7-4.4-2.5-7.6-2.5-2.7 0-5.4.7-7.9 2.5Z"
              fill="#1E293B"
            />
            <path
              d="M15.4 10.7c2.1-1.1 5.1-1.2 7.5-.1"
              stroke="#64748B"
              strokeOpacity="0.55"
              strokeWidth="1.1"
              strokeLinecap="round"
            />

            {/* Eyebrows, eyes & catchlights */}
            <path d="M15.1 15.1c.9-.4 1.9-.4 2.8-.1M22.1 15c.9-.3 1.9-.3 2.8.1" stroke="#334155" strokeWidth="0.85" strokeLinecap="round" />
            <circle cx="16.6" cy="17.7" r="1.05" fill="#1E3A8A" />
            <circle cx="23.4" cy="17.7" r="1.05" fill="#1E3A8A" />
            <circle cx="16.25" cy="17.35" r="0.36" fill="#FFFFFF" />
            <circle cx="23.05" cy="17.35" r="0.36" fill="#FFFFFF" />

            {/* Refined editorial glasses with lens glint */}
            <rect
              x="14.1"
              y="15.9"
              width="5"
              height="3.6"
              rx="1.25"
              stroke="#1E3A8A"
              strokeWidth="1.15"
              fill="#EFF6FF"
              fillOpacity="0.32"
            />
            <rect
              x="20.9"
              y="15.9"
              width="5"
              height="3.6"
              rx="1.25"
              stroke="#1E3A8A"
              strokeWidth="1.15"
              fill="#EFF6FF"
              fillOpacity="0.32"
            />
            <path d="M19.1 17.7h1.8" stroke="#1E3A8A" strokeWidth="1.15" />
            <path d="M15.1 18.4l1.5-1.6M21.9 18.4l1.5-1.6" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="0.8" strokeLinecap="round" />

            {/* Subtle nose & warm confident smile */}
            <path d="M20 18.6v1.1" stroke="#DFAC8B" strokeWidth="0.8" strokeLinecap="round" />
            <path d="M17.8 21.3c1.2.85 3.2.85 4.4 0" stroke="#1E3A8A" strokeWidth="1.15" strokeLinecap="round" />
          </>
        )}

        {/* === VARIANT 1: AMBER — Warm Scarf Candid Veteran === */}
        {variant === 1 && (
          <>
            {/* Back hair silhouette */}
            <path d="M11.6 17.5c-.3 3.6.5 6.8 2.1 8.4h12.6c1.6-1.6 2.4-4.8 2.1-8.4H11.6Z" fill="#451A03" />

            {/* Knit sweater shoulders */}
            <path d="M5.5 42c1.6-9.6 7-15.4 14.5-15.4S32.9 32.4 34.5 42H5.5Z" fill="#B45309" />
            <path d="M10.8 34c2.4-2.8 5.2-4.6 9.2-4.6s6.8 1.8 9.2 4.6" stroke="#D97706" strokeOpacity="0.55" strokeWidth="1" strokeLinecap="round" />

            {/* Neck & chin shadow */}
            <rect x="17.5" y="22.4" width="5" height="5" rx="2.3" fill="#F5CFAF" />
            <path d="M17.6 23.6c1.4 1 3.4 1 4.8 0v1.4c-1.4.8-3.4.8-4.8 0v-1.4Z" fill="#DCA783" fillOpacity="0.65" />

            {/* Layered warm saffron scarf with fold highlight */}
            <path d="M13.2 26.1c2.4 2.1 11.2 2.1 13.6 0l-.9 5.2c-3.2 1.2-8.6 1.2-11.8 0l-.9-5.2Z" fill="#F59E0B" />
            <path d="M14.3 27.6c3.2 1.5 8.2 1.5 11.4 0" stroke="#FDE68A" strokeOpacity="0.8" strokeWidth="1" strokeLinecap="round" />
            <path d="M21.4 29.8l2.5 8.2h3.4l-2.6-8.6-3.3.4Z" fill="#D97706" />

            {/* Ears */}
            <ellipse cx="12.7" cy="17.8" rx="1.5" ry="2.05" fill="#F6D0B1" />
            <ellipse cx="27.3" cy="17.8" rx="1.5" ry="2.05" fill="#F6D0B1" />

            {/* Face */}
            <circle cx="20" cy="17.1" r="7.35" fill={`url(#${skinGradId})`} />

            {/* Warm cheek blush */}
            <ellipse cx="15.1" cy="19.5" rx="1.8" ry="1.05" fill="#F08A7C" fillOpacity="0.34" />
            <ellipse cx="24.9" cy="19.5" rx="1.8" ry="1.05" fill="#F08A7C" fillOpacity="0.34" />

            {/* Flowing chestnut hair crown & sheen */}
            <path
              d="M11.8 18.2c0-6.3 3.5-9.8 8.2-9.8s8.2 3.5 8.2 9.8c-1.6-2.8-3.8-4.4-8.2-4.4s-6.6 1.6-8.2 4.4Z"
              fill="#451A03"
            />
            <path
              d="M15.2 10.6c2.2-1.2 5.4-1.3 7.8-.2"
              stroke="#92400E"
              strokeOpacity="0.65"
              strokeWidth="1.2"
              strokeLinecap="round"
            />

            {/* Eyebrows, eyes & catchlights */}
            <path d="M15.4 15.5c.8-.35 1.8-.35 2.6 0M22 15.5c.8-.35 1.8-.35 2.6 0" stroke="#78350F" strokeWidth="0.85" strokeLinecap="round" />
            <circle cx="17.1" cy="17.8" r="1.1" fill="#451A03" />
            <circle cx="22.9" cy="17.8" r="1.1" fill="#451A03" />
            <circle cx="16.75" cy="17.4" r="0.38" fill="#FFFFFF" />
            <circle cx="22.55" cy="17.4" r="0.38" fill="#FFFFFF" />

            {/* Nose & candid warm smile */}
            <path d="M20 18.6v1.1" stroke="#DFAC8B" strokeWidth="0.8" strokeLinecap="round" />
            <path d="M17.7 21.1c1.3.95 3.3.95 4.6 0" stroke="#9A3412" strokeWidth="1.2" strokeLinecap="round" />
          </>
        )}

        {/* === VARIANT 2: EMERALD — Pragmatic Field-Cap Veteran === */}
        {variant === 2 && (
          <>
            {/* Utility jacket with standing collar & inner cream tee */}
            <path d="M5.5 42c1.6-9.6 7-15.4 14.5-15.4S32.9 32.4 34.5 42H5.5Z" fill="#047857" />
            <path d="M15.6 26.8L20 31.8l4.4-5h-8.8Z" fill="#FEFCE8" />
            <path d="M14.2 27.4L19.4 33v9h1.2v-9l5.2-5.6-1.7-.9-4.1 4.6-4.1-4.6-1.7.9Z" fill="#065F46" />
            <line x1="20" y1="33.2" x2="20" y2="40" stroke="#A7F3D0" strokeOpacity="0.6" strokeWidth="0.9" strokeLinecap="round" />

            {/* Neck & chin shadow */}
            <rect x="17.5" y="22.5" width="5" height="5.2" rx="2.3" fill="#F4CBA8" />
            <path d="M17.6 23.7c1.4 1 3.4 1 4.8 0v1.4c-1.4.8-3.4.8-4.8 0v-1.4Z" fill="#D8A37E" fillOpacity="0.65" />

            {/* Ears */}
            <ellipse cx="12.9" cy="18.1" rx="1.55" ry="2.1" fill="#F4CBA8" />
            <ellipse cx="27.1" cy="18.1" rx="1.55" ry="2.1" fill="#F4CBA8" />

            {/* Face */}
            <circle cx="20" cy="17.6" r="7.15" fill={`url(#${skinGradId})`} />

            {/* Subtle warm cheek blush */}
            <ellipse cx="15.2" cy="19.9" rx="1.65" ry="0.95" fill="#EE8A7A" fillOpacity="0.28" />
            <ellipse cx="24.8" cy="19.9" rx="1.65" ry="0.95" fill="#EE8A7A" fillOpacity="0.28" />

            {/* Short sideburn hair tucked under cap */}
            <path d="M12.9 15.2c.2 1.2.4 2 .8 2.4v-2.4h-.8ZM27.1 15.2c-.2 1.2-.4 2-.8 2.4v-2.4h.8Z" fill="#064E3B" />

            {/* Structured field cap with crown sheen & shaded brim */}
            <path
              d="M12.1 14.8c1-5 4.2-7.2 7.9-7.2 3.7 0 6.9 2.2 7.9 7.2H12.1Z"
              fill="#065F46"
            />
            <path
              d="M14.7 12.6c1.3-2.6 3.2-3.7 5.3-3.7 1.6 0 3 .7 4.1 2"
              stroke="#34D399"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <circle cx="20" cy="7.7" r="1" fill="#047857" />
            {/* Curved visor brim with highlight edge */}
            <path d="M10.8 14.9c3.1-.8 15.3-.8 18.4 0" stroke="#064E3B" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M12.8 14.4c2.8-.5 11.6-.5 14.4 0" stroke="#6EE7B7" strokeOpacity="0.55" strokeWidth="0.7" strokeLinecap="round" />

            {/* Eyebrows, eyes & catchlights */}
            <path d="M15.6 16.4c.8-.25 1.7-.25 2.4 0M22 16.4c.7-.25 1.6-.25 2.4 0" stroke="#064E3B" strokeWidth="0.85" strokeLinecap="round" />
            <circle cx="17.2" cy="18.3" r="1.08" fill="#064E3B" />
            <circle cx="22.8" cy="18.3" r="1.08" fill="#064E3B" />
            <circle cx="16.85" cy="17.95" r="0.36" fill="#FFFFFF" />
            <circle cx="22.45" cy="17.95" r="0.36" fill="#FFFFFF" />

            {/* Nose & pragmatic smile */}
            <path d="M20 19v1.05" stroke="#DDA986" strokeWidth="0.8" strokeLinecap="round" />
            <path d="M17.9 21.6c1.1.78 3.1.78 4.2 0" stroke="#065F46" strokeWidth="1.15" strokeLinecap="round" />
          </>
        )}

        {/* === VARIANT 3: VIOLET — Thoughtful Editorial Veteran === */}
        {variant === 3 && (
          <>
            {/* Back editorial bob contour */}
            <path d="M11.7 17.6c-.4 4.2.5 7.4 2.4 9h11.8c1.9-1.6 2.8-4.8 2.4-9H11.7Z" fill="#3B0764" />

            {/* Sculpted violet shawl-collar turtleneck */}
            <path d="M5.5 42c1.6-9.6 7-15.4 14.5-15.4S32.9 32.4 34.5 42H5.5Z" fill="#6D28D9" />
            <path d="M14.4 26.8c1.6 2.4 9.6 2.4 11.2 0l-.8 3.8c-2.8 1.5-6.8 1.5-9.6 0l-.8-3.8Z" fill="#5B21B6" />
            <path d="M15.4 28.4c2.4 1.3 6.8 1.3 9.2 0" stroke="#C4B5FD" strokeOpacity="0.65" strokeWidth="0.95" strokeLinecap="round" />
            {/* Tiny warm gold collar brooch */}
            <circle cx="23.6" cy="32.2" r="1.15" fill="#FDE68A" stroke="#B45309" strokeWidth="0.5" />

            {/* Neck & chin shadow */}
            <rect x="17.5" y="22.2" width="5" height="5" rx="2.3" fill="#F5CFAF" />
            <path d="M17.6 23.4c1.4 1 3.4 1 4.8 0v1.4c-1.4.8-3.4.8-4.8 0v-1.4Z" fill="#DCA783" fillOpacity="0.65" />

            {/* Ears + subtle gold ear stud */}
            <ellipse cx="12.7" cy="18" rx="1.45" ry="2" fill="#F6D0B1" />
            <ellipse cx="27.3" cy="18" rx="1.45" ry="2" fill="#F6D0B1" />
            <circle cx="12.6" cy="19.6" r="0.65" fill="#F59E0B" />
            <circle cx="27.4" cy="19.6" r="0.65" fill="#F59E0B" />

            {/* Face */}
            <circle cx="20" cy="17.2" r="7.3" fill={`url(#${skinGradId})`} />

            {/* Warm cheek blush */}
            <ellipse cx="15.1" cy="19.6" rx="1.75" ry="1" fill="#F08A7C" fillOpacity="0.32" />
            <ellipse cx="24.9" cy="19.6" rx="1.75" ry="1" fill="#F08A7C" fillOpacity="0.32" />

            {/* Sweeping plum-black editorial hair + gloss arc */}
            <path
              d="M12 18.8c-.4-6.3 3.2-10.4 8-10.4s8.4 4.1 8 10.4c-1.1-3.3-3.4-5.2-8-5.2s-6.9 1.9-8 5.2Z"
              fill="#3B0764"
            />
            <path
              d="M15.3 10.5c2.2-1.1 5.3-1.2 7.6-.1"
              stroke="#A855F7"
              strokeOpacity="0.52"
              strokeWidth="1.15"
              strokeLinecap="round"
            />

            {/* Eyebrows, eyes & catchlights */}
            <path d="M15.5 15.6c.8-.3 1.8-.3 2.5 0M22 15.6c.7-.3 1.7-.3 2.5 0" stroke="#4C1D95" strokeWidth="0.85" strokeLinecap="round" />
            <circle cx="17.2" cy="17.9" r="1.1" fill="#3B0764" />
            <circle cx="22.8" cy="17.9" r="1.1" fill="#3B0764" />
            <circle cx="16.85" cy="17.55" r="0.38" fill="#FFFFFF" />
            <circle cx="22.45" cy="17.55" r="0.38" fill="#FFFFFF" />

            {/* Nose & poised thoughtful expression */}
            <path d="M20 18.7v1.05" stroke="#DFAC8B" strokeWidth="0.8" strokeLinecap="round" />
            <path d="M18.1 21.3c1.1.45 2.7.45 3.8 0" stroke="#6D28D9" strokeWidth="1.15" strokeLinecap="round" />
          </>
        )}
      </g>

      {/* Portrait rim stroke: luminous brand color when speaking, warm gallery white when idle */}
      <circle
        cx="20"
        cy="20"
        r="19.2"
        stroke={speaking ? speakingPalette.ring : "rgba(255,255,255,0.82)"}
        strokeWidth={speaking ? "1.75" : "1.4"}
      />
    </svg>
  );
}
