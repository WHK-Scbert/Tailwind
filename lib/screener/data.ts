// The screener's data: the universe (S&P 500 plus every stock anyone follows), kept in the table
// screener_rows and refreshed in two speeds:
// - quotes: one Yahoo call per 100 tickers, so the whole universe takes a few seconds;
// - detail: fundamentals and a year of candles, two calls per stock, so it fills in a slice at a
//   time (on page loads, in the scheduler, or all at once with `npm run screener:refresh`).
// In sample mode (MARKET_DATA_PROVIDER=fixture) every figure is made up locally; nothing leaves
// the machine. Server only.
import { inArray, sql } from "drizzle-orm";
import { isCrypto } from "../asset";
import { getDb } from "../db";
import { screenerRows } from "../db/schema";
import { dataMode, getProvider } from "../data/composite";
import { fixtureCandles, fixtureFundamentals } from "../data/fixture";
import { getFundamentals, getQuotesBatch } from "../data/yahoo";
import { RateLimitedError } from "../data/provider";
import { isMarketOpen } from "../market/hours";
import { allStocks } from "../queries";
import { gicsSector, mergeValues, valuesFromCandles, valuesFromFundamentals, valuesFromQuote, type Values } from "./compute";
import { SP500 } from "./sp500";
import type { ScreenerRow } from "./types";

const QUOTE_CHUNK = 100;
/** Quotes go stale after 15 minutes while the US market is open, otherwise after 6 hours. */
const quoteMaxAgeMs = () => (isMarketOpen() ? 15 * 60_000 : 6 * 3600_000);
/** Fundamentals and candle figures are refreshed once a day. */
const DETAIL_MAX_AGE_MS = 20 * 3600_000;
const DETAIL_CONCURRENCY = 4;

interface UniverseItem {
  ticker: string;
  name: string;
  sector: string;
  industry: string;
}

/** S&P 500 members, plus stocks on anyone's watchlist that are not in it. No cryptocurrencies. */
export async function universe(): Promise<UniverseItem[]> {
  const out = new Map<string, UniverseItem>();
  for (const [ticker, name, sector, industry] of SP500) out.set(ticker, { ticker, name, sector, industry });
  for (const s of await allStocks()) {
    if (isCrypto(s.ticker) || out.has(s.ticker)) continue;
    out.set(s.ticker, { ticker: s.ticker, name: s.name, sector: gicsSector(s.sector), industry: s.industry ?? "" });
  }
  return [...out.values()];
}

const parse = (j: string | null): Values | null => {
  if (!j) return null;
  try {
    return JSON.parse(j) as Values;
  } catch {
    return null;
  }
};

export interface ScreenerData {
  rows: ScreenerRow[];
  total: number;
  /** Rows that have fundamentals and candle figures. */
  detailed: number;
  quotesAt: string | null;
  sample: boolean;
}

/** Every stored row, merged. One query. */
export async function loadScreener(): Promise<ScreenerData> {
  const stored = await (await getDb()).select().from(screenerRows);
  let quotesAt: string | null = null;
  let detailed = 0;
  const rows: ScreenerRow[] = stored.map((r) => {
    if (r.quoteAt && (!quotesAt || r.quoteAt > quotesAt)) quotesAt = r.quoteAt;
    if (r.detailAt) detailed++;
    return { ticker: r.ticker, name: r.name, sector: r.sector, industry: r.industry, v: mergeValues(parse(r.detailJson), parse(r.quoteJson)), quoteAt: r.quoteAt, detailAt: r.detailAt };
  });
  rows.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return { rows, total: rows.length, detailed, quotesAt, sample: dataMode() === "fixture" };
}

// ---- Fetching -----------------------------------------------------------------------------

