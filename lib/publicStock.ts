// What a public stock page (/stock/AAPL for a visitor) shows: price, chart, score with its top
// drivers, key figures and the opening of the AI analysis. Database only, like the landing page:
// no call to a data provider or to Claude, so a visitor or a search crawler costs nothing.
// It never reads anything tied to an account. Server only.
import { cache } from "react";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "./db";
import { candles, newsItems, quotes, stocks } from "./db/schema";
import { exposuresFor, isScoreStale, latestAnalysis, latestScore } from "./queries";
import { getDoc } from "./data/docCache";
import { dataMode } from "./data/composite";
import { fixtureFundamentals } from "./data/fixture";
import { FUNDAMENTALS_DOC } from "./data/fundamentals";
import { isCrypto, validTicker } from "./asset";
import type { LandingBar } from "./landing";
import type { Fundamentals } from "./types";

const DAYS = 400;
const DRIVERS = 3;

export interface PublicKeyStat {
  label: string;
  value: string;
}

export interface PublicStock {
  ticker: string;
  name: string;
  exchange: string | null;
  sector: string | null;
  industry: string | null;
  crypto: boolean;
  price: number | null;
  changePct: number | null;
  priceAt: string | null;
  bars: LandingBar[];
  score: {
    outlook: number;
    market: number;
    news: number;
    technical: number;
    earnings: number;
    confidence: string;
    reason: string;
    runAt: string;
    stale: boolean;
  } | null;
  /** The factors that move the stock most, heaviest first. */
  drivers: { factor: string; weight: number; reason: string | null }[];
  stats: PublicKeyStat[];
  /** Date of the stored fundamentals behind some of the stats, when there are any. */
  statsAt: string | null;
  /** The opening of the AI analysis, and how much more a member can read. */
  analysis: { thesis: string; runAt: string; bull: number; bear: number; watch: number; factors: number } | null;
  headlines: { headline: string; source: string; url: string; publishedAt: string }[];
}

const pct = (n: number | null | undefined, digits = 1) => (n === null || n === undefined || !Number.isFinite(n) ? null : `${n >= 0 ? "" : "−"}${Math.abs(n * 100).toFixed(digits)}%`);
const money = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const big = (n: number | null | undefined) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const a = Math.abs(n);
  const [d, u] = a >= 1e12 ? [1e12, "T"] : a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  return `$${(n / d).toFixed(2)}${u}`;
};
const ratio = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : n.toFixed(1));
const webLink = (url: string) => /^https?:\/\//i.test(url);

/** Fundamentals as last stored by a member's visit (or the offline sample set). Never fetched here. */
async function storedFundamentals(ticker: string): Promise<{ data: Fundamentals; at: string } | null> {
  if (dataMode() === "fixture") {
    const data = fixtureFundamentals(ticker);
    return { data, at: data.fetchedAt };
  }
  const doc = await getDoc<Fundamentals>(FUNDAMENTALS_DOC, ticker);
  return doc ? { data: doc.data, at: doc.fetchedAt } : null;
}

function keyStats(bars: LandingBar[], f: Fundamentals | null, crypto: boolean): PublicKeyStat[] {
  const out: PublicKeyStat[] = [];
  const add = (label: string, value: string | null) => {
    if (value !== null) out.push({ label, value });
  };
  if (f && !crypto) {
    add("Market cap", big(f.valuation.marketCap));
    add("P/E (trailing)", ratio(f.valuation.trailingPE));
    add("P/E (forward)", ratio(f.valuation.forwardPE));
    add("Revenue growth", pct(f.growth.revenueGrowth));
    add("Profit margin", pct(f.margins.profitMargin));
    add("Dividend yield", f.returns.dividendYield ? pct(f.returns.dividendYield, 2) : null);
  }
  const year = bars.slice(-252);
  if (year.length >= 20) {
    add("52-week high", money(Math.max(...year.map((b) => b[2]))));
    add("52-week low", money(Math.min(...year.map((b) => b[3]))));
    const first = year[0][4];
    const last = year[year.length - 1][4];
    if (first) add(year.length >= 240 ? "1-year return" : `Return since ${year[0][0]}`, pct((last - first) / first));
    const vols = bars.slice(-30).map((b) => b[5]).filter((v) => v > 0);
    if (vols.length) {
      const avg = vols.reduce((a, b) => a + b, 0) / vols.length;
      add("Avg. volume (30 days)", avg >= 1e6 ? `${(avg / 1e6).toFixed(2)}M` : `${Math.round(avg / 1e3)}K`);
    }
  }
  return out.slice(0, 8);
}

