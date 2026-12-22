// Read-only queries used by pages, routes and jobs. Everything reads from the database;
// nothing here calls a provider or Claude (acceptance check: landing renders with no outbound calls).
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "./db";
import { candles, factorScores, factors, marketBriefs, newsItems, quotes, stockExposures, stockScores, stocks, analyses, userStocks } from "./db/schema";
import { uid } from "./auth/current";
import { getRaw } from "./settings";

export type FactorRow = typeof factors.$inferSelect;
export type StockRow = typeof stocks.$inferSelect;
export type ScoreRow = typeof stockScores.$inferSelect;

export async function activeFactors(): Promise<FactorRow[]> {
  return (await getDb()).select().from(factors).where(eq(factors.active, true)).orderBy(asc(factors.id));
}

export async function allFactors(): Promise<FactorRow[]> {
  return (await getDb()).select().from(factors).orderBy(asc(factors.id));
}

export interface BriefDriver {
  headline: string;
  explanation: string;
  affected_factors: string[];
  source_ids: string[];
}

export interface FactorScoreView {
  factorId: number;
  name: string;
  score: number;
  rationale: string;
  confidence: string;
  changeVsYesterday: number | null;
  driverIndexes: number[];
  sourceIds: string[];
}

export interface BriefView {
  id: number;
  date: string;
  runAt: string;
  summary: string;
  model: string;
  drivers: BriefDriver[];
  factors: FactorScoreView[];
  sources: Record<string, { id: string; headline: string; source: string; url: string; publishedAt: string }>;
  stale: { reason: string; at: string } | null;
}

export async function latestBriefRow() {
  const [row] = await (await getDb()).select().from(marketBriefs).orderBy(desc(marketBriefs.runAt), desc(marketBriefs.id)).limit(1);
  return row ?? null;
}

export async function factorScoresForBrief(briefId: number): Promise<FactorScoreView[]> {
  const rows = await (await getDb())
    .select({
      factorId: factorScores.factorId,
      name: factors.name,
      score: factorScores.score,
      rationale: factorScores.rationale,
      confidence: factorScores.confidence,
      changeVsYesterday: factorScores.changeVsYesterday,
      driverIdsJson: factorScores.driverIdsJson,
    })
    .from(factorScores)
    .innerJoin(factors, eq(factors.id, factorScores.factorId))
    .where(eq(factorScores.briefId, briefId))
    .orderBy(asc(factors.id));
  return rows.map((r) => {
    let d: { driverIndexes?: number[]; sourceIds?: string[] } = {};
    try {
      d = JSON.parse(r.driverIdsJson);
    } catch {}
    return { ...r, driverIndexes: d.driverIndexes ?? [], sourceIds: d.sourceIds ?? [] };
  });
}

export async function newsByIds(ids: string[]) {
  if (!ids.length) return [];
  return (await getDb()).select().from(newsItems).where(inArray(newsItems.id, ids));
}

export async function latestBrief(): Promise<BriefView | null> {
  const b = await latestBriefRow();
  if (!b) return null;
  const drivers = JSON.parse(b.driversJson) as BriefDriver[];
  const fs = await factorScoresForBrief(b.id);
  const ids = [...new Set([...drivers.flatMap((d) => d.source_ids), ...fs.flatMap((f) => f.sourceIds)])];
  const sources: BriefView["sources"] = {};
  for (const n of await newsByIds(ids)) sources[n.id] = { id: n.id, headline: n.headline, source: n.source, url: n.url, publishedAt: n.publishedAt };
  return { id: b.id, date: b.date, runAt: b.runAt, summary: b.summary, model: b.model, drivers, factors: fs, sources, stale: await getRaw("brief_stale") };
}

/** Today's factor scores as a name -> score map (latest brief). */
export async function currentFactorScoreMap(): Promise<{ briefId: number | null; map: Record<string, number> }> {
  const b = await latestBriefRow();
  if (!b) return { briefId: null, map: {} };
  const map: Record<string, number> = {};
  for (const f of await factorScoresForBrief(b.id)) map[f.name] = f.score;
  return { briefId: b.id, map };
}

export async function exposuresFor(stockId: number) {
  return (await getDb())
    .select({ factorId: stockExposures.factorId, factor: factors.name, weight: stockExposures.weight, reason: stockExposures.reason })
    .from(stockExposures)
    .innerJoin(factors, eq(factors.id, stockExposures.factorId))
    .where(eq(stockExposures.stockId, stockId))
    .orderBy(desc(stockExposures.weight), asc(factors.id));
}

