// Builds weekly and monthly bars from daily candles.
import type { Candle, Timeframe } from "./types";

/** Monday (UTC) of the week a YYYY-MM-DD date falls in. */
function weekKey(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

export function aggregateCandles(daily: Candle[], timeframe: Timeframe): Candle[] {
  if (timeframe === "D") return daily;
  const key = timeframe === "W" ? weekKey : (d: string) => d.slice(0, 7);
  const out: Candle[] = [];
  let current = "";
  for (const c of daily) {
    const k = key(c.date);
    const last = out[out.length - 1];
    if (k !== current || !last) {
      current = k;
      out.push({ ...c });
    } else {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    }
  }
  return out;
}

/** Heikin-Ashi candles: smoothed bars that make trends easier to read. Volume and dates are unchanged. */
export function heikinAshi(candles: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const close = (c.open + c.high + c.low + c.close) / 4;
    const open = i === 0 ? (c.open + c.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({ date: c.date, open, close, high: Math.max(c.high, open, close), low: Math.min(c.low, open, close), volume: c.volume });
  }
  return out;
}

/** Index of the last bar dated on or before `date` (0 if the date is before the first bar). */
export function indexOfDate(candles: { date: string }[], date: string): number {
  let lo = 0;
  let hi = candles.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].date <= date) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Position of an anchor on the bar axis: its bar's index plus its shift. May lie past the last bar. */
export function anchorPos(candles: { date: string }[], a: { date: string; shift?: number }): number {
  return indexOfDate(candles, a.date) + (a.shift ?? 0);
}

/** The anchor for a position on the bar axis. Positions past the last bar keep the last bar's date and a shift. */
export function anchorFromPos(candles: { date: string }[], pos: number, price: number): { date: string; price: number; shift?: number } {
  const n = candles.length;
  const at = Math.max(0, pos);
  const base = Math.min(n - 1, Math.floor(at + 1e-9));
  const shift = Math.round((at - base) * 1000) / 1000;
  return shift ? { date: candles[base].date, price, shift } : { date: candles[base].date, price };
}
