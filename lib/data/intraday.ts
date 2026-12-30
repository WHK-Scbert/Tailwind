// Intraday bars. The app stores daily candles only, so these are fetched on demand from Yahoo
// Finance and cached in memory for a short while: five-minute regular-session bars for the Time
// Machine, and 1-minute to 1-hour bars with pre-market and after-hours trading for the Chart page.
// In fixture mode they are generated, deterministic and clearly sample data.
import YahooFinance from "yahoo-finance2";
import { isCrypto } from "../asset";
import { extendedFromBars } from "../chart/timeframe";
import { SESSION_BARS, type Bar5 } from "../chart/timemachine";
import { INTERVAL_MINUTES, type Candle, type ExtendedQuote, type IntradayInterval } from "../chart/types";
import { dataMode } from "./composite";
import { ProviderError, RateLimitedError } from "./provider";

const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 20_000;
const cache = new Map<string, { at: number; bars: Bar5[] }>();

const nyParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** New York session date and 5-minute slot of a bar's start time, or null outside 9:30 to 16:00. */
export function nySlot(d: Date): { date: string; slot: number } | null {
  const p = Object.fromEntries(nyParts.formatToParts(d).map((x) => [x.type, x.value]));
  const minutes = Number(p.hour) * 60 + Number(p.minute) - (9 * 60 + 30);
  if (minutes < 0 || minutes % 5 !== 0) return null;
  const slot = minutes / 5;
  if (slot >= SESSION_BARS) return null;
  return { date: `${p.year}-${p.month}-${p.day}`, slot };
}

function fixtureBars(ticker: string, lastClose: number): Bar5[] {
  let h = 2166136261;
  for (const ch of `${ticker}:5m`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const days: string[] = [];
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  while (days.length < 42) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) days.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  const out: Bar5[] = [];
  let price = lastClose * 0.95;
  for (const date of days) {
    for (let slot = 0; slot < SESSION_BARS; slot++) {
      // Busier at the open and the close, like a real session.
      const vol = 0.0016 * (1 + 1.6 * Math.exp(-slot / 6) + 0.8 * Math.exp(-(SESSION_BARS - 1 - slot) / 6));
      const open = price * (1 + (slot === 0 ? (r() - 0.5) * 0.01 : 0));
      const close = open * (1 + (r() - 0.5) * 2 * vol + 0.00002);
      const high = Math.max(open, close) * (1 + r() * vol * 0.6);
      const low = Math.min(open, close) * (1 - r() * vol * 0.6);
      out.push({ date, slot, open, high, low, close });
      price = close;
    }
  }
  return out;
}

/** About 60 days of regular-session 5-minute bars, oldest first. */
export async function loadIntradayBars(ticker: string, lastClose: number): Promise<{ bars: Bar5[]; source: string }> {
  if (dataMode() === "fixture") return { bars: fixtureBars(ticker, lastClose), source: "SAMPLE DATA: synthetic 5-minute bars, not real market data" };
  const hit = cache.get(ticker);
  if (hit && Date.now() - hit.at < TTL_MS) return { bars: hit.bars, source: "Yahoo Finance 5-minute bars" };
  const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let res: { quotes?: { date?: Date | string | number; open?: number | null; high?: number | null; low?: number | null; close?: number | null }[] };
  try {
    res = (await Promise.race([
      yf.chart(ticker, { period1: new Date(Date.now() - 59 * 86400_000), interval: "5m" }, { validateResult: false }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS);
      }),
    ])) as typeof res;
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    if (/429|too many requests|rate.?limit/i.test(msg)) throw new RateLimitedError("yahoo", new Date(Date.now() + 60_000));
    throw new ProviderError("yahoo", `5-minute bars for ${ticker} failed: ${msg.slice(0, 300)}`);
  } finally {
    clearTimeout(timer);
  }
  const now = Date.now();
  const bars: Bar5[] = [];
  for (const q of res.quotes ?? []) {
    if (q.date == null || q.open == null || q.high == null || q.low == null || q.close == null) continue;
    const start = new Date(q.date);
    // Never use a bar that has not closed yet.
    if (Number.isNaN(start.getTime()) || start.getTime() + 5 * 60_000 > now) continue;
    const at = nySlot(start);
    if (at) bars.push({ ...at, open: q.open, high: q.high, low: q.low, close: q.close });
  }
  cache.set(ticker, { at: Date.now(), bars });
  return { bars, source: "Yahoo Finance 5-minute bars (unofficial, can lag)" };
}

