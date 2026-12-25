/** Tailwind mark: a block T followed by three leaning bars that rise, in one flat colour (the text colour). Same drawing as app/icon.svg. */
export function Logo({ size = 28 }: { size?: number }) {
  const h = Math.round(size * 0.72);
  return (
    <svg className="logo-mark" width={(h * 66) / 36} height={h} viewBox="0 0 66 36" fill="currentColor" aria-hidden>
      <path d="M0 4h24v9h-7v19H8V13H0z" />
      <path className="logo-bar" d="M27 32h7l6-15h-7z" />
      <path className="logo-bar" d="M37 32h7l8.4-21h-7z" />
      <path className="logo-bar" d="M47 32h7L65.2 4h-7z" />
    </svg>
  );
}