export async function saveExposures(stockId: number, list: { factor: string; weight: number; reason?: string | null }[]) {
  const db = await getDb();
  const byName = new Map((await allFactors()).map((f) => [f.name.toLowerCase(), f.id]));
  // One row per factor: a factor listed twice keeps its last entry.
  const rows = new Map<number, typeof stockExposures.$inferInsert>();
  for (const e of list) {
    const id = byName.get(e.factor.toLowerCase());
    if (!id || !(e.weight > 0)) continue;
    rows.set(id, { stockId, factorId: id, weight: Math.min(1, Math.max(0, e.weight)), reason: e.reason ?? null });
  }
  await db.transaction(async (tx) => {
    await tx.delete(stockExposures).where(eq(stockExposures.stockId, stockId));
    if (rows.size) await tx.insert(stockExposures).values([...rows.values()]);
  });
}

export async function latestScore(stockId: number): Promise<ScoreRow | null> {
  const [row] = await (await getDb()).select().from(stockScores).where(eq(stockScores.stockId, stockId)).orderBy(desc(stockScores.runAt), desc(stockScores.id)).limit(1);
  return row ?? null;
}

export async function scoreHistory(stockId: number, days = 90) {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  return (await getDb())
    .select({ runAt: stockScores.runAt, outlook: stockScores.outlook })
    .from(stockScores)
    .where(and(eq(stockScores.stockId, stockId), gte(stockScores.runAt, since)))
    .orderBy(asc(stockScores.runAt), asc(stockScores.id));
}

export async function latestAnalysis(stockId: number) {
  const [row] = await (await getDb()).select().from(analyses).where(eq(analyses.stockId, stockId)).orderBy(desc(analyses.runAt), desc(analyses.id)).limit(1);
  return row ?? null;
}

export interface PortfolioItem {
  stock: StockRow;
  quote: { price: number; changePct: number; fetchedAt: string } | null;
  spark: number[];
  /** Percent above (+) or below (-) the 200-day average price. Null with under 200 days stored. */
  vs200Pct: number | null;
  score: ScoreRow | null;
  isStale: boolean;
}

/** How long a card score stays fresh before it shows a stale tag. */
export const SCORE_FRESH_HOURS = 26;

export function isScoreStale(s: ScoreRow | null) {
  if (!s) return false;
  if (s.staleReason) return true;
  return Date.now() - new Date(s.runAt).getTime() > SCORE_FRESH_HOURS * 3600_000;
}

/** Every stored stock, whoever watches it. For jobs that refresh market data. */
export async function allStocks(): Promise<StockRow[]> {
  return (await getDb()).select().from(stocks).orderBy(asc(stocks.sortOrder), asc(stocks.id));
}

/** The signed-in account's watchlist, in its own order. Outside a request (account 0): every stock. */
export async function listStocks(): Promise<StockRow[]> {
  const user = await uid();
  if (!user) return allStocks();
  const rows = await (await getDb())
    .select({ stock: stocks })
    .from(userStocks)
    .innerJoin(stocks, eq(stocks.id, userStocks.stockId))
    .where(eq(userStocks.userId, user))
    .orderBy(asc(userStocks.sortOrder), asc(stocks.id));
  return rows.map((r) => r.stock);
}

/** True when the stock is on the signed-in account's watchlist (always true for account 0). */
export async function watches(stockId: number): Promise<boolean> {
  const user = await uid();
  if (!user) return true;
  const [row] = await (await getDb())
    .select({ id: userStocks.stockId })
    .from(userStocks)
    .where(and(eq(userStocks.userId, user), eq(userStocks.stockId, stockId)));
  return Boolean(row);
}

export async function portfolio(): Promise<PortfolioItem[]> {
  const db = await getDb();
  const list = await listStocks();
  // About 210 trading days: enough for the 200-day average on each card.
  const since = new Date(Date.now() - 310 * 86400_000).toISOString().slice(0, 10);
  return Promise.all(
    list.map(async (stock) => {
      const [[q], closes, score] = await Promise.all([
        db.select().from(quotes).where(eq(quotes.stockId, stock.id)).orderBy(desc(quotes.fetchedAt), desc(quotes.id)).limit(1),
        db
          .select({ close: candles.close })
          .from(candles)
          .where(and(eq(candles.stockId, stock.id), gte(candles.date, since)))
          .orderBy(asc(candles.date)),
        latestScore(stock.id),
      ]);
      return {
        stock,
        quote: q ? { price: q.price, changePct: q.changePct, fetchedAt: q.fetchedAt } : null,
        spark: closes.slice(-30).map((r) => r.close),
        vs200Pct: vs200(closes.map((r) => r.close), q?.price),
        score,
        isStale: isScoreStale(score),
      };
    }),
  );
}

/** Latest price against the average of the last 200 closes, in percent. */
export function vs200(closes: number[], price?: number | null): number | null {
  if (closes.length < 200) return null;
  const avg = closes.slice(-200).reduce((a, b) => a + b, 0) / 200;
  const p = price ?? closes[closes.length - 1];
  return avg > 0 ? (p / avg - 1) * 100 : null;
}

export async function lastDataUpdate(): Promise<string | null> {
  const [r] = await (await getDb()).select({ t: sql<string | null>`max(${quotes.fetchedAt})` }).from(quotes);
  return r?.t ?? null;
}
