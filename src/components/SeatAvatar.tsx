"use client";

const MONOGRAM_STYLES = [
  {
    box: "bg-[#0066FF]/[0.08] text-[#0066FF] border-[#0066FF]/25",
    ring: "ring-[#0066FF]/30",
  },
  {
    box: "bg-[#FFF7E6] text-[#D46B08] border-[#FFD591]",
    ring: "ring-[#FA8C16]/30",
  },
  {
    box: "bg-[#E6F7F0] text-[#00875A] border-[#95DEBD]",
    ring: "ring-[#00A870]/30",
  },
  {
    box: "bg-[#F3EEFF] text-[#6B21A8] border-[#D8B4FE]",
    ring: "ring-[#7C3AED]/30",
  },
] as const;

function extractMonogram(name: string | undefined, fallbackNumber: number): string {
  if (name) {
    const trimmed = name.trim();
    const cjkChar = trimmed.match(/[\u4e00-\u9fff]/)?.[0];
    if (cjkChar) {
      return cjkChar;
    }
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
 * Renders a crisp rounded-md square monogram tuned for Zhihu native UI,
 * with subtle semantic tint, hairline border, and active speaking ring.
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
      className={`inline-flex shrink-0 items-center justify-center rounded-md border font-semibold leading-none tabular-nums select-none transition-shadow duration-200 ${style.box} ${
        speaking ? `ring-2 ring-offset-1 ${style.ring}` : ""
      } ${className}`}
    >
      {monogram}
    </span>
  );
}
