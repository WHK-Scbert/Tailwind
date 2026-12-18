// Shared chart types. Pure (no server imports): used by client components, the API route and tests.

export interface Candle {
  /** Trading day, YYYY-MM-DD. For weekly and monthly bars, the first trading day of the period. */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export const TIMEFRAMES = ["D", "W", "M"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const TIMEFRAME_LABEL: Record<Timeframe, string> = { D: "Daily", W: "Weekly", M: "Monthly" };

/** A point anchored to a bar and a price, so drawings survive zooming and timeframe changes. */
export interface Anchor {
  date: string;
  price: number;
}

export const DRAWING_TYPES = ["hline", "hray", "vline", "trend", "ray", "extended", "rect", "fib", "measure", "vprofile", "text"] as const;
export type DrawingType = (typeof DRAWING_TYPES)[number];

export interface Drawing {
  id: string;
  type: DrawingType;
  /** One anchor for hline, hray, vline and text; two for everything else. */
  points: Anchor[];
  color: string;
  width: 1 | 2 | 3 | 4;
  dashed?: boolean;
  text?: string;
  /** "ai": a level plotted from an AI analysis, replaced together. "tm": a Time Machine plan line, never saved. */
  source?: "ai" | "tm";
}

/** Anchors each drawing type needs before it is complete. */
export const POINTS_NEEDED: Record<DrawingType, 1 | 2> = {
  hline: 1,
  hray: 1,
  vline: 1,
  text: 1,
  trend: 2,
  ray: 2,
  extended: 2,
  rect: 2,
  fib: 2,
  measure: 2,
  vprofile: 2,
};

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618] as const;

/** Price of a Fibonacci retracement level. Level 0 sits on the second anchor, level 1 on the first, as traders draw it. */
export function fibPrice(p1: number, p2: number, level: number) {
  return p2 + (p1 - p2) * level;
}