// ----- Chart page: 1-minute to 1-hour bars with extended hours -----

/** Days of history per interval, within what Yahoo serves (1-minute: 8 days a request; up to 30 minutes: 60 days; 1 hour: 730 days). */
const LOOKBACK_DAYS: Record<IntradayInterval, number> = { "1m": 7, "5m": 59, "15m": 59, "30m": 59, "1h": 729 };
const YAHOO_INTERVAL: Record<IntradayInterval, "1m" | "5m" | "15m" | "30m" | "60m"> = { "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "60m" };
const CHART_TTL_MS: Record<IntradayInterval, number> = { "1m": 30_000, "5m": 60_000, "15m": 60_000, "30m": 120_000, "1h": 300_000 };
const chartCache = new Map<string, { at: number; data: IntradayChart }>();

export interface IntradayChart {
  ticker: string;
  interval: IntradayInterval;
  /** Oldest first. `date` is the bar's start on the exchange's clock, "YYYY-MM-DD HH:MM". */
  candles: Candle[];
  /** Regular session open and close, minutes after midnight on the exchange's clock. Null for markets that trade around the clock. */
  regular: { open: number; close: number } | null;
  /** Minutes to add to the exchange's clock to get UTC: turns a bar's date back into a real time. */
  utcOffsetMinutes: number;
  extended: ExtendedQuote | null;
  source: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** "YYYY-MM-DD HH:MM" of a real time on a clock `offsetSec` ahead of UTC. */
export function localStamp(d: Date, offsetSec: number): string {
  const x = new Date(d.getTime() + offsetSec * 1000);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())} ${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`;
}
/** The real time (ISO) of a "YYYY-MM-DD HH:MM" stamp on a clock `offsetSec` ahead of UTC. */
export function stampToIso(stamp: string, offsetSec: number): string {
  return new Date(Date.parse(`${stamp.replace(" ", "T")}:00Z`) - offsetSec * 1000).toISOString();
}

/** "pre", "post" or undefined (regular) for a bar starting `minute` minutes after midnight. */
export function sessionOf(minute: number, regular: { open: number; close: number } | null): Candle["session"] {
  if (!regular) return undefined;
  if (minute < regular.open) return "pre";
  if (minute >= regular.close) return "post";
  return undefined;
}

interface RawBar {
  date: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * Turn provider bars into chart candles: stamp them on the exchange's clock, tag the session, and fold
 * in any bar that starts before the previous one of the same session ends (Yahoo sometimes appends
 * the live price as an extra, off-grid bar).
 */
export function toChartCandles(raw: RawBar[], minutes: number, offsetSec: number, regular: { open: number; close: number } | null): Candle[] {
  const out: Candle[] = [];
  let lastStart = -Infinity;
  for (const q of [...raw].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    const start = q.date.getTime();
    const date = localStamp(q.date, offsetSec);
    const session = sessionOf(Number(date.slice(11, 13)) * 60 + Number(date.slice(14, 16)), regular);
    const prev = out[out.length - 1];
    // A short bar where sessions meet (a 9:00 pre-market hour that stops at 9:30) is kept on its own.
    if (prev && start < lastStart + minutes * 60_000 && prev.session === session) {
      prev.high = Math.max(prev.high, q.high);
      prev.low = Math.min(prev.low, q.low);
      prev.close = q.close;
      prev.volume += q.volume;
      continue;
    }
    out.push({ date, open: q.open, high: q.high, low: q.low, close: q.close, volume: q.volume, ...(session ? { session } : {}) });
    lastStart = start;
  }
  return out;
}

/** Sample bars for fixture mode: US hours from 4:00 to 20:00 New York time, weekdays, ending yesterday. */
function fixtureChart(ticker: string, interval: IntradayInterval, lastClose: number): Candle[] {
  let h = 2166136261;
  for (const ch of `${ticker}:${interval}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const step = INTERVAL_MINUTES[interval];
  const crypto = isCrypto(ticker);
  const regular = crypto ? null : { open: 570, close: 960 };
  const days: string[] = [];
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  const want = Math.min(LOOKBACK_DAYS[interval], interval === "1h" ? 120 : 40);
  while (days.length < want) {
    const wd = d.getUTCDay();
    if (crypto || (wd !== 0 && wd !== 6)) days.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  const from = crypto ? 0 : 240;
  const to = crypto ? 1440 : 1200;
  const out: Candle[] = [];
  let price = lastClose;
  for (const day of days) {
    for (let m = from; m < to; m += step) {
      // Hourly bars on a US stock start at 9:30 in the regular session, like the real feed.
      const minute = interval === "1h" && regular && m >= regular.open - 30 && m < regular.close ? m + 30 : m;
      if (minute >= to) break;
      const session = sessionOf(minute, regular);
      const quiet = session ? 0.35 : 1;
      const vol = 0.0012 * Math.sqrt(step) * quiet;
      const open = price;
      const close = open * (1 + (r() - 0.5) * 2 * vol);
      const high = Math.max(open, close) * (1 + r() * vol * 0.5);
      const low = Math.min(open, close) * (1 - r() * vol * 0.5);
      const volume = Math.round((session ? 4_000 : 40_000) * step * (0.5 + r()));
      out.push({ date: `${day} ${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`, open, high, low, close, volume, ...(session ? { session } : {}) });
      price = close;
    }
  }
  // End on the stock's last daily close, so every timeframe shows the same price.
  const k = lastClose / (out[out.length - 1]?.close || lastClose);
  return out.map((c) => ({ ...c, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k }));
}

/**
 * Intraday bars for the chart at one interval, pre-market and after hours included (tagged with
 * `session`). Cached in memory per ticker and interval for 30 seconds to 5 minutes.
 */
export async function loadChartIntraday(ticker: string, interval: IntradayInterval, lastClose: () => Promise<number>): Promise<IntradayChart> {
  const key = `${ticker}:${interval}`;
  const hit = chartCache.get(key);
  if (hit && Date.now() - hit.at < CHART_TTL_MS[interval]) return hit.data;

  if (dataMode() === "fixture") {
    const regular = isCrypto(ticker) ? null : { open: 570, close: 960 };
    const candles = fixtureChart(ticker, interval, await lastClose());
    // New York in winter; good enough for sample data.
    const offsetSec = regular ? -5 * 3600 : 0;
    const data: IntradayChart = { ticker, interval, candles, regular, utcOffsetMinutes: -offsetSec / 60, extended: extendedFromBars(candles, (s) => stampToIso(s, offsetSec)), source: "SAMPLE DATA: synthetic intraday bars, not real market data" };
    chartCache.set(key, { at: Date.now(), data });
    return data;
  }

  const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  let timer: ReturnType<typeof setTimeout> | undefined;
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let res: any;
  try {
    res = await Promise.race([
      yf.chart(ticker, { period1: new Date(Date.now() - LOOKBACK_DAYS[interval] * 86400_000), interval: YAHOO_INTERVAL[interval], includePrePost: true }, { validateResult: false }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    if (/429|too many requests|rate.?limit/i.test(msg)) throw new RateLimitedError("yahoo", new Date(Date.now() + 60_000));
    const notFound = /not found|no data found|delisted|404/i.test(msg);
    throw new ProviderError("yahoo", `${interval} bars for ${ticker} failed: ${msg.slice(0, 300)}`, notFound ? 404 : undefined);
  } finally {
    clearTimeout(timer);
  }
  const offsetSec = Number(res?.meta?.gmtoffset) || 0;
  const regular = isCrypto(ticker) ? null : regularMinutes(res?.meta?.currentTradingPeriod?.regular, offsetSec);
  const raw: RawBar[] = [];
  for (const q of (res?.quotes ?? []) as any[]) {
    const date = toDate(q?.date);
    if (!date || q.open == null || q.high == null || q.low == null || q.close == null) continue;
    raw.push({ date, open: q.open, high: q.high, low: q.low, close: q.close, volume: Number(q.volume) || 0 });
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */
  if (raw.length === 0) throw new ProviderError("yahoo", `no ${interval} bars found for ${ticker}.`, 404);
  const candles = toChartCandles(raw, INTERVAL_MINUTES[interval], offsetSec, regular);
  const data: IntradayChart = {
    ticker,
    interval,
    candles,
    regular,
    utcOffsetMinutes: -offsetSec / 60,
    extended: extendedFromBars(candles, (s) => stampToIso(s, offsetSec)),
    source: "Yahoo Finance intraday bars (unofficial, can lag)",
  };
  chartCache.set(key, { at: Date.now(), data });
  return data;
}

function toDate(v: unknown): Date | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(typeof v === "number" && v < 1e12 ? v * 1000 : (v as string));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Regular session open and close on the exchange's clock, from Yahoo's current trading period. US hours when it is missing. */
function regularMinutes(period: { start?: unknown; end?: unknown } | undefined, offsetSec: number): { open: number; close: number } {
  const start = toDate(period?.start);
  const end = toDate(period?.end);
  if (!start || !end || end <= start) return { open: 570, close: 960 };
  const minute = (d: Date) => Math.round((((d.getTime() / 1000 + offsetSec) % 86400) + 86400) % 86400 / 60);
  const open = minute(start);
  const close = minute(end) || 1440;
  return close > open ? { open, close } : { open: 570, close: 960 };
}

// ----- Pre-market and after-hours quote, for any timeframe -----

const quoteCache = new Map<string, { at: number; q: ExtendedQuote | null }>();

/** The pre-market or after-hours price, or null during the regular session and for markets without extended hours. */
export async function loadExtendedQuote(ticker: string, lastClose: () => Promise<number>): Promise<ExtendedQuote | null> {
  if (isCrypto(ticker)) return null;
  if (dataMode() === "fixture") return (await loadChartIntraday(ticker, "5m", lastClose)).extended;
  const hit = quoteCache.get(ticker);
  if (hit && Date.now() - hit.at < 60_000) return hit.q;
  const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  let timer: ReturnType<typeof setTimeout> | undefined;
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let q: any;
  try {
    q = await Promise.race([
      yf.quote(ticker, {}, { validateResult: false }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    if (/429|too many requests|rate.?limit/i.test(msg)) throw new RateLimitedError("yahoo", new Date(Date.now() + 60_000));
    throw new ProviderError("yahoo", `quote ${ticker} failed: ${msg.slice(0, 300)}`);
  } finally {
    clearTimeout(timer);
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const result = pickExtended(q);
  quoteCache.set(ticker, { at: Date.now(), q: result });
  return result;
}

/** Choose the newer of Yahoo's pre-market and post-market prices, if it is newer than the regular session's last trade. Exported for tests. */
export function pickExtended(q: Record<string, unknown> | null | undefined): ExtendedQuote | null {
  if (!q || q.marketState === "REGULAR") return null;
  const regularAt = toDate(q.regularMarketTime)?.getTime() ?? 0;
  const regularPrice = typeof q.regularMarketPrice === "number" ? q.regularMarketPrice : null;
  const options = (["pre", "post"] as const).flatMap((session) => {
    const price = q[`${session}MarketPrice`];
    const at = toDate(q[`${session}MarketTime`]);
    if (typeof price !== "number" || !Number.isFinite(price) || !at || at.getTime() <= regularAt) return [];
    const change = typeof q[`${session}MarketChange`] === "number" ? (q[`${session}MarketChange`] as number) : regularPrice !== null ? price - regularPrice : 0;
    const pct = typeof q[`${session}MarketChangePercent`] === "number" ? (q[`${session}MarketChangePercent`] as number) : regularPrice ? (change / regularPrice) * 100 : 0;
    return [{ session, price, change, changePct: pct, time: at.toISOString() }];
  });
  options.sort((a, b) => b.time.localeCompare(a.time));
  return options[0] ?? null;
}
