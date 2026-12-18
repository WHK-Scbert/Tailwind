// Dip Finder: how far each stock sits below its recent highs and long-term trend.
// Pure, computed from daily candles already stored. Shared with the client.
import { rsi, sma } from "./indicators";

export interface TrendRead {
  price: number;
  high52w: number;
  low52w: number;
  /** Percent below the 52-week high: 0 at the high, -25 means 25% under it. */
  offHighPct: number;
  /** Percent above (+) or below (-) the 200-day average. Null with under 200 days of history. */
  vs200Pct: number | null;
  vs50Pct: number | null;
  rsi14: number | null;
  change1mPct: number | null;
  /** Where the price sits between the 52-week low (0) and high (100). */
  rangePos: number;
}

export function trendRead(candles: { high: number; low: number; close: number }[]): TrendRead | null {
  if (candles.length < 20) return null;
  const year = candles.slice(-252);
  const closes = candles.map((c) => c.close);
  const price = closes[closes.length - 1];
  const high52w = Math.max(...year.map((c) => c.high));
  const low52w = Math.min(...year.map((c) => c.low));
  const last = (a: (number | null)[]) => a[a.length - 1] ?? null;
  const pct = (base: number | null) => (base ? (price / base - 1) * 100 : null);
  const monthAgo = closes.length > 21 ? closes[closes.length - 22] : null;
  return {
    price,
    high52w,
    low52w,
    offHighPct: (price / high52w - 1) * 100,
    vs200Pct: pct(last(sma(closes, 200))),
    vs50Pct: pct(last(sma(closes, 50))),
    rsi14: last(rsi(closes, 14)),
    change1mPct: pct(monthAgo),
    rangePos: high52w > low52w ? ((price - low52w) / (high52w - low52w)) * 100 : 50,
  };
}

export type DipLevel = "deep" | "dip" | "pullback" | "none";

/** How far off the high counts as a dip. Thresholds are simple round numbers, not advice. */
export function dipLevel(t: TrendRead): DipLevel {
  if (t.offHighPct <= -30) return "deep";
  if (t.offHighPct <= -15) return "dip";
  if (t.offHighPct <= -7) return "pullback";
  return "none";
}

export const DIP_LABEL: Record<DipLevel, string> = {
  deep: "Deep dip",
  dip: "Dip",
  pullback: "Pullback",
  none: "Near high",
};
