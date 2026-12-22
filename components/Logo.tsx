/** Tailwind mark: a rising arrow carried by wind streaks, on a gradient tile. Same drawing as app/icon.svg. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="logo-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c6cff" />
          <stop offset="0.5" stopColor="#4f8dff" />
          <stop offset="1" stopColor="#1fd6b4" />
        </linearGradient>
        <linearGradient id="logo-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#logo-tile)" />
      <rect width="64" height="64" rx="16" fill="url(#logo-shine)" />
      <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 27h15M11 37h10M11 47h5" strokeWidth="4.5" opacity="0.6" />
        <path d="M22 50C33 47 42 37 49 19" strokeWidth="6" />
        <path d="M36 19.5 50 16l3.5 14" strokeWidth="6" />
      </g>
    </svg>
  );
}
