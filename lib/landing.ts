// What the public front page shows: price history for a few stocks and the latest headlines.
// Database only: no call to a data provider or to Claude. With an empty database it falls back
// to an invented series, which the page labels as a sample.
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { candles, newsItems, stockScores, stocks } from "./db/schema";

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
}

/** One market force behind a stock's score: today's factor score and how much the stock leans on it. */
export interface LandingForce {
  factor: string;
  /** Today's factor score, −5 to +5. */
  score: number;
  /** How much this stock depends on the factor, 0 to 1. */
  weight: number;
}

/** A stored stock score, broken down the way the stock page shows it. Shown in the hero. */
export interface LandingFeatured {
  ticker: string;
  name: string;
  last: number | null;
  pct: number | null;
  outlook: number;
  parts: { label: string; score: number }[];
  forces: LandingForce[];
  reason: string;
  confidence: string;
  runAt: string;
  /** Written from sample data, not by Claude. The hero says so. */
  sample: boolean;
}

export interface LandingData {
  symbols: LandingSymbol[];
  movers: LandingMover[];
  news: LandingNews[];
  /** The stock whose stored score the hero breaks down. Null when nothing is scored yet. */
  featured: LandingFeatured | null;
  /** Stored tickers, offered as suggestions in the hero search box. */
  tickers: { ticker: string; name: string }[];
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

type ScoreRow = typeof stockScores.$inferSelect;
type Working = { factor: string; weight: number; factorScore: number; contribution: number };

function forcesOf(evidenceJson: string): LandingForce[] {
  try {
    const working = (JSON.parse(evidenceJson)?.exposure?.working ?? []) as Working[];
    return working
      .filter((w) => typeof w.factor === "string" && Number.isFinite(w.factorScore) && Number.isFinite(w.weight))
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution) || b.weight - a.weight)
      .slice(0, 4)
      .map((w) => ({ factor: w.factor, score: w.factorScore, weight: w.weight }));
  } catch {
    return [];
  }
}

/**
 * The stock the hero shows: a current score written by Claude, with the most market forces behind it, then the
 * strongest outlook. Stale or code-only scores are skipped while a better one exists.
 */
function pickFeatured(latest: ScoreRow[]): ScoreRow | null {
  const rank = (s: ScoreRow) => (s.staleReason ? 0 : 4) + (s.model === "code-only" ? 0 : 2) + (forcesOf(s.evidenceJson).length >= 3 ? 1 : 0);
  return [...latest].sort((a, b) => rank(b) - rank(a) || Math.abs(b.outlook) - Math.abs(a.outlook) || b.runAt.localeCompare(a.runAt))[0] ?? null;
}

export async function landingData(): Promise<LandingData> {
  const db = await getDb();
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString().slice(0, 10);
  const listed = await db.select({ id: stocks.id, ticker: stocks.ticker, name: stocks.name }).from(stocks).orderBy(stocks.sortOrder, stocks.id).limit(LISTED);
  const ids = listed.map((s) => s.id);
  const scoredSince = new Date(Date.now() - 14 * 86400_000).toISOString();
  const [rows, newsRows, scoreRows] = await Promise.all([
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
    ids.length
      ? db
          .select()
          .from(stockScores)
          .where(and(inArray(stockScores.stockId, ids), gte(stockScores.runAt, scoredSince)))
          .orderBy(desc(stockScores.runAt), desc(stockScores.id))
      : Promise.resolve([] as ScoreRow[]),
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
      return { ticker: s.ticker, name: s.name, last, pct: prev ? ((last - prev) / prev) * 100 : 0, closes: s.bars.slice(-SPARK).map((b) => b[4]) };
    });

  // Latest score per stock (rows come newest first).
  const latest = new Map<number, ScoreRow>();
  for (const r of scoreRows) if (!latest.has(r.stockId)) latest.set(r.stockId, r);
  const pick = pickFeatured([...latest.values()]);
  let featured: LandingFeatured | null = null;
  if (pick) {
    const stock = listed.find((s) => s.id === pick.stockId)!;
    const bars = byStock.get(pick.stockId) ?? [];
    const last = bars.at(-1)?.[4] ?? null;
    const prev = bars.at(-2)?.[4] ?? null;
    featured = {
      ticker: stock.ticker,
      name: stock.name,
      last,
      pct: last !== null && prev ? ((last - prev) / prev) * 100 : null,
      outlook: pick.outlook,
      parts: [
        { label: "Market forces", score: pick.marketExposure },
        { label: "News", score: pick.news },
        { label: "Earnings", score: pick.earnings },
        { label: "Technicals", score: pick.technical },
      ],
      forces: forcesOf(pick.evidenceJson),
      reason: pick.oneLineReason,
      confidence: pick.confidence,
      runAt: pick.runAt,
      sample: /no claude|sample/i.test(pick.model),
    };
  }
  return { symbols: shown, movers, news, featured, tickers: listed.map((s) => ({ ticker: s.ticker, name: s.name })) };
}
