// Turns raw market data into screener figures, in the units lib/screener/types.ts documents.
// Pure, so it is tested directly (tests/screener.test.ts). Server only by use, not by need.
import { atr, rsi } from "../indicators";
import type { Candle, Fundamentals } from "../types";
import type { FieldKey } from "./types";

export type Values = Partial<Record<FieldKey, number | null>>;

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pctOf = (a: number | null, b: number | null) => (a !== null && b !== null && b !== 0 ? (a / b - 1) * 100 : null);
const times = (v: number | null, k: number) => (v === null ? null : v * k);
const round = (v: number | null, dp = 4) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10 ** dp) / 10 ** dp);

function clean(v: Values): Values {
  const out: Values = {};
  for (const [k, x] of Object.entries(v)) out[k as FieldKey] = round(x ?? null);
  return out;
}

/** One Yahoo quote (as yahoo-finance2's quote() returns it) to the fast-changing figures. */
export function valuesFromQuote(q: Record<string, unknown>): Values {
  const price = num(q.regularMarketPrice);
  const avgVol = num(q.averageDailyVolume3Month);
  const vol = num(q.regularMarketVolume);
  const sma50 = num(q.fiftyDayAverage);
  const sma200 = num(q.twoHundredDayAverage);
  // trailingAnnualDividendYield is a fraction; dividendYield is already a percent.
  const tady = num(q.trailingAnnualDividendYield);
  const dy = tady !== null ? tady * 100 : num(q.dividendYield);
  const pe = num(q.trailingPE);
  const fpe = num(q.forwardPE);
  return clean({
    price,
    changePct: num(q.regularMarketChangePercent),
    marketCapB: times(num(q.marketCap), 1e-9),
    avgVolumeM: times(avgVol, 1e-6),
    relVolume: vol !== null && avgVol ? vol / avgVol : null,
    dividendYield: dy ?? (price !== null ? 0 : null),
    // A negative P/E is not meaningful for screening; Yahoo leaves it out too, but be sure.
    pe: pe !== null && pe > 0 ? pe : null,
    forwardPe: fpe !== null && fpe > 0 ? fpe : null,
    pb: num(q.priceToBook),
    vsSma50: pctOf(price, sma50),
    vsSma200: pctOf(price, sma200),
    sma50vs200: pctOf(sma50, sma200),
    fromHigh: pctOf(price, num(q.fiftyTwoWeekHigh)),
    fromLow: pctOf(price, num(q.fiftyTwoWeekLow)),
  });
}

/** Company fundamentals and analyst figures (Yahoo quoteSummary, mapped by mapFundamentals). */
export function valuesFromFundamentals(f: Fundamentals): Values {
  const pct = (v: number | null) => times(v, 100);
  const cap = f.valuation.marketCap;
  const fcf = f.balanceSheet.freeCashflow;
  const price = f.analyst.currentPrice;
  const target = f.analyst.targetMean;
  return clean({
    beta: f.trading.beta,
    peg: f.valuation.pegRatio,
    ps: f.valuation.priceToSales,
    evEbitda: f.valuation.evToEbitda,
    fcfYield: fcf !== null && cap ? (fcf / cap) * 100 : null,
    revenueGrowth: pct(f.growth.revenueGrowth),
    earningsGrowth: pct(f.growth.earningsGrowth ?? f.growth.earningsQuarterlyGrowth),
    grossMargin: pct(f.margins.grossMargin),
    operatingMargin: pct(f.margins.operatingMargin),
    profitMargin: pct(f.margins.profitMargin),
    roe: pct(f.returns.returnOnEquity),
    // Yahoo reports debt to equity as a percent (150 means 1.5x).
    debtToEquity: times(f.balanceSheet.debtToEquity, 0.01),
    currentRatio: f.balanceSheet.currentRatio,
    payoutRatio: pct(f.returns.payoutRatio),
    shortFloat: pct(f.trading.shortPercentOfFloat),
    analystRating: f.analyst.recommendationMean,
    upsidePct: f.analyst.analystCount ? pctOf(target, price) : null,
    analystCount: f.analyst.analystCount,
  });
}

/** Figures from daily candles, oldest first. About 13 months of bars gives every figure. */
export function valuesFromCandles(candles: Candle[], today = new Date()): Values {
  const closes = candles.map((c) => c.close);
  const n = closes.length;
  if (!n) return {};
  const last = closes[n - 1];
  const back = (bars: number) => (n > bars ? pctOf(last, closes[n - 1 - bars]) : null);
  const r = rsi(closes, 14);
  const a = atr(candles, 14);
  // Last close of the previous calendar year.
  const yearStart = `${today.getUTCFullYear()}-01-01`;
  let ytdBase: number | null = null;
  for (let i = n - 1; i >= 0; i--) {
    if (candles[i].date < yearStart) {
      ytdBase = closes[i];
      break;
    }
  }
  let volatility: number | null = null;
  if (n > 30) {
    const rets: number[] = [];
    for (let i = n - 30; i < n; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
    const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
    const sd = Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / (rets.length - 1));
    volatility = sd * Math.sqrt(252) * 100;
  }
  const avg = (k: number) => (n >= k ? closes.slice(n - k).reduce((s, x) => s + x, 0) / k : null);
  const year = candles.slice(-252);
  const high = Math.max(...year.map((c) => c.high));
  const low = Math.min(...year.map((c) => c.low));
  const lastAtr = a[a.length - 1];
  return clean({
    rsi14: r[r.length - 1] ?? null,
    perf1w: back(5),
    perf1m: back(21),
    perf3m: back(63),
    perf6m: back(126),
    perf1y: back(252),
    perfYtd: pctOf(last, ytdBase),
    volatility,
    atrPct: lastAtr !== null && lastAtr !== undefined && last ? (lastAtr / last) * 100 : null,
    // Also derivable from the quote; these fill in when the quote lacks them (and in sample mode).
    vsSma50: pctOf(last, avg(50)),
    vsSma200: pctOf(last, avg(200)),
    sma50vs200: pctOf(avg(50), avg(200)),
    fromHigh: pctOf(last, high),
    fromLow: pctOf(last, low),
  });
}

/** Quote figures win over detail figures, except where the quote has none. */
export function mergeValues(detail: Values | null, quote: Values | null): Values {
  const out: Values = { ...(detail ?? {}) };
  for (const [k, v] of Object.entries(quote ?? {})) if (v !== null && v !== undefined) out[k as FieldKey] = v;
  return out;
}

/** Yahoo's sector names to the GICS names the universe uses. */
const YAHOO_SECTOR: Record<string, string> = {
  Technology: "Information Technology",
  "Financial Services": "Financials",
  Healthcare: "Health Care",
  "Consumer Cyclical": "Consumer Discretionary",
  "Consumer Defensive": "Consumer Staples",
  "Basic Materials": "Materials",
  "Communication Services": "Communication Services",
  Energy: "Energy",
  Industrials: "Industrials",
  "Real Estate": "Real Estate",
  Utilities: "Utilities",
};

export function gicsSector(s: string | null | undefined): string {
  if (!s) return "Other";
  return YAHOO_SECTOR[s] ?? (Object.values(YAHOO_SECTOR).includes(s) ? s : "Other");
}
