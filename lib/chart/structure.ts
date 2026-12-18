// Market structure: swing highs and lows, Break of Structure (BOS) and Change of Character (CHoCH).
//
// A swing high is a bar whose high is the highest of the `length` bars on each side (a swing low
// mirrors that). It is only known `length` bars later, so nothing here looks into the future.
// When a bar closes beyond the most recent unbroken swing:
//   - in the direction of the current trend, that is a BOS (the trend continues);
//   - against the current trend, that is a CHoCH (the first sign of a reversal), and the trend flips.
import type { Candle } from "./types";

export type SwingLabel = "HH" | "LH" | "HL" | "LL";
export interface Swing {
  index: number;
  date: string;
  price: number;
  kind: "high" | "low";
  /** Compared with the previous swing of the same kind. Missing on the first one. */
  label?: SwingLabel;
}

export interface StructureEvent {
  type: "BOS" | "CHoCH";
  direction: "bullish" | "bearish";
  /** Price of the swing that was broken. */
  level: number;
  swingIndex: number;
  swingDate: string;
  /** Bar whose close broke the level. */
  breakIndex: number;
  breakDate: string;
}

export interface MarketStructure {
  swings: Swing[];
  events: StructureEvent[];
  trend: "bullish" | "bearish" | null;
  /** Most recent swings that price has not closed beyond yet: the levels the next BOS or CHoCH would break. */
  openHigh: Swing | null;
  openLow: Swing | null;
}

export function marketStructure(candles: Candle[], length = 5): MarketStructure {
  const n = candles.length;
  const L = Math.max(1, Math.floor(length));
  const swings: Swing[] = [];
  const events: StructureEvent[] = [];
  let trend: MarketStructure["trend"] = null;
  let lastHigh: Swing | null = null;
  let lastLow: Swing | null = null;
  let openHigh: Swing | null = null;
  let openLow: Swing | null = null;

  const isPivot = (i: number, kind: "high" | "low") => {
    if (i < L || i + L >= n) return false;
    const v = kind === "high" ? candles[i].high : candles[i].low;
    for (let j = i - L; j <= i + L; j++) {
      if (j === i) continue;
      const o = kind === "high" ? candles[j].high : candles[j].low;
      // Ties: the earliest bar of a flat top or bottom is the pivot.
      if (kind === "high" ? (j < i ? o >= v : o > v) : j < i ? o <= v : o < v) return false;
    }
    return true;
  };

  for (let j = 0; j < n; j++) {
    const p = j - L;
    if (p >= 0) {
      if (isPivot(p, "high")) {
        const s: Swing = { index: p, date: candles[p].date, price: candles[p].high, kind: "high" };
        if (lastHigh) s.label = s.price > lastHigh.price ? "HH" : "LH";
        swings.push(s);
        lastHigh = s;
        openHigh = s;
      }
      if (isPivot(p, "low")) {
        const s: Swing = { index: p, date: candles[p].date, price: candles[p].low, kind: "low" };
        if (lastLow) s.label = s.price < lastLow.price ? "LL" : "HL";
        swings.push(s);
        lastLow = s;
        openLow = s;
      }
    }
    const close = candles[j].close;
    if (openHigh && close > openHigh.price) {
      events.push({ type: trend === "bearish" ? "CHoCH" : "BOS", direction: "bullish", level: openHigh.price, swingIndex: openHigh.index, swingDate: openHigh.date, breakIndex: j, breakDate: candles[j].date });
      trend = "bullish";
      openHigh = null;
    } else if (openLow && close < openLow.price) {
      events.push({ type: trend === "bullish" ? "CHoCH" : "BOS", direction: "bearish", level: openLow.price, swingIndex: openLow.index, swingDate: openLow.date, breakIndex: j, breakDate: candles[j].date });
      trend = "bearish";
      openLow = null;
    }
  }
  swings.sort((a, b) => a.index - b.index);
  return { swings, events, trend, openHigh, openLow };
}
