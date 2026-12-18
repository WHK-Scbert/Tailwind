// Indicators added to the chart's study list: Supertrend, Ichimoku, rolling VWAP, Stochastic,
// Parabolic SAR, WaveTrend and True Strength Index. Pure: no server imports.
// Every series is aligned with the candles; positions without enough history hold null.
import { atr, ema, sma, type Series } from "../indicators";

interface Bar {
  high: number;
  low: number;
  close: number;
  volume: number;
}

const blank = (n: number): Series => new Array(n).fill(null);

/** EMA (or SMA) of a series that may start with nulls. */
function smooth(values: Series, period: number, kind: "ema" | "sma" = "ema"): Series {
  const out = blank(values.length);
  const start = values.findIndex((v) => v !== null);
  if (start < 0) return out;
  const tail = values.slice(start).map((v) => v ?? 0);
  const r = kind === "ema" ? ema(tail, period) : sma(tail, period);
  for (let i = 0; i < r.length; i++) out[start + i] = r[i];
  return out;
}

const highest = (bars: Bar[], i: number, n: number) => {
  let m = -Infinity;
  for (let j = i - n + 1; j <= i; j++) m = Math.max(m, bars[j].high);
  return m;
};
const lowest = (bars: Bar[], i: number, n: number) => {
  let m = Infinity;
  for (let j = i - n + 1; j <= i; j++) m = Math.min(m, bars[j].low);
  return m;
};

export interface SupertrendResult {
  line: Series;
  /** true while the trend is up (line under price). */
  up: (boolean | null)[];
}

/** Supertrend: a trailing line an ATR multiple away from the bar midpoint, flipping side when price closes through it. */
export function supertrend(bars: Bar[], period = 10, mult = 3): SupertrendResult {
  const n = bars.length;
  const line = blank(n);
  const up: (boolean | null)[] = new Array(n).fill(null);
  const a = atr(bars, period);
  let upper = 0;
  let lower = 0;
  let isUp = true;
  let started = false;
  for (let i = 0; i < n; i++) {
    const r = a[i];
    if (r === null) continue;
    const mid = (bars[i].high + bars[i].low) / 2;
    const bu = mid + mult * r;
    const bl = mid - mult * r;
    if (!started) {
      upper = bu;
      lower = bl;
      isUp = bars[i].close >= mid;
      started = true;
    } else {
      const prevClose = bars[i - 1].close;
      upper = bu < upper || prevClose > upper ? bu : upper;
      lower = bl > lower || prevClose < lower ? bl : lower;
      if (isUp && bars[i].close < lower) isUp = false;
      else if (!isUp && bars[i].close > upper) isUp = true;
    }
    line[i] = isUp ? lower : upper;
    up[i] = isUp;
  }
  return { line, up };
}

export interface IchimokuResult {
  tenkan: Series;
  kijun: Series;
  /** Leading spans, already moved forward by `shift` bars. Values that would land past the last bar are dropped. */
  spanA: Series;
  spanB: Series;
  /** Close moved back by `shift` bars. */
  chikou: Series;
}

export function ichimoku(bars: Bar[], conversion = 9, base = 26, spanLength = 52, shift = 26): IchimokuResult {
  const n = bars.length;
  const mid = (len: number): Series => bars.map((_, i) => (i >= len - 1 ? (highest(bars, i, len) + lowest(bars, i, len)) / 2 : null));
  const tenkan = mid(conversion);
  const kijun = mid(base);
  const b = mid(spanLength);
  const spanA = blank(n);
  const spanB = blank(n);
  const chikou = blank(n);
  for (let i = 0; i < n; i++) {
    const src = i - shift;
    if (src >= 0) {
      const t = tenkan[src];
      const k = kijun[src];
      if (t !== null && k !== null) spanA[i] = (t + k) / 2;
      spanB[i] = b[src];
    }
    if (i + shift < n) chikou[i] = bars[i + shift].close;
  }
  return { tenkan, kijun, spanA, spanB, chikou };
}

