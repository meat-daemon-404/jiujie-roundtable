"use client";

const MONOGRAM_STYLES = [
  {
    box: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
    ring: "ring-[#2563EB]/35",
  },
  {
    box: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
    ring: "ring-[#D97706]/35",
  },
  {
    box: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]",
    ring: "ring-[#059669]/35",
  },
  {
    box: "bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]",
    ring: "ring-[#7C3AED]/35",
  },
] as const;

function extractMonogram(name: string | undefined, fallbackNumber: number): string {
  if (name) {
    const trimmed = name.trim();
    for (const ch of trimmed) {
      if (/[\p{L}\p{N}]/u.test(ch)) {
        return ch.toUpperCase();
      }
    }
  }
  return String(fallbackNumber);
}

/**
 * Editorial Monogram Seal for roundtable veteran seats.
 * Renders a crisp rounded-xl square monogram with subtle semantic wash
 * and hairline border, plus an optional active speaking halo.
 */
export function SeatAvatar({
  index,
  size = 32,
  speaking = false,
  name,
  className = "",
}: {
  index: number;
  size?: number;
  speaking?: boolean;
  name?: string;
  className?: string;
}) {
  const variant = ((index % 4) + 4) % 4;
  const style = MONOGRAM_STYLES[variant];
  const monogram = extractMonogram(name, variant + 1);
  const fontSize = Math.max(11, Math.round(size * 0.44));

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize }}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border font-semibold leading-none tabular-nums select-none transition-shadow duration-200 ${style.box} ${
        speaking ? `ring-2 ring-offset-1 ${style.ring}` : ""
      } ${className}`}
    >
      {monogram}
    </span>
  );
}