/** Sample quote: the last two sample candles. */
function sampleQuote(ticker: string): Values {
  const c = fixtureCandles(ticker, new Date(Date.now() - 400 * 86400_000), new Date());
  const f = fixtureFundamentals(ticker);
  const last = c[c.length - 1];
  const prev = c[c.length - 2];
  const avgVol = c.slice(-63).reduce((s, x) => s + x.volume, 0) / Math.min(63, c.length);
  return {
    ...valuesFromQuote({
      regularMarketPrice: last.close,
      regularMarketChangePercent: ((last.close - prev.close) / prev.close) * 100,
      marketCap: f.valuation.marketCap,
      averageDailyVolume3Month: avgVol,
      regularMarketVolume: last.volume,
      trailingAnnualDividendYield: f.returns.dividendYield,
      trailingPE: f.valuation.trailingPE,
      forwardPE: f.valuation.forwardPE,
      priceToBook: f.valuation.priceToBook,
    }),
  };
}

async function fetchQuotes(tickers: string[]): Promise<Map<string, Values>> {
  const out = new Map<string, Values>();
  if (dataMode() === "fixture") {
    for (const t of tickers) out.set(t, sampleQuote(t));
    return out;
  }
  for (let i = 0; i < tickers.length; i += QUOTE_CHUNK) {
    const chunk = tickers.slice(i, i + QUOTE_CHUNK);
    for (const q of await getQuotesBatch(chunk)) out.set(String(q.symbol).toUpperCase(), valuesFromQuote(q));
  }
  return out;
}

/** Fundamentals plus candle figures for one stock. Either half may fail; the other is still kept. */
async function fetchDetail(ticker: string): Promise<Values | null> {
  const to = new Date();
  const from = new Date(to.getTime() - 400 * 86400_000);
  if (dataMode() === "fixture") {
    return { ...valuesFromFundamentals(fixtureFundamentals(ticker)), ...valuesFromCandles(fixtureCandles(ticker, from, to), to) };
  }
  const [f, c] = await Promise.allSettled([getFundamentals(ticker), getProvider().getDailyCandles(ticker, from, to)]);
  for (const r of [f, c]) if (r.status === "rejected" && r.reason instanceof RateLimitedError) throw r.reason;
  if (f.status === "rejected" && c.status === "rejected") return null;
  return {
    ...(f.status === "fulfilled" ? valuesFromFundamentals(f.value) : {}),
    ...(c.status === "fulfilled" ? valuesFromCandles(c.value, to) : {}),
  };
}

// ---- Refreshing ---------------------------------------------------------------------------

/** Insert every universe member that has no row yet, so names and sectors show at once. */
async function seedRows(items: UniverseItem[]) {
  const db = await getDb();
  for (let i = 0; i < items.length; i += 250) {
    await db
      .insert(screenerRows)
      .values(items.slice(i, i + 250).map((u) => ({ ticker: u.ticker, name: u.name, sector: u.sector, industry: u.industry })))
      .onConflictDoUpdate({ target: screenerRows.ticker, set: { name: sql`excluded.name`, sector: sql`excluded.sector`, industry: sql`excluded.industry` } });
  }
}

/** Fetch quotes for the whole universe and store them. Returns how many came back. */
export async function refreshScreenerQuotes(): Promise<number> {
  const items = await universe();
  await seedRows(items);
  const got = await fetchQuotes(items.map((u) => u.ticker));
  const now = new Date().toISOString();
  const db = await getDb();
  const byTicker = new Map(items.map((u) => [u.ticker, u]));
  const values = [...got.entries()].map(([ticker, v]) => {
    const u = byTicker.get(ticker);
    return { ticker, name: u?.name ?? ticker, sector: u?.sector ?? "Other", industry: u?.industry ?? "", quoteJson: JSON.stringify(v), quoteAt: now };
  });
  for (let i = 0; i < values.length; i += 250) {
    await db
      .insert(screenerRows)
      .values(values.slice(i, i + 250))
      .onConflictDoUpdate({ target: screenerRows.ticker, set: { quoteJson: sql`excluded.quote_json`, quoteAt: sql`excluded.quote_at` } });
  }
  return values.length;
}

