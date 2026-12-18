import type { Candle, Technicals, TechnicalSignal } from "./types";

type Series = (number | null)[];

export function sma(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** EMA seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder's RSI. */
export function rsi(values: number[], period = 14): Series {
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const toRsi = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  out[period] = toRsi();
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = toRsi();
  }
  return out;
}

export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9) {
  const emaFast = ema(values, fast);
  const emaSlow = ema(values, slow);
  const line: Series = values.map((_, i) =>
    emaFast[i] != null && emaSlow[i] != null ? emaFast[i]! - emaSlow[i]! : null,
  );
  const start = line.findIndex((v) => v != null);
  const signal: Series = new Array(values.length).fill(null);
  if (start >= 0) {
    const sig = ema(line.slice(start) as number[], signalPeriod);
    sig.forEach((v, i) => (signal[start + i] = v));
  }
  const hist: Series = line.map((v, i) => (v != null && signal[i] != null ? v - signal[i]! : null));
  return { line, signal, hist };
}

export function bollinger(values: number[], period = 20, mult = 2) {
  const mid = sma(values, period);
  const upper: Series = new Array(values.length).fill(null);
  const lower: Series = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const m = mid[i]!;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (values[j] - m) ** 2;
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

/** Wilder's ATR. */
export function atr(candles: Candle[], period = 14): Series {
  const out: Series = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const tr = candles.map((c, i) =>
    i === 0
      ? c.high - c.low
      : Math.max(c.high - c.low, Math.abs(c.high - candles[i - 1].close), Math.abs(c.low - candles[i - 1].close)),
  );
  let prev = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

const last = (s: Series) => (s.length ? s[s.length - 1] : null);

function periodReturn(closes: number[], sessions: number): number | null {
  if (closes.length <= sessions) return null;
  const base = closes[closes.length - 1 - sessions];
  return base ? closes[closes.length - 1] / base - 1 : null;
}

/** Summarise ~1 year of daily candles into the latest indicator readings. */
export function computeTechnicals(candles: Candle[]): Technicals | null {
  if (candles.length < 30) return null;
  const closes = candles.map((c) => c.close);
  const close = closes[closes.length - 1];
  const m = macd(closes);
  const b = bollinger(closes);

  const rets: number[] = [];
  for (let i = Math.max(1, closes.length - 30); i < closes.length; i++) {
    rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  const mean = rets.reduce((a, x) => a + x, 0) / rets.length;
  const variance = rets.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, rets.length - 1);
  const high = Math.max(...closes.slice(-252));

  const t: Technicals = {
    asOf: candles[candles.length - 1].time,
    close,
    sma20: last(sma(closes, 20)),
    sma50: last(sma(closes, 50)),
    sma200: last(sma(closes, 200)),
    ema12: last(ema(closes, 12)),
    ema26: last(ema(closes, 26)),
    rsi14: last(rsi(closes, 14)),
    macd: last(m.line),
    macdSignal: last(m.signal),
    macdHist: last(m.hist),
    bollUpper: last(b.upper),
    bollLower: last(b.lower),
    atr14: last(atr(candles, 14)),
    volatility30d: Math.sqrt(variance) * Math.sqrt(252),
    return1m: periodReturn(closes, 21),
    return3m: periodReturn(closes, 63),
    return6m: periodReturn(closes, 126),
    return1y: periodReturn(closes, Math.min(252, closes.length - 1)),
    drawdownFromHigh: high ? close / high - 1 : null,
    signals: [],
  };
  t.signals = deriveSignals(t);
  return t;
}

function deriveSignals(t: Technicals): TechnicalSignal[] {
  const out: TechnicalSignal[] = [];
  const pct = (a: number, b: number) => `${Math.abs(((a - b) / b) * 100).toFixed(1)}%`;

  if (t.sma50 != null && t.sma200 != null) {
    const up = t.sma50 > t.sma200;
    out.push({
      label: "Long-term trend",
      stance: up ? "bullish" : "bearish",
      detail: `50-day average is ${up ? "above" : "below"} the 200-day by ${pct(t.sma50, t.sma200)}.`,
    });
  }
  if (t.sma50 != null) {
    const up = t.close > t.sma50;
    out.push({
      label: "Price vs 50-day",
      stance: up ? "bullish" : "bearish",
      detail: `Price is ${pct(t.close, t.sma50)} ${up ? "above" : "below"} its 50-day average.`,
    });
  }
  if (t.rsi14 != null) {
    const stance = t.rsi14 >= 70 ? "bearish" : t.rsi14 <= 30 ? "bullish" : "neutral";
    const note = t.rsi14 >= 70 ? "overbought" : t.rsi14 <= 30 ? "oversold" : "in the neutral range";
    out.push({ label: "RSI (14)", stance, detail: `${t.rsi14.toFixed(1)} — ${note}.` });
  }
  if (t.macdHist != null) {
    const up = t.macdHist > 0;
    out.push({
      label: "MACD",
      stance: up ? "bullish" : "bearish",
      detail: `MACD line is ${up ? "above" : "below"} its signal line (histogram ${t.macdHist.toFixed(2)}).`,
    });
  }
  if (t.bollUpper != null && t.bollLower != null) {
    const width = t.bollUpper - t.bollLower;
    const pos = width > 0 ? (t.close - t.bollLower) / width : 0.5;
    const stance = pos > 1 ? "bearish" : pos < 0 ? "bullish" : "neutral";
    const note = pos > 1 ? "above the upper band" : pos < 0 ? "below the lower band" : `at ${(pos * 100).toFixed(0)}% of the band range`;
    out.push({ label: "Bollinger Bands", stance, detail: `Price is ${note}.` });
  }
  return out;
}