/** Volume-weighted average price over the last `period` bars, using each bar's typical price. */
export function rollingVwap(bars: Bar[], period = 20): Series {
  const out = blank(bars.length);
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < bars.length; i++) {
    const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
    pv += tp * bars[i].volume;
    vol += bars[i].volume;
    if (i >= period) {
      const o = bars[i - period];
      pv -= ((o.high + o.low + o.close) / 3) * o.volume;
      vol -= o.volume;
    }
    if (i >= period - 1 && vol > 0) out[i] = pv / vol;
  }
  return out;
}

/** Slow stochastic: where the close sits in the last `period` bars' range (0 to 100), smoothed, with a signal line. */
export function stochastic(bars: Bar[], period = 14, smoothK = 3, smoothD = 3): { k: Series; d: Series } {
  const raw: Series = bars.map((bar, i) => {
    if (i < period - 1) return null;
    const hi = highest(bars, i, period);
    const lo = lowest(bars, i, period);
    return hi === lo ? 50 : ((bar.close - lo) / (hi - lo)) * 100;
  });
  const k = smooth(raw, smoothK, "sma");
  return { k, d: smooth(k, smoothD, "sma") };
}

/** Parabolic SAR (Wilder). `up[i]` is true while the dots sit under price. */
export function parabolicSar(bars: Bar[], step = 0.02, max = 0.2): { sar: Series; up: (boolean | null)[] } {
  const n = bars.length;
  const sar = blank(n);
  const up: (boolean | null)[] = new Array(n).fill(null);
  if (n < 2) return { sar, up };
  let isUp = bars[1].close >= bars[0].close;
  let ep = isUp ? Math.max(bars[0].high, bars[1].high) : Math.min(bars[0].low, bars[1].low);
  let value = isUp ? Math.min(bars[0].low, bars[1].low) : Math.max(bars[0].high, bars[1].high);
  let af = step;
  sar[1] = value;
  up[1] = isUp;
  for (let i = 2; i < n; i++) {
    value += af * (ep - value);
    if (isUp) {
      value = Math.min(value, bars[i - 1].low, bars[i - 2].low);
      if (bars[i].low < value) {
        isUp = false;
        value = ep;
        ep = bars[i].low;
        af = step;
      } else if (bars[i].high > ep) {
        ep = bars[i].high;
        af = Math.min(max, af + step);
      }
    } else {
      value = Math.max(value, bars[i - 1].high, bars[i - 2].high);
      if (bars[i].high > value) {
        isUp = true;
        value = ep;
        ep = bars[i].high;
        af = step;
      } else if (bars[i].low < ep) {
        ep = bars[i].low;
        af = Math.min(max, af + step);
      }
    }
    sar[i] = value;
    up[i] = isUp;
  }
  return { sar, up };
}

/** WaveTrend oscillator: how far the typical price is from its average, in units of its usual distance, smoothed. */
export function waveTrend(bars: Bar[], channel = 10, average = 21, signal = 4): { wt1: Series; wt2: Series } {
  const ap = bars.map((b) => (b.high + b.low + b.close) / 3);
  const esa = ema(ap, channel);
  const dist: Series = ap.map((v, i) => (esa[i] === null ? null : Math.abs(v - esa[i]!)));
  const d = smooth(dist, channel);
  const ci: Series = ap.map((v, i) => (esa[i] === null || d[i] === null ? null : d[i] === 0 ? 0 : (v - esa[i]!) / (0.015 * d[i]!)));
  const wt1 = smooth(ci, average);
  return { wt1, wt2: smooth(wt1, signal, "sma") };
}

/** True Strength Index: twice-smoothed price change over twice-smoothed absolute change, from -100 to 100. */
export function tsi(closes: number[], long = 25, short = 13, signal = 13): { tsi: Series; signal: Series } {
  const change: Series = closes.map((c, i) => (i === 0 ? null : c - closes[i - 1]));
  const abs: Series = change.map((v) => (v === null ? null : Math.abs(v)));
  const num = smooth(smooth(change, long), short);
  const den = smooth(smooth(abs, long), short);
  const line: Series = num.map((v, i) => (v === null || den[i] === null ? null : den[i] === 0 ? 0 : (100 * v) / den[i]!));
  return { tsi: line, signal: smooth(line, signal) };
}
