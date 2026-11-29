interface ValoraLogoProps {
  size?: number;
  className?: string;
  title?: string;
  decorative?: boolean;
}

/**
 * Geometric V-constellation mark. It uses `currentColor` for its connective
 * lines and backing, so it stays legible on both Dark (#0B0D12) and Paper
 * (#F7F5F0) surfaces while the four stream accents remain exact brand colors.
 */
export function ValoraLogo({
  size = 32,
  className = '',
  title = 'VALORA logo',
  decorative = false,
}: ValoraLogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : title}
      className={`shrink-0 ${className}`.trim()}
    >
      {!decorative && <title>{title}</title>}

      <rect x="2" y="2" width="60" height="60" rx="16" fill="currentColor" fillOpacity="0.06" />

      <path
        d="M12 14L24 42L32 53M52 14L40 42L32 53"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 42H40"
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="2"
        strokeLinecap="round"
      />

      <circle cx="12" cy="14" r="5" fill="#A78BFA" />
      <circle cx="24" cy="42" r="5" fill="#FBBF24" />
      <circle cx="40" cy="42" r="5" fill="#34D399" />
      <circle cx="52" cy="14" r="5" fill="#38BDF8" />
      <circle cx="32" cy="53" r="4" fill="currentColor" fillOpacity="0.92" />
    </svg>
  );
}
