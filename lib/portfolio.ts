// Add and remove stocks (spec 3.3). Adding fetches profile and history, proposes
// exposures (stored straight away so the stock is usable; the modal lets you edit them),
// and the first scoring pass runs from POST /api/stocks/[ticker]/score.
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import { BadRequestError } from "./errors";
import { analyses, candles, earnings, earningsCalendar, holdings, newsItems, priceAlerts, quotes, stockExposures, stockScores, stocks, userStocks } from "./db/schema";
import { uid } from "./auth/current";
import { assertStockRoom, legacyClaimed } from "./auth/users";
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
    // The stock and its market data are shared; adding it only puts it on this account's watchlist.
    const added = await watch(existing.id);
    return {
      stockId: existing.id,
      ticker,
      name: existing.name,
      existed: !added,
      ingest: null,
      exposures: (await exposuresFor(existing.id)).map((e) => ({ factor: e.factor, weight: e.weight, reason: e.reason ?? "" })),
      exposureSource: "existing",
    };
  }
  await assertStockRoom();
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
  await watch(row.id);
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

/** Put a stock on the signed-in account's watchlist. Returns false if it was already there (always false for account 0). */
async function watch(stockId: number): Promise<boolean> {
  const user = await uid();
  if (!user) return false;
  const db = await getDb();
  const [have] = await db.select({ id: userStocks.stockId }).from(userStocks).where(and(eq(userStocks.userId, user), eq(userStocks.stockId, stockId)));
  if (have) return false;
  await assertStockRoom();
  const [order] = await db.select({ m: sql<number>`coalesce(max(${userStocks.sortOrder}), 0)`.mapWith(Number) }).from(userStocks).where(eq(userStocks.userId, user));
  await db.insert(userStocks).values({ userId: user, stockId, sortOrder: (order?.m ?? 0) + 1, addedAt: new Date().toISOString() }).onConflictDoNothing();
  return true;
}

export async function removeStock(ticker: string): Promise<boolean> {
  const s = await getStockByTicker(ticker);
  if (!s) return false;
  const db = await getDb();
  const user = await uid();
  if (user) {
    // Take it off this account's watchlist, with the account's own position and alerts.
    const gone = await db.delete(userStocks).where(and(eq(userStocks.userId, user), eq(userStocks.stockId, s.id))).returning({ id: userStocks.stockId });
    if (!gone.length) return false;
    await db.delete(holdings).where(and(eq(holdings.userId, user), eq(holdings.stockId, s.id)));
    await db.delete(priceAlerts).where(and(eq(priceAlerts.userId, user), eq(priceAlerts.stockId, s.id)));
    // The shared market data goes only when nobody watches the stock any more. Until the owner has
    // taken over the data from before accounts, a stock with no watcher may still be theirs.
    const [left] = await db.select({ id: userStocks.userId }).from(userStocks).where(eq(userStocks.stockId, s.id)).limit(1);
    if (left || !(await legacyClaimed())) return true;
  }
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
