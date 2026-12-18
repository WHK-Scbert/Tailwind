// Rule-based technical score (spec 4.5). Start at 0, add points, clamp to [-5, +5].
import { bollinger, last, macd, rsi, sma, supportResistance } from "../indicators";
import type { Candle } from "../types";
import { clampScore } from "./util";

export interface TechnicalSnapshot {
  price: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  bbUpper: number | null;
  bbLower: number | null;
  high52w: number | null;
  low52w: number | null;
  pctOf52wRange: number | null; // 0 = at 52w low, 100 = at 52w high
  volume: number | null;
  avgVolume20: number | null;
  support: number[];
  resistance: number[];
  historyDays: number;
}

export interface RuleResult {
  rule: string;
  points: number;
  applied: boolean;
  skipped?: string; // reason when an input was missing
}

export interface TechnicalScore {
  score: number;
  raw: number;
  rules: RuleResult[];
  trend: "uptrend" | "downtrend" | "sideways" | "unknown";
  missingHistory: boolean;
}

export function snapshotFromCandles(candles: Candle[]): TechnicalSnapshot {
  const closes = candles.map((c) => c.close);
  const vols = candles.map((c) => c.volume);
  const m = macd(closes);
  const bb = bollinger(closes);
  const year = candles.slice(-252);
  const high52w = year.length ? Math.max(...year.map((c) => c.high)) : null;
  const low52w = year.length ? Math.min(...year.map((c) => c.low)) : null;
  const price = closes.length ? closes[closes.length - 1] : null;
  const sr = supportResistance(candles);
  return {
    price,
    sma20: last(sma(closes, 20)),
    sma50: closes.length >= 50 ? last(sma(closes, 50)) : null,
    sma200: closes.length >= 200 ? last(sma(closes, 200)) : null,
    rsi14: last(rsi(closes, 14)),
    macd: last(m.macd),
    macdSignal: last(m.signal),
    macdHist: last(m.histogram),
    bbUpper: last(bb.upper),
    bbLower: last(bb.lower),
    high52w,
    low52w,
    pctOf52wRange:
      price !== null && high52w !== null && low52w !== null && high52w > low52w
        ? ((price - low52w) / (high52w - low52w)) * 100
        : null,
    volume: vols.length ? vols[vols.length - 1] : null,
    avgVolume20: last(sma(vols, 20)),
    support: sr.support,
    resistance: sr.resistance,
    historyDays: candles.length,
  };
}

export function technicalScore(s: TechnicalSnapshot): TechnicalScore {
  const rules: RuleResult[] = [];
  const add = (rule: string, points: number, cond: boolean | null, missing?: string) => {
    if (cond === null) rules.push({ rule, points, applied: false, skipped: missing ?? "not enough history" });
    else rules.push({ rule, points, applied: cond });
  };
  const cmp = (a: number | null, b: number | null, op: ">" | "<") =>
    a === null || b === null ? null : op === ">" ? a > b : a < b;

  add("Price above SMA 50", +1, cmp(s.price, s.sma50, ">"));
  add("Price above SMA 200", +1, cmp(s.price, s.sma200, ">"));
  add("SMA 50 above SMA 200", +1, cmp(s.sma50, s.sma200, ">"));
  add("MACD line above signal line", +1, cmp(s.macd, s.macdSignal, ">"));
  add("RSI between 50 and 70", +1, s.rsi14 === null ? null : s.rsi14 >= 50 && s.rsi14 <= 70);
  add("RSI above 75 (overbought)", -1, s.rsi14 === null ? null : s.rsi14 > 75);
  add("RSI below 30 (oversold)", -1, s.rsi14 === null ? null : s.rsi14 < 30);
  add("Price below SMA 50", -1, cmp(s.price, s.sma50, "<"));
  add("Price below SMA 200", -1, cmp(s.price, s.sma200, "<"));
  add("SMA 50 below SMA 200", -1, cmp(s.sma50, s.sma200, "<"));
  add("MACD line below signal line", -1, cmp(s.macd, s.macdSignal, "<"));

  const raw = rules.reduce((acc, r) => acc + (r.applied ? r.points : 0), 0);
  let trend: TechnicalScore["trend"] = "unknown";
  if (s.price !== null && s.sma50 !== null && s.sma200 !== null) {
    if (s.price > s.sma50 && s.sma50 > s.sma200) trend = "uptrend";
    else if (s.price < s.sma50 && s.sma50 < s.sma200) trend = "downtrend";
    else trend = "sideways";
  } else if (s.price !== null && s.sma50 !== null) {
    trend = s.price > s.sma50 ? "uptrend" : s.price < s.sma50 ? "downtrend" : "sideways";
  }
  return {
    score: clampScore(raw),
    raw,
    rules,
    trend,
    missingHistory: s.sma200 === null || s.macd === null || s.rsi14 === null,
  };
}

