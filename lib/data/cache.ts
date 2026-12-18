// Fetch-and-store layer (spec 5.3). Everything fetched is written to SQLite and
// pages read only from SQLite. Each refresh function is safe to call repeatedly.
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { candles, earnings, earningsCalendar, newsItems, quotes, stocks } from "../db/schema";
import type { NewsItem } from "../types";
import { getProvider } from "./composite";

const DAY = 86400_000;

export function getStockByTicker(ticker: string) {
  return getDb().select().from(stocks).where(eq(stocks.ticker, ticker.toUpperCase())).get() ?? null;
}

export async function refreshProfile(ticker: string) {
  const p = await getProvider().getCompanyProfile(ticker);
  const db = getDb();
  const existing = getStockByTicker(ticker);
  const now = new Date().toISOString();
  if (existing) {
    db.update(stocks)
      .set({ name: p.name, exchange: p.exchange ?? null, sector: p.sector ?? null, industry: p.industry ?? null, profileFetchedAt: now })
      .where(eq(stocks.id, existing.id))
      .run();
  }
  return p;
}

export async function refreshQuote(stockId: number, ticker: string) {
  const q = await getProvider().getQuote(ticker);
  getDb().insert(quotes).values({ stockId, price: q.price, changePct: q.changePct, fetchedAt: q.fetchedAt }).run();
  return q;
}

/** Fetches daily candles. Full 5 years on first load, then only the gap since the last stored day. */
export async function refreshCandles(stockId: number, ticker: string) {
  const db = getDb();
  const lastRow = db.select({ date: candles.date }).from(candles).where(eq(candles.stockId, stockId)).orderBy(desc(candles.date)).limit(1).get();
  const to = new Date();
  const from = lastRow ? new Date(new Date(lastRow.date).getTime() - 3 * DAY) : new Date(to.getTime() - (5 * 365 + 10) * DAY);
  const rows = await getProvider().getDailyCandles(ticker, from, to);
  const insert = db.insert(candles);
  for (const c of rows) {
    insert
      .values({ stockId, ...c })
      .onConflictDoUpdate({ target: [candles.stockId, candles.date], set: { open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume } })
      .run();
  }
  return rows.length;
}

function upsertNews(items: NewsItem[], stockId: number | null) {
  const db = getDb();
  let added = 0;
  for (const n of items) {
    const r = db
      .insert(newsItems)
      .values({
        id: n.id,
        stockId,
        headline: n.headline,
        // Trim input (spec 6.4): only a 300-character summary is ever stored or sent to Claude.
        summary: n.summary.slice(0, 300),
        source: n.source,
        url: n.url,
        publishedAt: n.publishedAt,
      })
      .onConflictDoNothing()
      .run();
    added += r.changes;
  }
  return added;
}

/** Returns how many new items were stored (used to trigger re-scoring on new news). */
export async function refreshCompanyNews(stockId: number, ticker: string) {
  const to = new Date();
  const from = new Date(to.getTime() - 7 * DAY);
  const items = await getProvider().getCompanyNews(ticker, from, to);
  // Keep the newest 40 so a busy ticker does not flood the prompt.
  items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return upsertNews(items.slice(0, 40), stockId);
}

export async function refreshMarketNews() {
  const items = await getProvider().getMarketNews();
  items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return upsertNews(items.slice(0, 60), null);
}

export async function refreshEarnings(stockId: number, ticker: string) {
  const p = getProvider();
  const [hist, next] = await Promise.all([p.getEarningsHistory(ticker), p.getEarningsCalendar(ticker).catch(() => null)]);
  const db = getDb();
  for (const q of hist) {
    db.insert(earnings)
      .values({ stockId, ...q })
      .onConflictDoUpdate({
        target: [earnings.stockId, earnings.period],
        set: { epsActual: q.epsActual, epsEstimate: q.epsEstimate, revenueActual: q.revenueActual, revenueEstimate: q.revenueEstimate, reportDate: q.reportDate },
      })
      .run();
  }
  const now = new Date().toISOString();
  db.insert(earningsCalendar)
    .values({ stockId, nextReportDate: next?.nextReportDate ?? null, fetchedAt: now })
    .onConflictDoUpdate({ target: earningsCalendar.stockId, set: { nextReportDate: next?.nextReportDate ?? null, fetchedAt: now } })
    .run();
  return hist.length;
}

export interface IngestReport {
  ticker: string;
  ok: string[];
  failed: { step: string; error: string }[];
}

/** Fetches everything for one ticker. Steps fail independently so one bad endpoint does not block the rest. */
export async function ingestTicker(stockId: number, ticker: string): Promise<IngestReport> {
  const report: IngestReport = { ticker, ok: [], failed: [] };
  const steps: [string, () => Promise<unknown>][] = [
    ["quote", () => refreshQuote(stockId, ticker)],
    ["candles", () => refreshCandles(stockId, ticker)],
    ["news", () => refreshCompanyNews(stockId, ticker)],
    ["earnings", () => refreshEarnings(stockId, ticker)],
  ];
  for (const [name, fn] of steps) {
    try {
      await fn();
      report.ok.push(name);
    } catch (e) {
      report.failed.push({ step: name, error: (e as Error).message });
    }
  }
  return report;
}

// ---------- read helpers used by scoring and jobs ----------

export function loadCandles(stockId: number, sinceDays?: number) {
  const db = getDb();
  const where = sinceDays
    ? and(eq(candles.stockId, stockId), gte(candles.date, new Date(Date.now() - sinceDays * DAY).toISOString().slice(0, 10)))
    : eq(candles.stockId, stockId);
  return db.select().from(candles).where(where).orderBy(candles.date).all();
}

export function loadCompanyNews(stockId: number, days = 7) {
  const since = new Date(Date.now() - days * DAY).toISOString();
  return getDb()
    .select()
    .from(newsItems)
    .where(and(eq(newsItems.stockId, stockId), gte(newsItems.publishedAt, since)))
    .orderBy(desc(newsItems.publishedAt))
    .all();
}

export function loadMarketNews(hours = 36, limit = 50) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  return getDb()
    .select()
    .from(newsItems)
    .where(and(isNull(newsItems.stockId), gte(newsItems.publishedAt, since)))
    .orderBy(desc(newsItems.publishedAt))
    .limit(limit)
    .all();
}

export function latestQuote(stockId: number) {
  return getDb().select().from(quotes).where(eq(quotes.stockId, stockId)).orderBy(desc(quotes.fetchedAt)).limit(1).get() ?? null;
}

export function loadEarnings(stockId: number) {
  const db = getDb();
  const hist = db.select().from(earnings).where(eq(earnings.stockId, stockId)).orderBy(earnings.period).all().slice(-8);
  const next = db.select().from(earningsCalendar).where(eq(earningsCalendar.stockId, stockId)).get() ?? null;
  return { history: hist, nextReportDate: next?.nextReportDate ?? null };
}

export function pruneOldQuotes(keepDays = 30) {
  const cutoff = new Date(Date.now() - keepDays * DAY).toISOString();
  getDb().run(sql`DELETE FROM quotes WHERE fetched_at < ${cutoff}`);
}
