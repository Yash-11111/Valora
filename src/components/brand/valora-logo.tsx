type ValoraLogoVariant = 'wordmark' | 'mark';

interface ValoraLogoProps {
  size?: number;
  className?: string;
  title?: string;
  decorative?: boolean;
  variant?: ValoraLogoVariant;
}

interface WordmarkGlyph {
  x: number;
  paths: { d: string; evenOdd?: boolean }[];
}

const WORDMARK_HEIGHT = 64;
const WORDMARK_WIDTH = 336;

/**
 * The wordmark is drawn as filled geometry rather than text so the wide-stance
 * V, crossbarless chevron A's, and generous tracking stay identical regardless
 * of which display font is available. Glyphs are authored in a 40 x 44 box and
 * translated across the 336 x 64 canvas.
 */
const WORDMARK_GLYPHS: WordmarkGlyph[] = [
  { x: 12, paths: [{ d: 'M0 10H8L20 46L32 10H40L20 54Z' }] },
  { x: 66, paths: [{ d: 'M20 10L40 54H32L20 22L8 54H0Z' }] },
  { x: 120, paths: [{ d: 'M0 10H8V46H40V54H0Z' }] },
  {
    x: 174,
    paths: [
      {
        d: 'M8 10H32L40 18V46L32 54H8L0 46V18Z M12 18H28L32 22V42L28 46H12L8 42V22Z',
        evenOdd: true,
      },
    ],
  },
  {
    x: 228,
    paths: [
      {
        d: 'M0 10H8V54H0Z M8 10H28L40 18V30L28 38H8Z M16 18H26L32 23V27L26 30H16Z',
        evenOdd: true,
      },
      { d: 'M22 30H30L40 54H32Z' },
    ],
  },
  { x: 282, paths: [{ d: 'M20 10L40 54H32L20 22L8 54H0Z' }] },
];

/**
 * Renders the exact VALORA wordmark by default. The original geometric
 * V-constellation mark remains available as `variant="mark"` for compact
 * surfaces, and both variants use `currentColor` so they stay legible on Dark
 * (#0B0D12) and Paper (#F7F5F0) surfaces.
 */
export function ValoraLogo({
  size = 32,
  className = '',
  title = 'VALORA wordmark',
  decorative = false,
  variant = 'wordmark',
}: ValoraLogoProps) {
  const isWordmark = variant === 'wordmark';
  const width = isWordmark ? (size * WORDMARK_WIDTH) / WORDMARK_HEIGHT : size;

  return (
    <svg
      viewBox={isWordmark ? `0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}` : '0 0 64 64'}
      width={width}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : title}
      className={`shrink-0 ${className}`.trim()}
    >
      {!decorative && <title>{title}</title>}

      {isWordmark ? (
        <g fill="currentColor">
          {WORDMARK_GLYPHS.map((glyph) => (
            <g key={glyph.x} transform={`translate(${glyph.x} 0)`}>
              {glyph.paths.map((path, index) => (
                <path
                  key={index}
                  d={path.d}
                  fillRule={path.evenOdd ? 'evenodd' : undefined}
                />
              ))}
            </g>
          ))}
        </g>
      ) : (
        <>
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="16"
            fill="currentColor"
            fillOpacity="0.06"
          />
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
        </>
      )}
    </svg>
  );
}
