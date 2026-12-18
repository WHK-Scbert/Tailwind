// Fetch-and-store layer (spec 5.3). Everything fetched is written to the database and
// pages read only from the database. Each refresh function is safe to call repeatedly.
import { and, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { candles, earnings, earningsCalendar, newsItems, quotes, stocks } from "../db/schema";
import type { NewsItem } from "../types";
import { getProvider } from "./composite";

const DAY = 86400_000;

export async function getStockByTicker(ticker: string) {
  const [row] = await (await getDb()).select().from(stocks).where(eq(stocks.ticker, ticker.toUpperCase()));
  return row ?? null;
}

/** Rows per INSERT. Each round trip to a hosted database costs time, so writes go in batches. */
const CHUNK = 500;

export async function refreshProfile(ticker: string) {
  const p = await getProvider().getCompanyProfile(ticker);
  const db = await getDb();
  const existing = await getStockByTicker(ticker);
  const now = new Date().toISOString();
  if (existing) {
    await db
      .update(stocks)
      .set({ name: p.name, exchange: p.exchange ?? null, sector: p.sector ?? null, industry: p.industry ?? null, profileFetchedAt: now })
      .where(eq(stocks.id, existing.id));
  }
  return p;
}

export async function refreshQuote(stockId: number, ticker: string) {
  const q = await getProvider().getQuote(ticker);
  await (await getDb()).insert(quotes).values({ stockId, price: q.price, changePct: q.changePct, fetchedAt: q.fetchedAt });
  return q;
}

/** Fetches daily candles. Full 5 years on first load, then only the gap since the last stored day. */
export async function refreshCandles(stockId: number, ticker: string) {
  const db = await getDb();
  const [lastRow] = await db.select({ date: candles.date }).from(candles).where(eq(candles.stockId, stockId)).orderBy(desc(candles.date)).limit(1);
  const to = new Date();
  const from = lastRow ? new Date(new Date(lastRow.date).getTime() - 3 * DAY) : new Date(to.getTime() - (5 * 365 + 10) * DAY);
  const rows = await getProvider().getDailyCandles(ticker, from, to);
  // A provider can return the same day twice; one statement must not touch a row twice.
  const byDate = new Map(rows.map((c) => [c.date, { stockId, ...c }]));
  const values = [...byDate.values()];
  for (let i = 0; i < values.length; i += CHUNK) {
    await db
      .insert(candles)
      .values(values.slice(i, i + CHUNK))
      .onConflictDoUpdate({
        target: [candles.stockId, candles.date],
        set: { open: sql`excluded.open`, high: sql`excluded.high`, low: sql`excluded.low`, close: sql`excluded.close`, volume: sql`excluded.volume` },
      });
  }
  return rows.length;
}

async function upsertNews(items: NewsItem[], stockId: number | null) {
  if (!items.length) return 0;
  const db = await getDb();
  const added = await db
    .insert(newsItems)
    .values(
      items.map((n) => ({
        id: n.id,
        stockId,
        headline: n.headline,
        // Trim input (spec 6.4): only a 300-character summary is ever stored or sent to Claude.
        summary: n.summary.slice(0, 300),
        source: n.source,
        url: n.url,
        publishedAt: n.publishedAt,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: newsItems.id });
  return added.length;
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
  const db = await getDb();
  const byPeriod = new Map(hist.map((q) => [q.period, { stockId, ...q }]));
  if (byPeriod.size) {
    await db
      .insert(earnings)
      .values([...byPeriod.values()])
      .onConflictDoUpdate({
        target: [earnings.stockId, earnings.period],
        set: {
          epsActual: sql`excluded.eps_actual`,
          epsEstimate: sql`excluded.eps_estimate`,
          revenueActual: sql`excluded.revenue_actual`,
          revenueEstimate: sql`excluded.revenue_estimate`,
          reportDate: sql`excluded.report_date`,
        },
      });
  }
  const now = new Date().toISOString();
  await db
    .insert(earningsCalendar)
    .values({ stockId, nextReportDate: next?.nextReportDate ?? null, fetchedAt: now })
    .onConflictDoUpdate({ target: earningsCalendar.stockId, set: { nextReportDate: next?.nextReportDate ?? null, fetchedAt: now } });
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

export async function loadCandles(stockId: number, sinceDays?: number) {
  const db = await getDb();
  const where = sinceDays
    ? and(eq(candles.stockId, stockId), gte(candles.date, new Date(Date.now() - sinceDays * DAY).toISOString().slice(0, 10)))
    : eq(candles.stockId, stockId);
  return db.select().from(candles).where(where).orderBy(candles.date);
}

export async function loadCompanyNews(stockId: number, days = 7) {
  const since = new Date(Date.now() - days * DAY).toISOString();
  return (await getDb())
    .select()
    .from(newsItems)
    .where(and(eq(newsItems.stockId, stockId), gte(newsItems.publishedAt, since)))
    .orderBy(desc(newsItems.publishedAt), newsItems.id);
}

export async function loadMarketNews(hours = 36, limit = 50) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  return (await getDb())
    .select()
    .from(newsItems)
    .where(and(isNull(newsItems.stockId), gte(newsItems.publishedAt, since)))
    .orderBy(desc(newsItems.publishedAt), newsItems.id)
    .limit(limit);
}

export async function latestQuote(stockId: number) {
  const [row] = await (await getDb()).select().from(quotes).where(eq(quotes.stockId, stockId)).orderBy(desc(quotes.fetchedAt), desc(quotes.id)).limit(1);
  return row ?? null;
}

export async function loadEarnings(stockId: number) {
  const db = await getDb();
  const hist = (await db.select().from(earnings).where(eq(earnings.stockId, stockId)).orderBy(earnings.period)).slice(-8);
  const [next] = await db.select().from(earningsCalendar).where(eq(earningsCalendar.stockId, stockId));
  return { history: hist, nextReportDate: next?.nextReportDate ?? null };
}

export async function pruneOldQuotes(keepDays = 30) {
  const cutoff = new Date(Date.now() - keepDays * DAY).toISOString();
  await (await getDb()).delete(quotes).where(lt(quotes.fetchedAt, cutoff));
}
