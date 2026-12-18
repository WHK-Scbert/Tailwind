// Add and remove stocks (spec 3.3). Adding fetches profile and history, proposes
// exposures (stored straight away so the stock is usable; the modal lets you edit them),
// and the first scoring pass runs from POST /api/stocks/[ticker]/score.
import { eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import { BadRequestError } from "./errors";
import { analyses, candles, earnings, earningsCalendar, holdings, newsItems, priceAlerts, quotes, stockExposures, stockScores, stocks } from "./db/schema";
import { getProvider } from "./data/composite";
import { getStockByTicker, ingestTicker, refreshProfile, type IngestReport } from "./data/cache";
import { proposeExposures, type ProposedExposure } from "./ai/jobs/exposures";
import { exposuresFor, saveExposures } from "./queries";

export const TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;

export function normalizeTicker(t: string) {
  return t.trim().toUpperCase();
}

export interface AddStockResult {
  stockId: number;
  ticker: string;
  name: string;
  existed: boolean;
  ingest: IngestReport | null;
  exposures: ProposedExposure[];
  exposureSource: "claude" | "heuristic" | "existing";
  exposureError?: string;
}

export async function addStock(rawTicker: string, opts: { confirm?: boolean } = {}): Promise<AddStockResult> {
  const ticker = normalizeTicker(rawTicker);
  if (!TICKER_RE.test(ticker)) throw new BadRequestError(`"${rawTicker}" is not a valid ticker.`);
  const existing = await getStockByTicker(ticker);
  if (existing) {
    return {
      stockId: existing.id,
      ticker,
      name: existing.name,
      existed: true,
      ingest: null,
      exposures: (await exposuresFor(existing.id)).map((e) => ({ factor: e.factor, weight: e.weight, reason: e.reason ?? "" })),
      exposureSource: "existing",
    };
  }
  // Profile first: it confirms the symbol exists before anything is stored.
  const profile = await getProvider().getCompanyProfile(ticker);
  const db = await getDb();
  const [order] = await db.select({ m: sql<number>`coalesce(max(${stocks.sortOrder}), 0)`.mapWith(Number) }).from(stocks);
  const maxOrder = order?.m ?? 0;
  // Two requests can add the same ticker at once (a double click); the second one gets the first one's row.
  const [inserted] = await db
    .insert(stocks)
    .values({
      ticker,
      name: profile.name || ticker,
      exchange: profile.exchange ?? null,
      sector: profile.sector ?? null,
      industry: profile.industry ?? null,
      addedAt: new Date().toISOString(),
      sortOrder: maxOrder + 1,
      profileFetchedAt: new Date().toISOString(),
    })
    .onConflictDoNothing({ target: stocks.ticker })
    .returning();
  if (!inserted) return addStock(ticker, opts);
  const row = inserted;
  const ingest = await ingestTicker(row.id, ticker);
  let exposures: ProposedExposure[] = [];
  let exposureSource: AddStockResult["exposureSource"] = "heuristic";
  let exposureError: string | undefined;
  try {
    const p = await proposeExposures({ ticker, name: row.name, exchange: row.exchange, sector: row.sector, industry: row.industry }, opts);
    exposures = p.exposures;
    exposureSource = p.source;
  } catch (e) {
    exposureError = (e as Error).message;
    const { heuristicExposures } = await import("./ai/jobs/exposures");
    const { activeFactors } = await import("./queries");
    exposures = heuristicExposures(row, (await activeFactors()).map((f) => f.name));
  }
  await saveExposures(row.id, exposures);
  return { stockId: row.id, ticker, name: row.name, existed: false, ingest, exposures, exposureSource, exposureError };
}

export async function removeStock(ticker: string): Promise<boolean> {
  const s = await getStockByTicker(ticker);
  if (!s) return false;
  const db = await getDb();
  await db.transaction(async (tx) => {
    for (const t of [stockExposures, quotes, candles, earnings, earningsCalendar, stockScores, analyses, holdings, priceAlerts] as const) {
      await tx.delete(t).where(eq(t.stockId, s.id));
    }
    await tx.delete(newsItems).where(eq(newsItems.stockId, s.id));
    await tx.delete(stocks).where(eq(stocks.id, s.id));
  });
  return true;
}

export async function refreshProfileIfOld(stockId: number, ticker: string, lastFetched: string | null) {
  if (lastFetched && Date.now() - new Date(lastFetched).getTime() < 7 * 86400_000) return false;
  await refreshProfile(ticker);
  return true;
}
