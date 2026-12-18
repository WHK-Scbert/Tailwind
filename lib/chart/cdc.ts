// CDC Action Zone: two EMAs of the smoothed OHLC4 price split every bar into six zones,
// with a buy signal on the first green bar after a sell, and a sell on the first red bar after a buy.
// Follows the published CDC Action Zone V3 rules (fast EMA 12, slow EMA 26, smoothing 1).
import { ema } from "../indicators";
import type { Candle } from "./types";

export type CdcZone = "green" | "blue" | "lightblue" | "red" | "orange" | "yellow";

export const CDC_ZONE_COLOR: Record<CdcZone, string> = {
  green: "#22c55e",
  blue: "#3b82f6",
  lightblue: "#67e8f9",
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#facc15",
};

export const CDC_ZONE_LABEL: Record<CdcZone, string> = {
  green: "Buy zone",
  blue: "Pre-buy 2",
  lightblue: "Pre-buy 1",
  red: "Sell zone",
  orange: "Pre-sell 2",
  yellow: "Pre-sell 1",
};

export interface CdcResult {
  fast: (number | null)[];
  slow: (number | null)[];
  zone: (CdcZone | null)[];
  signals: { index: number; side: "buy" | "sell" }[];
}

export function cdcActionZone(candles: Candle[], fastLen = 12, slowLen = 26, smooth = 1): CdcResult {
  const src = candles.map((c) => (c.open + c.high + c.low + c.close) / 4);
  const price = smooth > 1 ? ema(src, smooth) : src.slice();
  const valid = price.map((v) => (v === null ? NaN : v));
  // EMAs of the smoothed price, started where it has values.
  const start = valid.findIndex((v) => Number.isFinite(v));
  const pad = <T,>(a: T[]): (T | null)[] => [...new Array(Math.max(0, start)).fill(null), ...a];
  const tail = start < 0 ? [] : (valid.slice(start) as number[]);
  const fast = pad(ema(tail, fastLen));
  const slow = pad(ema(tail, Math.max(slowLen, fastLen + 1)));

  const zone: (CdcZone | null)[] = candles.map((_, i) => {
    const p = valid[i];
    const f = fast[i];
    const s = slow[i];
    if (!Number.isFinite(p) || f === null || s === null) return null;
    if (f > s) return p > f ? "green" : p > s ? "yellow" : "orange";
    if (f < s) return p < f ? "red" : p > s ? "blue" : "lightblue";
    return null;
  });

  const signals: CdcResult["signals"] = [];
  let state: "buy" | "sell" | null = null;
  for (let i = 1; i < zone.length; i++) {
    if (zone[i] === "green" && zone[i - 1] !== "green" && state !== "buy") {
      signals.push({ index: i, side: "buy" });
      state = "buy";
    } else if (zone[i] === "red" && zone[i - 1] !== "red" && state !== "sell") {
      signals.push({ index: i, side: "sell" });
      state = "sell";
    }
  }
  return { fast, slow, zone, signals };
}