/** Plain-language reads for the Technicals tab. */
export function indicatorReads(s: TechnicalSnapshot): { name: string; value: string; read: string }[] {
  const f = (n: number | null, d = 2) => (n === null ? "n/a" : n.toFixed(d));
  const rows: { name: string; value: string; read: string }[] = [];
  const r = s.rsi14;
  rows.push({
    name: "RSI (14)",
    value: f(r, 1),
    read:
      r === null ? "Not enough history"
      : r > 75 ? "Overbought zone (above 75)"
      : r > 70 ? "Near overbought (70 to 75)"
      : r >= 50 ? "Positive momentum (50 to 70)"
      : r >= 30 ? "Soft momentum (30 to 50)"
      : "Oversold zone (below 30)",
  });
  const rel = (name: string, v: number | null) =>
    rows.push({
      name,
      value: f(v),
      read: v === null || s.price === null ? "Not enough history" : s.price > v ? `Price ${pct(s.price, v)} above` : `Price ${pct(s.price, v)} below`,
    });
  rel("SMA 20", s.sma20);
  rel("SMA 50", s.sma50);
  rel("SMA 200", s.sma200);
  rows.push({
    name: "SMA 50 vs 200",
    value: s.sma50 !== null && s.sma200 !== null ? `${f(s.sma50)} / ${f(s.sma200)}` : "n/a",
    read:
      s.sma50 === null || s.sma200 === null ? "Not enough history"
      : s.sma50 > s.sma200 ? "Golden-cross alignment (50 above 200)"
      : "Death-cross alignment (50 below 200)",
  });
  rows.push({
    name: "MACD (12, 26, 9)",
    value: s.macd === null ? "n/a" : `${f(s.macd)} / ${f(s.macdSignal)}`,
    read:
      s.macd === null || s.macdSignal === null ? "Not enough history"
      : s.macd > s.macdSignal ? "MACD above signal: momentum improving"
      : "MACD below signal: momentum fading",
  });
  rows.push({
    name: "Bollinger (20, 2)",
    value: s.bbUpper === null ? "n/a" : `${f(s.bbLower)} to ${f(s.bbUpper)}`,
    read:
      s.bbUpper === null || s.bbLower === null || s.price === null ? "Not enough history"
      : s.price > s.bbUpper ? "Above the upper band: stretched"
      : s.price < s.bbLower ? "Below the lower band: stretched lower"
      : "Inside the bands",
  });
  rows.push({
    name: "52-week range",
    value: s.low52w === null ? "n/a" : `${f(s.low52w)} to ${f(s.high52w)}`,
    read: s.pctOf52wRange === null ? "Not enough history" : `Price at ${s.pctOf52wRange.toFixed(0)}% of the 52-week range`,
  });
  rows.push({
    name: "Volume vs 20-day avg",
    value: s.volume === null || s.avgVolume20 === null ? "n/a" : `${(s.volume / s.avgVolume20).toFixed(2)}x`,
    read:
      s.volume === null || s.avgVolume20 === null ? "Not enough history"
      : s.volume > s.avgVolume20 * 1.5 ? "Heavy volume"
      : s.volume < s.avgVolume20 * 0.6 ? "Light volume"
      : "Normal volume",
  });
  return rows;
}

function pct(a: number, b: number) {
  return `${Math.abs(((a - b) / b) * 100).toFixed(1)}%`;
}
