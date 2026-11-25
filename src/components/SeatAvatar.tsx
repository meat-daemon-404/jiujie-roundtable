"use client";

/**
 * 4 bespoke warm editorial SVG portraits for roundtable veteran seats.
 */
export function SeatAvatar({
  index,
  size = 32,
}: {
  index: number;
  size?: number;
}) {
  const variant = ((index % 4) + 4) % 4;

  if (variant === 0) {
    // Cobalt: Glasses senior mentor
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="20" cy="20" r="20" fill="#DBEAFE" />
        <path d="M8 36c1.5-6.5 6-10 12-10s10.5 3.5 12 10" fill="#1D4ED8" />
        <circle cx="20" cy="17" r="7.5" fill="#FDE6D2" />
        <path d="M12.5 15.5c.8-5 4.2-7 7.5-7 4 0 7 2.5 7.5 7-2.2-1.5-4.8-2-7.5-2s-5.3.5-7.5 2Z" fill="#1E293B" />
        <rect x="14.2" y="16.2" width="4.8" height="3.2" rx="1.2" stroke="#1E3A8A" strokeWidth="1.2" fill="#EFF6FF" fillOpacity="0.6" />
        <rect x="21" y="16.2" width="4.8" height="3.2" rx="1.2" stroke="#1E3A8A" strokeWidth="1.2" fill="#EFF6FF" fillOpacity="0.6" />
        <path d="M19 17.8h2" stroke="#1E3A8A" strokeWidth="1.2" />
      </svg>
    );
  }

  if (variant === 1) {
    // Amber: Candid reviewer with warm scarf
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="20" cy="20" r="20" fill="#FEF3C7" />
        <path d="M8 36c1.5-6.5 6-10 12-10s10.5 3.5 12 10" fill="#B45309" />
        <path d="M14 26.5c2 1.8 10 1.8 12 0l-1 4.5H15l-1-4.5Z" fill="#F59E0B" />
        <circle cx="20" cy="17" r="7.5" fill="#FDE6D2" />
        <path d="M12 18c0-6.2 3.5-9.5 8-9.5s8 3.3 8 9.5c-1.5-2.6-3.5-4.2-8-4.2S13.5 15.4 12 18Z" fill="#451A03" />
        <circle cx="17.2" cy="17.8" r="1.1" fill="#451A03" />
        <circle cx="22.8" cy="17.8" r="1.1" fill="#451A03" />
        <path d="M17.8 21.2c1.2.8 3.2.8 4.4 0" stroke="#9A3412" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 2) {
    // Emerald: Practical builder with cap/casual collar
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="20" cy="20" r="20" fill="#D1FAE5" />
        <path d="M8 36c1.5-6.5 6-10 12-10s10.5 3.5 12 10" fill="#047857" />
        <circle cx="20" cy="17.5" r="7.2" fill="#FCE2CC" />
        <path d="M12.2 14.5c1-4.8 4.2-6.8 7.8-6.8 3.6 0 6.8 2 7.8 6.8H12.2Z" fill="#065F46" />
        <path d="M11 14.5h18" stroke="#064E3B" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="17.2" cy="18.2" r="1.1" fill="#064E3B" />
        <circle cx="22.8" cy="18.2" r="1.1" fill="#064E3B" />
        <path d="M18 21.5c1 .7 3 .7 4 0" stroke="#065F46" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }

  // Violet: Calm strategist
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="20" cy="20" r="20" fill="#EDE9FE" />
      <path d="M8 36c1.5-6.5 6-10 12-10s10.5 3.5 12 10" fill="#6D28D9" />
      <circle cx="20" cy="17.2" r="7.4" fill="#FDE6D2" />
      <path d="M12.2 18.8c-.4-6.2 3.2-10.3 7.8-10.3 4.6 0 8.2 4.1 7.8 10.3-1-3.2-3.3-5.2-7.8-5.2s-6.8 2-7.8 5.2Z" fill="#3B0764" />
      <circle cx="17.2" cy="18" r="1.1" fill="#3B0764" />
      <circle cx="22.8" cy="18" r="1.1" fill="#3B0764" />
      <path d="M18.2 21.4h3.6" stroke="#6D28D9" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
