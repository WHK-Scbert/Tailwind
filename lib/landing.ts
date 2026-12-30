// What the public front page shows: price history for a few stocks and the latest headlines.
// Database only: no call to a data provider or to Claude. With an empty database it falls back
// to an invented series, which the page labels as a sample.
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { candles, newsItems, stocks } from "./db/schema";

/** [date, open, high, low, close, volume] */
export type LandingBar = [string, number, number, number, number, number];

export interface LandingSymbol {
  ticker: string;
  name: string;
  bars: LandingBar[];
  sample?: boolean;
}

export interface LandingNews {
  id: string;
  headline: string;
  summary: string;
  source: string;
  /** Empty when the item has no page to open (sample data). */
  url: string;
  publishedAt: string;
  ticker: string | null;
}

/** One row of the trending cards and the gainers and losers lists. */
export interface LandingMover {
  ticker: string;
  name: string;
  last: number;
  /** Last close against the one before it, in percent. */
  pct: number;
  closes: number[];
  /** Invented data: there is no stock page to open. */
  sample?: boolean;
}

export interface LandingData {
  symbols: LandingSymbol[];
  movers: LandingMover[];
  news: LandingNews[];
}

const SYMBOLS = 6;
const DAYS = 420;
const MIN_BARS = 40;
const LISTED = 60;
const SPARK = 30;

/** An invented price series, the same on every load, for a site with nothing stored yet. */
export function sampleSymbol(): LandingSymbol {
  let seed = 20260117;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bars: LandingBar[] = [];
  let close = 84;
  const day = new Date(Date.UTC(2026, 0, 2));
  while (bars.length < 260) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    const open = close * (1 + (rnd() - 0.5) * 0.012);
    close = Math.max(5, open * (1 + (rnd() - 0.47) * 0.034));
    const high = Math.max(open, close) * (1 + rnd() * 0.012);
    const low = Math.min(open, close) * (1 - rnd() * 0.012);
    const r = (n: number) => Math.round(n * 100) / 100;
    bars.push([day.toISOString().slice(0, 10), r(open), r(high), r(low), r(close), Math.round(2e6 + rnd() * 6e6)]);
  }
  return { ticker: "ALFA", name: "Sample Semiconductor Co.", bars, sample: true };
}

const webLink = (url: string) => /^https?:\/\//i.test(url);

export async function landingData(): Promise<LandingData> {
  const db = await getDb();
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString().slice(0, 10);
  const listed = await db.select({ id: stocks.id, ticker: stocks.ticker, name: stocks.name }).from(stocks).orderBy(stocks.sortOrder, stocks.id).limit(LISTED);
  const ids = listed.map((s) => s.id);
  const [rows, newsRows] = await Promise.all([
    ids.length
      ? db
          .select({ stockId: candles.stockId, date: candles.date, open: candles.open, high: candles.high, low: candles.low, close: candles.close, volume: candles.volume })
          .from(candles)
          .where(and(inArray(candles.stockId, ids), gte(candles.date, since)))
          .orderBy(candles.date)
      : Promise.resolve([]),
    db
      .select({ id: newsItems.id, headline: newsItems.headline, summary: newsItems.summary, source: newsItems.source, url: newsItems.url, publishedAt: newsItems.publishedAt, ticker: stocks.ticker })
      .from(newsItems)
      .leftJoin(stocks, eq(stocks.id, newsItems.stockId))
      .orderBy(desc(newsItems.publishedAt))
      .limit(40),
  ]);

  const byStock = new Map<number, LandingBar[]>();
  for (const c of rows) {
    const list = byStock.get(c.stockId) ?? [];
    list.push([c.date, c.open, c.high, c.low, c.close, c.volume ?? 0]);
    byStock.set(c.stockId, list);
  }
  const symbols = listed
    .map((s): LandingSymbol => ({ ticker: s.ticker, name: s.name, bars: byStock.get(s.id) ?? [] }))
    .filter((s) => s.bars.length >= MIN_BARS)
    .slice(0, SYMBOLS);

  // One headline once, even when two stocks carry it.
  const seen = new Set<string>();
  const news: LandingNews[] = [];
  for (const n of newsRows) {
    const key = n.headline.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    news.push({ ...n, url: webLink(n.url) ? n.url : "", summary: n.summary.slice(0, 220), ticker: n.ticker ?? null });
    if (news.length === 12) break;
  }
  const shown = symbols.length ? symbols : [sampleSymbol()];
  const source = symbols.length ? listed.map((s) => ({ ticker: s.ticker, name: s.name, bars: byStock.get(s.id) ?? [] })) : shown;
  const movers = source
    .filter((s) => s.bars.length >= 2)
    .map((s): LandingMover => {
      const last = s.bars[s.bars.length - 1][4];
      const prev = s.bars[s.bars.length - 2][4];
      return { ticker: s.ticker, name: s.name, last, pct: prev ? ((last - prev) / prev) * 100 : 0, closes: s.bars.slice(-SPARK).map((b) => b[4]), ...(symbols.length ? {} : { sample: true }) };
    });
  return { symbols: shown, movers, news };
}