/**
 * Fill in fundamentals and candle figures for the stocks that have none or the oldest, until
 * `limit` stocks are done or `budgetMs` has passed. Returns how many were stored.
 */
export async function refreshScreenerDetail({ limit = 60, budgetMs = 40_000 }: { limit?: number; budgetMs?: number } = {}): Promise<number> {
  const deadline = Date.now() + budgetMs;
  const db = await getDb();
  const cutoff = new Date(Date.now() - DETAIL_MAX_AGE_MS).toISOString();
  const due = (await db.select({ ticker: screenerRows.ticker, detailAt: screenerRows.detailAt }).from(screenerRows))
    .filter((r) => !r.detailAt || r.detailAt < cutoff)
    .sort((a, b) => (a.detailAt ?? "").localeCompare(b.detailAt ?? "") || a.ticker.localeCompare(b.ticker))
    .slice(0, limit)
    .map((r) => r.ticker);
  const done: { ticker: string; detailJson: string; detailAt: string }[] = [];
  let next = 0;
  let stop = false;
  const worker = async () => {
    while (!stop && next < due.length && Date.now() < deadline) {
      const ticker = due[next++];
      try {
        const v = await fetchDetail(ticker);
        // Stamp even an empty answer, so a ticker Yahoo cannot serve does not block the queue.
        done.push({ ticker, detailJson: JSON.stringify(v ?? {}), detailAt: new Date().toISOString() });
      } catch (e) {
        if (e instanceof RateLimitedError) stop = true;
      }
    }
  };
  await Promise.all(Array.from({ length: DETAIL_CONCURRENCY }, worker));
  if (done.length) {
    // One statement for the whole slice: UPDATE ... FROM (VALUES ...).
    const tuples = sql.join(
      done.map((d) => sql`(${d.ticker}, ${d.detailJson}, ${d.detailAt})`),
      sql`, `,
    );
    await db.execute(sql`UPDATE screener_rows AS s SET detail_json = v.j, detail_at = v.t FROM (VALUES ${tuples}) AS v(k, j, t) WHERE s.ticker = v.k`);
  }
  return done.length;
}

let inFlight: Promise<unknown> | null = null;

/** True when the stored quotes are missing or older than the limit. */
export function quotesStale(quotesAt: string | null, now = Date.now()): boolean {
  return !quotesAt || now - Date.parse(quotesAt) > quoteMaxAgeMs();
}

/**
 * Bring the screener up to date as far as the time budget allows. Only one runs at a time in a
 * process; a second caller waits for the first. Errors are logged, not thrown: the screener keeps
 * showing what is stored.
 */
export function ensureScreenerFresh(opts: { detailLimit?: number; budgetMs?: number } = {}): Promise<unknown> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const started = Date.now();
    const budgetMs = opts.budgetMs ?? 40_000;
    try {
      const { quotesAt, total } = await loadScreenerMeta();
      if (!total || quotesStale(quotesAt)) await refreshScreenerQuotes();
      const left = budgetMs - (Date.now() - started);
      if (left > 2000) await refreshScreenerDetail({ limit: opts.detailLimit ?? 60, budgetMs: left });
    } catch (e) {
      console.warn("[screener] refresh failed:", (e as Error).message);
    }
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function loadScreenerMeta(): Promise<{ quotesAt: string | null; total: number }> {
  const [r] = await (await getDb())
    .select({ quotesAt: sql<string | null>`max(${screenerRows.quoteAt})`, total: sql`count(*)`.mapWith(Number) })
    .from(screenerRows);
  return { quotesAt: r?.quotesAt ?? null, total: r?.total ?? 0 };
}

/** For tests: rows for some tickers. */
export async function screenerRowsFor(tickers: string[]) {
  return (await getDb()).select().from(screenerRows).where(inArray(screenerRows.ticker, tickers));
}
