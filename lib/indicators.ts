// Technical indicators computed from daily closes (spec 4.5).
// Every function returns an array aligned with its input; positions without
// enough history hold null.

export type Series = (number | null)[];

export function sma(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** EMA seeded with the SMA of the first `period` values, alpha = 2 / (period + 1). */
export function ema(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += values[i];
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** EMA over a series that may start with nulls (used for the MACD signal line). */
function emaOfSeries(values: Series, period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  const start = values.findIndex((v) => v !== null);
  if (start < 0) return out;
  const tail = values.slice(start) as number[];
  const e = ema(tail, period);
  for (let i = 0; i < e.length; i++) out[start + i] = e[i];
  return out;
}

/** Wilder's RSI. First average is a simple mean of the first `period` changes. */
export function rsi(closes: number[], period = 14): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = toRsi(avgGain, avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = toRsi(avgGain, avgLoss);
  }
  return out;
}

function toRsi(avgGain: number, avgLoss: number) {
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export interface MacdResult {
  macd: Series;
  signal: Series;
  histogram: Series;
}

export function macd(closes: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line: Series = closes.map((_, i) => (f[i] !== null && s[i] !== null ? (f[i] as number) - (s[i] as number) : null));
  const signal = emaOfSeries(line, signalPeriod);
  const histogram: Series = line.map((v, i) => (v !== null && signal[i] !== null ? v - (signal[i] as number) : null));
  return { macd: line, signal, histogram };
}

export interface BollingerResult {
  middle: Series;
  upper: Series;
  lower: Series;
}

/** Bollinger Bands with population standard deviation. */
export function bollinger(closes: number[], period = 20, mult = 2): BollingerResult {
  const middle = sma(closes, period);
  const upper: Series = new Array(closes.length).fill(null);
  const lower: Series = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const m = middle[i] as number;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (closes[j] - m) ** 2;
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { middle, upper, lower };
}

export function last(series: Series): number | null {
  for (let i = series.length - 1; i >= 0; i--) if (series[i] !== null) return series[i];
  return null;
}

/** Simple swing-based support and resistance: recent pivot lows/highs near price. */
export function supportResistance(
  candles: { high: number; low: number; close: number }[],
  lookback = 120,
  window = 5,
): { support: number[]; resistance: number[] } {
  const c = candles.slice(-lookback);
  if (c.length === 0) return { support: [], resistance: [] };
  const price = c[c.length - 1].close;
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = window; i < c.length - window; i++) {
    const seg = c.slice(i - window, i + window + 1);
    if (seg.every((x) => x.high <= c[i].high)) highs.push(c[i].high);
    if (seg.every((x) => x.low >= c[i].low)) lows.push(c[i].low);
  }
  const support = [...new Set(lows.filter((l) => l < price).map((v) => round2(v)))].sort((a, b) => b - a).slice(0, 3);
  const resistance = [...new Set(highs.filter((h) => h > price).map((v) => round2(v)))].sort((a, b) => a - b).slice(0, 3);
  return { support, resistance };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Rolling population standard deviation of the last `period` values. */
export function stdDev(values: number[], period = 20): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period <= 1) return out;
  const mean = sma(values, period);
  for (let i = period - 1; i < values.length; i++) {
    const m = mean[i] as number;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (values[j] - m) ** 2;
    out[i] = Math.sqrt(v / period);
  }
  return out;
}

/** Average True Range with Wilder smoothing. */
export function atr(candles: { high: number; low: number; close: number }[], period = 14): Series {
  const out: Series = new Array(candles.length).fill(null);
  if (period <= 0 || candles.length <= period) return out;
  const tr = candles.map((c, i) => (i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - candles[i - 1].close), Math.abs(c.low - candles[i - 1].close))));
  let prev = 0;
  for (let i = 1; i <= period; i++) prev += tr[i];
  prev /= period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}
