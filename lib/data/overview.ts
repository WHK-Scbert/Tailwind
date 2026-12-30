// Market page data: quotes for the heatmap stocks and headline gauges, and sector fund returns.
// Server only. Comes from Yahoo Finance whatever provider serves the rest of the app (it is the
// only one with batch quotes, market values and moving averages in one call), or from generated
// sample data in fixture mode. Kept for five minutes in memory and in doc_cache, so all accounts
// and server instances share one fetch; if Yahoo fails, the last stored copy is shown.
import YahooFinance from "yahoo-finance2";
import { BENCHMARK, GAUGES, SECTORS, UNIVERSE_TICKERS } from "../overview/universe";
import { periodReturns, type GaugeSnap, type SectorPerf, type StockSnap } from "../overview/compute";
import { nyToday } from "../market/hours";
import { dataMode } from "./composite";
import { getDoc, isFresh, putDoc } from "./docCache";
import { fixtureCandles } from "./fixture";
import { ProviderError, RateLimitedError } from "./provider";

export interface MarketOverview {
  stocks: StockSnap[];
  gauges: GaugeSnap[];
  sectors: SectorPerf[];
  benchmark: SectorPerf | null;
  fetchedAt: string;
  sample: boolean;
}

export interface OverviewResult {
  data: MarketOverview | null;
  /** Set when fresh data could not be fetched; `data` is then the last stored copy, if any. */
  error?: string;
  stale?: boolean;
}

const KIND = "market_overview";
const KEY = "v1";
const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 20_000;
const CHUNK = 50;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

let yf: InstanceType<typeof YahooFinance> | null = null;
const client = () => (yf ??= new YahooFinance({ suppressNotices: ["yahooSurvey"] }));
const LOOSE = { validateResult: false } as const;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function call<T>(what: string, fn: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([fn(), new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS)))]);
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    if (/429|too many requests|rate.?limit/i.test(msg)) throw new RateLimitedError("yahoo", new Date(Date.now() + 60_000));
    throw new ProviderError("yahoo", `${what} failed: ${msg.slice(0, 200)}`);
  } finally {
    clearTimeout(timer);
  }
}

async function yahooQuotes(symbols: string[]): Promise<Map<string, Any>> {
  const out = new Map<string, Any>();
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += CHUNK) chunks.push(symbols.slice(i, i + CHUNK));
  const results = await Promise.all(chunks.map((c) => call("quotes", () => client().quote(c, {}, LOOSE) as Promise<Any>)));
  for (const r of results) for (const q of Array.isArray(r) ? r : [r]) if (q?.symbol) out.set(q.symbol, q);
  return out;
}

async function yahooCloses(symbol: string, from: Date): Promise<[string, number][]> {
  const res: Any = await call(`history ${symbol}`, () => client().chart(symbol, { period1: from, period2: new Date(Date.now() + 86400_000), interval: "1d" }, LOOSE) as Promise<Any>);
  const offsetMs = (num(res?.meta?.gmtoffset) ?? 0) * 1000;
  const out: [string, number][] = [];
  for (const q of res?.quotes ?? []) {
    const close = num(q?.close);
    const d = q?.date ? new Date(q.date) : null;
    if (close === null || !d || Number.isNaN(d.getTime())) continue;
    const day = new Date(d.getTime() + offsetMs).toISOString().slice(0, 10);
    if (out.length && out[out.length - 1][0] === day) out[out.length - 1] = [day, close];
    else out.push([day, close]);
  }
  return out;
}

function snapFromYahoo(ticker: string, q: Any): StockSnap | null {
  const price = num(q?.regularMarketPrice);
  if (price === null) return null;
  return {
    ticker,
    name: String(q.shortName ?? q.longName ?? ticker),
    price,
    changePct: num(q.regularMarketChangePercent) ?? 0,
    marketCap: num(q.marketCap),
    avg50: num(q.fiftyDayAverage),
    avg200: num(q.twoHundredDayAverage),
    high52: num(q.fiftyTwoWeekHigh),
    low52: num(q.fiftyTwoWeekLow),
  };
}

function historyStart(today: string) {
  // Enough for one year back and the last close of the previous year.
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 380);
  return d;
}