/** One stock's public page, or null when the ticker is not stored. Cached per request (page and metadata share it). */
export const publicStock = cache(async (raw: string): Promise<PublicStock | null> => {
  const ticker = raw.toUpperCase();
  if (!validTicker(ticker)) return null;
  const db = await getDb();
  const [stock] = await db.select().from(stocks).where(eq(stocks.ticker, ticker));
  if (!stock) return null;
  const crypto = isCrypto(stock.ticker);
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString().slice(0, 10);
  const [rows, [quote], score, exposures, analysisRow, fundamentals, news] = await Promise.all([
    db
      .select({ date: candles.date, open: candles.open, high: candles.high, low: candles.low, close: candles.close, volume: candles.volume })
      .from(candles)
      .where(and(eq(candles.stockId, stock.id), gte(candles.date, since)))
      .orderBy(candles.date),
    db.select().from(quotes).where(eq(quotes.stockId, stock.id)).orderBy(desc(quotes.fetchedAt), desc(quotes.id)).limit(1),
    latestScore(stock.id),
    exposuresFor(stock.id),
    latestAnalysis(stock.id),
    storedFundamentals(stock.ticker),
    db
      .select({ headline: newsItems.headline, source: newsItems.source, url: newsItems.url, publishedAt: newsItems.publishedAt })
      .from(newsItems)
      .where(eq(newsItems.stockId, stock.id))
      .orderBy(desc(newsItems.publishedAt))
      .limit(5),
  ]);
  const bars: LandingBar[] = rows.map((c) => [c.date, c.open, c.high, c.low, c.close, c.volume ?? 0]);

  let price: number | null = quote?.price ?? null;
  let changePct: number | null = quote?.changePct ?? null;
  let priceAt: string | null = quote?.fetchedAt ?? null;
  if (price === null && bars.length) {
    const last = bars[bars.length - 1];
    const prev = bars[bars.length - 2];
    price = last[4];
    changePct = prev && prev[4] ? ((last[4] - prev[4]) / prev[4]) * 100 : null;
    priceAt = last[0];
  }

  let analysis: PublicStock["analysis"] = null;
  if (analysisRow) {
    try {
      const c = JSON.parse(analysisRow.contentJson) as { thesis_today?: string; bull_points?: unknown[]; bear_points?: unknown[]; watch_next?: unknown[]; factor_links?: unknown[] };
      if (c.thesis_today)
        analysis = {
          thesis: c.thesis_today,
          runAt: analysisRow.runAt,
          bull: c.bull_points?.length ?? 0,
          bear: c.bear_points?.length ?? 0,
          watch: c.watch_next?.length ?? 0,
          factors: c.factor_links?.length ?? 0,
        };
    } catch {}
  }

  return {
    ticker: stock.ticker,
    name: stock.name,
    exchange: stock.exchange,
    sector: stock.sector,
    industry: stock.industry,
    crypto,
    price,
    changePct,
    priceAt,
    bars,
    score: score
      ? {
          outlook: score.outlook,
          market: score.marketExposure,
          news: score.news,
          technical: score.technical,
          earnings: score.earnings,
          confidence: score.confidence,
          reason: score.oneLineReason,
          runAt: score.runAt,
          stale: isScoreStale(score),
        }
      : null,
    drivers: exposures.slice(0, DRIVERS).map((e) => ({ factor: e.factor, weight: e.weight, reason: e.reason })),
    stats: keyStats(bars, fundamentals?.data ?? null, crypto),
    statsAt: fundamentals && !crypto ? fundamentals.at : null,
    analysis,
    headlines: news.filter((n) => webLink(n.url)).slice(0, 4),
  };
});

/** Every stored ticker with enough price history to make a useful page, for the sitemap. */
export async function publicTickers(): Promise<{ ticker: string; updated: string | null }[]> {
  const db = await getDb();
  const rows = await db
    .select({ ticker: stocks.ticker, bars: sql<number>`count(${candles.date})`.mapWith(Number), updated: sql<string | null>`max(${candles.date})` })
    .from(stocks)
    .leftJoin(candles, eq(candles.stockId, stocks.id))
    .groupBy(stocks.ticker)
    .orderBy(stocks.ticker);
  return rows.filter((r) => r.bars >= 20).map((r) => ({ ticker: r.ticker, updated: r.updated }));
}

/** Other stored stocks to link to from a public page, so crawlers and visitors can move between pages. */
export async function relatedTickers(ticker: string, sector: string | null, limit = 6): Promise<{ ticker: string; name: string }[]> {
  const db = await getDb();
  const rows = await db.select({ ticker: stocks.ticker, name: stocks.name, sector: stocks.sector }).from(stocks).orderBy(stocks.sortOrder, stocks.id).limit(200);
  const others = rows.filter((r) => r.ticker !== ticker);
  const same = others.filter((r) => sector && r.sector === sector);
  const rest = others.filter((r) => !(sector && r.sector === sector));
  return [...same, ...rest].slice(0, limit).map(({ ticker, name }) => ({ ticker, name }));
}
