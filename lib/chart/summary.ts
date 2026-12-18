// Turns a chart (bars + the user's studies and drawings) into the compact technical snapshot
// that the AI analysis reads. Pure, so it is unit tested and never trusts numbers from the browser.
import { atr, bollinger, ema, last, macd, rsi, sma, stdDev, supportResistance, type Series } from "../indicators";
import type { ChartContext } from "./context";
import { marketStructure } from "./structure";
import { indexOfDate } from "./timeframe";
import { FIB_LEVELS, fibPrice, TIMEFRAME_LABEL, type Candle } from "./types";
import { volumeProfile } from "./volumeProfile";

const r2 = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const tail = (s: Series, n: number) => s.slice(-n).map(r2);
const pct = (now: number, then: number | undefined) => (then ? r2(((now - then) / then) * 100) : null);

/** Bars sent to the model as rows. Enough for recent price action without flooding the prompt. */
export const SNAPSHOT_BARS = 120;

export function summarizeChart(candles: Candle[], ctx: ChartContext) {
  const n = candles.length;
  if (n === 0) return null;
  const closes = candles.map((c) => c.close);
  const vols = candles.map((c) => c.volume);
  const lastBar = candles[n - 1];
  const price = lastBar.close;
  const param = (kind: string, key: string, fallback: number) => {
    const v = ctx.studies.find((s) => s.kind === kind)?.params[key];
    return typeof v === "number" && v >= 1 && v <= 500 ? Math.round(v) : fallback;
  };

  // Moving averages: the standard set plus any length the user has on the chart.
  const maLengths = (kind: "sma" | "ema", base: number[]) =>
    [...new Set([...base, ...ctx.studies.filter((s) => s.kind === kind).map((s) => Math.round(s.params.length))])].filter((l) => l >= 2 && l <= 500).sort((a, b) => a - b);
  const movingAverages = [
    ...maLengths("sma", [20, 50, 200]).map((l) => ({ name: `SMA ${l}`, value: r2(last(sma(closes, l))) })),
    ...maLengths("ema", [21]).map((l) => ({ name: `EMA ${l}`, value: r2(last(ema(closes, l))) })),
  ].map((m) => ({ ...m, priceVsMaPct: m.value ? pct(price, m.value) : null }));

  const rsiLen = param("rsi", "length", 14);
  const rsiSeries = rsi(closes, rsiLen);
  const fast = param("macd", "fast", 12);
  const slow = Math.max(param("macd", "slow", 26), fast + 1);
  const sig = param("macd", "signal", 9);
  const m = macd(closes, fast, slow, sig);
  const sdLen = param("stddev", "length", 20);
  const sd = stdDev(closes, sdLen);
  const atrLen = param("atr", "length", 14);
  const atrSeries = atr(candles, atrLen);
  const bb = bollinger(closes, param("bb", "length", 20), ctx.studies.find((s) => s.kind === "bb")?.params.mult ?? 2);
  const volAvg = last(sma(vols, 20));

  const swingLen = param("structure", "length", 5);
  const ms = marketStructure(candles, swingLen);

  const recent = candles.slice(-SNAPSHOT_BARS);
  const profile = volumeProfile(recent, 24);
  const highVolumeNodes = profile
    ? [...profile.bins]
        .sort((a, b) => b.volume - a.volume)
        .slice(0, 5)
        .map((b) => ({ from: r2(b.from), to: r2(b.to), shareOfVolumePct: r2((b.volume / profile.total) * 100) }))
    : [];

  const yearBars = ctx.timeframe === "D" ? 252 : ctx.timeframe === "W" ? 52 : 12;
  const year = candles.slice(-yearBars);
  const yearHigh = Math.max(...year.map((c) => c.high));
  const yearLow = Math.min(...year.map((c) => c.low));
  const sr = supportResistance(candles);

  const atDate = (d: string) => candles[indexOfDate(candles, d)];
  const drawings = ctx.drawings.map((d) => {
    const [a, b] = d.points;
    const base = { tool: d.type, label: d.text, plottedFromEarlierAiAnalysis: d.source === "ai" ? true : undefined };
    if (d.type === "hline" || d.type === "hray") return { ...base, price: r2(a.price), distanceFromPricePct: pct(a.price, price) };
    if (d.type === "vline" || d.type === "text") return { ...base, date: a.date, price: d.type === "text" ? r2(a.price) : undefined };
    if (!b) return base;
    if (d.type === "fib") {
      return { ...base, from: { date: a.date, price: r2(a.price) }, to: { date: b.date, price: r2(b.price) }, levels: FIB_LEVELS.map((l) => ({ level: l, price: r2(fibPrice(a.price, b.price, l)) })) };
    }
    if (d.type === "trend" || d.type === "ray" || d.type === "extended") {
      const i1 = indexOfDate(candles, a.date);
      const i2 = indexOfDate(candles, b.date);
      const slope = i2 !== i1 ? (b.price - a.price) / (i2 - i1) : 0;
      // Where the line sits today if extended to the last bar.
      const projected = d.type === "trend" && n - 1 > Math.max(i1, i2) ? null : a.price + slope * (n - 1 - i1);
      return { ...base, from: { date: a.date, price: r2(a.price) }, to: { date: b.date, price: r2(b.price) }, slopePerBar: r2(slope), priceAtLastBar: r2(projected) };
    }
    if (d.type === "vprofile") {
      const i1 = indexOfDate(candles, a.date);
      const i2 = indexOfDate(candles, b.date);
      const vp = volumeProfile(candles.slice(Math.min(i1, i2), Math.max(i1, i2) + 1), 24);
      return { ...base, from: atDate(a.date).date, to: atDate(b.date).date, pointOfControl: r2(vp?.poc), valueAreaHigh: r2(vp?.valueAreaHigh), valueAreaLow: r2(vp?.valueAreaLow) };
    }
    // rect, measure: a zone between two prices and dates.
    return { ...base, from: a.date, to: b.date, high: r2(Math.max(a.price, b.price)), low: r2(Math.min(a.price, b.price)) };
  });

  return {
    timeframe: TIMEFRAME_LABEL[ctx.timeframe],
    barsAvailable: n,
    lastBar: { date: lastBar.date, open: r2(lastBar.open), high: r2(lastBar.high), low: r2(lastBar.low), close: r2(lastBar.close), volume: lastBar.volume },
    changePct: { bars1: pct(price, closes[n - 2]), bars5: pct(price, closes[n - 6]), bars20: pct(price, closes[n - 21]), bars60: pct(price, closes[n - 61]), [`bars${yearBars}`]: pct(price, closes[n - 1 - yearBars]) },
    range: { periodBars: year.length, high: r2(yearHigh), low: r2(yearLow), pctBelowHigh: pct(price, yearHigh), pctAboveLow: pct(price, yearLow) },
    movingAverages,
    rsi: { length: rsiLen, value: r2(last(rsiSeries)), last10: tail(rsiSeries, 10) },
    macd: { settings: [fast, slow, sig], macd: r2(last(m.macd)), signal: r2(last(m.signal)), histogram: r2(last(m.histogram)), histogramLast10: tail(m.histogram, 10) },
    volatility: {
      standardDeviation: { length: sdLen, value: r2(last(sd)), pctOfPrice: pct(price + (last(sd) ?? 0), price), last10: tail(sd, 10) },
      atr: { length: atrLen, value: r2(last(atrSeries)), pctOfPrice: pct(price + (last(atrSeries) ?? 0), price) },
      bollinger: { upper: r2(last(bb.upper)), middle: r2(last(bb.middle)), lower: r2(last(bb.lower)) },
    },
    volume: { last: lastBar.volume, average20: volAvg ? Math.round(volAvg) : null, lastVsAveragePct: volAvg ? pct(lastBar.volume, volAvg) : null, last10: vols.slice(-10) },
    marketStructure: {
      method: `Swing pivots with ${swingLen} bars on each side. BOS = close beyond the last swing in the direction of the trend. CHoCH = close beyond the last swing against the trend.`,
      trend: ms.trend,
      unbrokenSwingHigh: ms.openHigh ? { date: ms.openHigh.date, price: r2(ms.openHigh.price) } : null,
      unbrokenSwingLow: ms.openLow ? { date: ms.openLow.date, price: r2(ms.openLow.price) } : null,
      recentEvents: ms.events.slice(-8).map((e) => ({ type: e.type, direction: e.direction, level: r2(e.level), swingDate: e.swingDate, brokenOn: e.breakDate })),
      recentSwings: ms.swings.slice(-10).map((s) => ({ date: s.date, kind: s.kind, price: r2(s.price), label: s.label })),
    },
    volumeProfile: profile
      ? { overLastBars: recent.length, pointOfControl: r2(profile.poc), valueAreaHigh: r2(profile.valueAreaHigh), valueAreaLow: r2(profile.valueAreaLow), highVolumeNodes }
      : null,
    swingSupportResistance: sr,
    visibleOnScreen: ctx.visible ?? null,
    userDrawings: drawings,
    recentBars: { columns: "date,open,high,low,close,volume", rows: recent.map((c) => `${c.date},${r2(c.open)},${r2(c.high)},${r2(c.low)},${r2(c.close)},${c.volume}`) },
  };
}
