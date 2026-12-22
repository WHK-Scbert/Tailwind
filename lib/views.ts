// View models shared by API routes and server-rendered pages.
import { latestQuote, loadCandles, loadCompanyNews, loadEarnings, getStockByTicker } from "./data/cache";
import { exposuresFor, isScoreStale, latestAnalysis, latestScore, scoreHistory, watches } from "./queries";
import { indicatorReads, snapshotFromCandles, technicalScore } from "./scoring/technical";
import { bollinger, macd, rsi, sma } from "./indicators";

// ALL: everything stored (the chart workspace loads this once and zooms on the client).
export const RANGES = { "1M": 31, "3M": 92, "6M": 183, "1Y": 366, "5Y": 1830, ALL: 36500 } as const;
export type Range = keyof typeof RANGES;

export async function stockView(ticker: string) {
  const stock = await getStockByTicker(ticker);
  if (!stock || !(await watches(stock.id))) return null;
  const [quote, score, exposures, history] = await Promise.all([latestQuote(stock.id), latestScore(stock.id), exposuresFor(stock.id), scoreHistory(stock.id)]);
  let evidence: Record<string, unknown> = {};
  try {
    evidence = score ? JSON.parse(score.evidenceJson) : {};
  } catch {}
  return {
    stock,
    quote,
    score,
    evidence,
    isStale: isScoreStale(score),
    exposures,
    history,
  };
}

/** Candles plus indicator series for the chart. Indicators are computed over extra history so the start of the range is filled. */
export async function candleView(stockId: number, range: Range) {
  const days = RANGES[range];
  const all = await loadCandles(stockId, days + 320);
  const closes = all.map((c) => c.close);
  const m = macd(closes);
  const bb = bollinger(closes);
  const series = {
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    bbUpper: bb.upper,
    bbLower: bb.lower,
    rsi: rsi(closes, 14),
    macd: m.macd,
    signal: m.signal,
    hist: m.histogram,
  };
  const cutoff = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  const start = Math.max(0, all.findIndex((c) => c.date >= cutoff));
  const slice = <T,>(a: T[]) => a.slice(start);
  const earnings = await loadEarnings(stockId);
  return {
    range,
    candles: slice(all),
    indicators: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, slice(v)])) as Record<keyof typeof series, (number | null)[]>,
    earningsDates: [...earnings.history.map((e) => e.reportDate).filter((d): d is string => Boolean(d)), ...(earnings.nextReportDate ? [earnings.nextReportDate] : [])],
  };
}

export async function technicalsView(stockId: number) {
  const snap = snapshotFromCandles(await loadCandles(stockId, 420));
  const score = technicalScore(snap);
  return { snapshot: snap, score, reads: indicatorReads(snap) };
}

export async function earningsView(stockId: number) {
  const e = await loadEarnings(stockId);
  const s = await latestScore(stockId);
  let summary: string | null = null;
  try {
    summary = s ? (JSON.parse(s.evidenceJson).earningsSummary ?? null) : null;
  } catch {}
  return { ...e, summary, earningsScore: s?.earnings ?? null };
}

export async function newsView(stockId: number) {
  return loadCompanyNews(stockId, 7);
}

export async function analysisView(stockId: number) {
  const a = await latestAnalysis(stockId);
  if (!a) return null;
  return { id: a.id, runAt: a.runAt, model: a.model, content: JSON.parse(a.contentJson) };
}