async function fetchLive(): Promise<MarketOverview> {
  const today = nyToday();
  const from = historyStart(today);
  const funds = [...SECTORS.map((s) => s.etf), BENCHMARK];
  const [quotes, closes] = await Promise.all([
    yahooQuotes([...UNIVERSE_TICKERS, ...GAUGES.map((g) => g.symbol)]),
    Promise.all(funds.map((f) => yahooCloses(f, from).catch(() => [] as [string, number][]))),
  ]);
  const stocks = UNIVERSE_TICKERS.map((t) => snapFromYahoo(t, quotes.get(t))).filter((s): s is StockSnap => s !== null);
  if (stocks.length < UNIVERSE_TICKERS.length / 2) throw new ProviderError("yahoo", `only ${stocks.length} of ${UNIVERSE_TICKERS.length} quotes came back`);
  const gauges: GaugeSnap[] = [];
  for (const g of GAUGES) {
    const q = quotes.get(g.symbol);
    const price = num(q?.regularMarketPrice);
    if (price === null) continue;
    gauges.push({ ...g, price, changePct: num(q.regularMarketChangePercent) ?? 0, change: num(q.regularMarketChange) ?? 0 });
  }
  const perf = (i: number, sectorId: string, name: string, etf: string): SectorPerf => ({ sectorId, name, etf, ...periodReturns(closes[i], today) });
  return {
    stocks,
    gauges,
    sectors: SECTORS.map((s, i) => perf(i, s.id, s.name, s.etf)),
    benchmark: closes[funds.length - 1].length ? perf(funds.length - 1, "spy", "S&P 500 (SPY)", BENCHMARK) : null,
    fetchedAt: new Date().toISOString(),
    sample: false,
  };
}

/** Deterministic sample data built from the fixture provider's price paths. */
export function sampleOverview(now = new Date()): MarketOverview {
  const today = nyToday(now);
  const from = historyStart(today);
  const closesOf = (t: string): [string, number][] => fixtureCandles(t, from, now).map((c) => [c.date, c.close]);
  const avg = (xs: [string, number][], n: number) => (xs.length >= n ? xs.slice(-n).reduce((s, x) => s + x[1], 0) / n : null);
  const seed = (t: string) => [...t].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const stocks: StockSnap[] = UNIVERSE_TICKERS.map((t) => {
    const c = closesOf(t);
    const last = c[c.length - 1][1];
    const prev = c[c.length - 2][1];
    const year = c.slice(-252).map((x) => x[1]);
    return {
      ticker: t,
      name: `${t} (sample)`,
      price: last,
      changePct: ((last - prev) / prev) * 100,
      marketCap: (40 + (seed(t) % 2000)) * 1e9,
      avg50: avg(c, 50),
      avg200: avg(c, 200),
      high52: Math.max(...year),
      low52: Math.min(...year),
    };
  });
  const gauges: GaugeSnap[] = GAUGES.map((g) => {
    const c = fixtureCandles(g.symbol, new Date(now.getTime() - 10 * 86400_000), now);
    const scale = g.kind === "yield" ? 0.03 : g.symbol === "^VIX" ? 0.12 : 30;
    const last = c[c.length - 1].close * scale;
    const prev = c[c.length - 2].close * scale;
    return { ...g, price: last, change: last - prev, changePct: ((last - prev) / prev) * 100 };
  });
  return {
    stocks,
    gauges,
    sectors: SECTORS.map((s) => ({ sectorId: s.id, name: s.name, etf: s.etf, ...periodReturns(closesOf(s.etf), today) })),
    benchmark: { sectorId: "spy", name: "S&P 500 (SPY)", etf: BENCHMARK, ...periodReturns(closesOf(BENCHMARK), today) },
    fetchedAt: now.toISOString(),
    sample: true,
  };
}

let memo: { at: number; data: MarketOverview } | null = null;
let inflight: Promise<MarketOverview> | null = null;

export async function marketOverview(): Promise<OverviewResult> {
  if (dataMode() === "fixture") return { data: sampleOverview() };
  if (memo && Date.now() - memo.at < TTL_MS) return { data: memo.data };
  const stored = await getDoc<MarketOverview>(KIND, KEY).catch(() => null);
  if (stored && isFresh(stored, TTL_MS)) {
    memo = { at: new Date(stored.fetchedAt).getTime(), data: stored.data };
    return { data: stored.data };
  }
  try {
    inflight ??= fetchLive().finally(() => (inflight = null));
    const data = await inflight;
    memo = { at: Date.now(), data };
    await putDoc(KIND, KEY, data).catch((e) => console.warn("[overview] could not store:", (e as Error).message));
    return { data };
  } catch (e) {
    const error = e instanceof RateLimitedError ? "Yahoo Finance is rate limiting requests. Try again in a minute." : (e as Error).message;
    console.warn("[overview] fetch failed:", error);
    return { data: stored?.data ?? null, error, stale: Boolean(stored) };
  }
}
