// Small line icons for the chart toolbars. Drawn for this app; 20x20, stroke follows the text colour.
import type { ReactNode } from "react";

const dot = (cx: number, cy: number) => <circle cx={cx} cy={cy} r="1.6" fill="currentColor" stroke="none" />;

const PATHS = {
  cursor: <path d="M5 3l10 6.5-4.3 1.2L8.4 15 5 3z" />,
  trend: (
    <>
      <path d="M4.5 15.5l11-11" />
      {dot(4.5, 15.5)}
      {dot(15.5, 4.5)}
    </>
  ),
  ray: (
    <>
      <path d="M5 14L18 6" />
      {dot(5, 14)}
      {dot(10.5, 10.6)}
    </>
  ),
  extended: (
    <>
      <path d="M2 16L18 4" />
      {dot(7, 12.3)}
      {dot(13, 7.7)}
    </>
  ),
  hline: (
    <>
      <path d="M2 10h16" />
      {dot(10, 10)}
    </>
  ),
  hray: (
    <>
      <path d="M6 10h12" />
      {dot(6, 10)}
    </>
  ),
  vline: (
    <>
      <path d="M10 2v16" />
      {dot(10, 10)}
    </>
  ),
  rect: <rect x="3.5" y="5.5" width="13" height="9" rx="1" />,
  fib: <path d="M3 4h14M3 8h14M3 11h14M3 16h14" />,
  measure: <path d="M4 16L16 4M4 16v-4M4 16h4M16 4v4M16 4h-4" />,
  vprofile: <path d="M4 3v14M4 5h6M4 8h11M4 11h8M4 14h4" />,
  text: <path d="M5 5h10M10 5v11M8 16h4" />,
  magnet: <path d="M5 4v6a5 5 0 0010 0V4M5 7h3M12 7h3M8 4v6a2 2 0 004 0V4" />,
  eye: (
    <>
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
      <circle cx="10" cy="10" r="2.2" />
    </>
  ),
  eyeOff: <path d="M3 3l14 14M8.2 5a8 8 0 011.8-.5c5 0 8 5.5 8 5.5a13 13 0 01-2.6 3.2M12.9 14.9A7.6 7.6 0 0110 15.5C5 15.5 2 10 2 10a13 13 0 013.4-3.9" />,
  trash: <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.5 9v4.5M11.5 9v4.5" />,
  undo: <path d="M7 5L3.5 8.5 7 12M4 8.5h7.5a4.5 4.5 0 010 9H9" />,
  redo: <path d="M13 5l3.5 3.5L13 12M16 8.5H8.500a4.5 4.5 0 000 9H11" />,
  camera: (
    <>
      <path d="M3 7h3l1.2-2h5.6L14 7h3v9H3V7z" />
      <circle cx="10" cy="11.2" r="2.6" />
    </>
  ),
  expand: <path d="M4 8V4h4M16 8V4h-4M4 12v4h4M16 12v4h-4" />,
  collapse: <path d="M8 4v4H4M12 4v4h4M8 16v-4H4M12 16v-4h4" />,
  spark: <path d="M10 2.5l1.7 4.6 4.8 1.7-4.8 1.7L10 15l-1.7-4.500L3.5 8.8l4.8-1.700L10 2.5zM15.5 13.500l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.700z" />,
  close: <path d="M5 5l10 10M15 5L5 15" />,
  gear: (
    <>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2.200M10 15.300v2.200M2.5 10h2.200M15.3 10h2.200M4.7 4.700l1.6 1.600M13.7 13.700l1.6 1.600M4.7 15.300l1.6-1.600M13.7 6.300l1.6-1.6" />
    </>
  ),
  indicators: <path d="M3 15l4-5 3 3 4-7 3 4M3 17.500h14" />,
  chevron: <path d="M6 8l4 4 4-4" />,
  search: (
    <>
      <circle cx="8.5" cy="8.5" r="5" />
      <path d="M12.3 12.3L17 17" />
    </>
  ),
  list: <path d="M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01" />,
  back: <path d="M12 4l-6 6 6 6" />,
  clock: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M10.5 6.8v3.9l2.6 1.6M2.5 5.5L4 7l1.6-1.4M4 7a7.6 7.6 0 012-3" />
    </>
  ),
  open: <path d="M11 3h6v6M17 3l-8 8M14 12v4.5H3.5V6H8" />,
  pitchfork: <path d="M3 16l4-4M7 12l9-9M5 8l9-5M9 16l8-6M5 8l4 8" />,
  pattern: <path d="M2.5 14l4-8 3.5 6 3.5-8 4 10" />,
  predict: <path d="M3.5 4.5h13v11h-13zM3.5 11h13M10 9V6.5M8.5 8L10 6.5 11.5 8" />,
  brush: <path d="M4 16c2 0 3-1 3-3l7-8 2 2-8 7c-2 0-2 1-4 2zM13 6l2 2" />,
  code: <path d="M7 6l-4 4 4 4M13 6l4 4-4 4M11 4.5l-2 11" />,
  backtest: <path d="M3 16.5h14M3.5 13.5l3.5-4 3 2.5 5.5-6.5M12.5 5.5h3v3" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}

/** Square icon button used across the chart toolbars. Pressed state follows aria-pressed. */
export const ICON_BTN =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg2 hover:bg-raised hover:text-fg aria-pressed:bg-raised aria-pressed:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
/** Compact text button for the top and bottom bars. */
export const BAR_BTN =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-fg2 hover:bg-raised hover:text-fg aria-pressed:bg-raised aria-pressed:text-accent disabled:cursor-not-allowed disabled:opacity-40";
