// Dip Finder, earnings calendar, price alerts and holdings. Everything here reads and writes
// the database only: no provider or Claude calls. Server only.
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "./db";
import { candles, earnings, earningsCalendar, holdings, priceAlerts, quotes, stocks } from "./db/schema";
import { trendRead, type TrendRead } from "./dips";
import { BadRequestError } from "./errors";
import { listStocks, type StockRow, watches } from "./queries";
import { uid } from "./auth/current";
import { claimAlerts } from "./alerts/claim";
import { deliver } from "./alerts/notify";

/** Latest stored price per stock id, in one query. */
export async function latestPrices(): Promise<Map<number, { price: number; changePct: number; fetchedAt: string }>> {
  const db = await getDb();
  const latest = db
    .select({ stockId: quotes.stockId, maxId: sql<number>`max(${quotes.id})`.mapWith(Number).as("max_id") })
    .from(quotes)
    .groupBy(quotes.stockId)
    .as("latest");
  const rows = await db.select({ stockId: quotes.stockId, price: quotes.price, changePct: quotes.changePct, fetchedAt: quotes.fetchedAt }).from(quotes).innerJoin(latest, eq(quotes.id, latest.maxId));
  return new Map(rows.map((r) => [r.stockId, r]));
}

export interface DipRow {
  stock: StockRow;
  trend: TrendRead | null;
}

/** Trend figures for every portfolio stock, deepest dip first. */
export async function dipFinder(): Promise<DipRow[]> {
  const db = await getDb();
  const list = await listStocks();
  if (!list.length) return [];
  const since = new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 10);
  const rows = await db
    .select({ stockId: candles.stockId, high: candles.high, low: candles.low, close: candles.close })
    .from(candles)
    .where(gte(candles.date, since))
    .orderBy(asc(candles.stockId), asc(candles.date));
  const byStock = new Map<number, { high: number; low: number; close: number }[]>();
  for (const r of rows) {
    let a = byStock.get(r.stockId);
    if (!a) byStock.set(r.stockId, (a = []));
    a.push(r);
  }
  return list
    .map((stock) => ({ stock, trend: trendRead(byStock.get(stock.id) ?? []) }))
    .sort((a, b) => (a.trend?.offHighPct ?? 1) - (b.trend?.offHighPct ?? 1));
}

export interface EarningsRow {
  stock: StockRow;
  nextReportDate: string | null;
  /** Quarters with both an actual and an estimated EPS, oldest first, up to 8. */
  record: { period: string; beat: boolean; surprisePct: number | null }[];
}

export async function earningsCalendarAll(): Promise<EarningsRow[]> {
  const db = await getDb();
  const list = await listStocks();
  if (!list.length) return [];
  const [next, hist] = await Promise.all([db.select().from(earningsCalendar), db.select().from(earnings).orderBy(asc(earnings.period))]);
  const nextBy = new Map(next.map((n) => [n.stockId, n.nextReportDate]));
  const histBy = new Map<number, EarningsRow["record"]>();
  for (const q of hist) {
    if (q.epsActual === null || q.epsEstimate === null) continue;
    let a = histBy.get(q.stockId);
    if (!a) histBy.set(q.stockId, (a = []));
    a.push({ period: q.period, beat: q.epsActual >= q.epsEstimate, surprisePct: q.epsEstimate ? ((q.epsActual - q.epsEstimate) / Math.abs(q.epsEstimate)) * 100 : null });
  }
  return list
    .map((stock) => ({ stock, nextReportDate: nextBy.get(stock.id) ?? null, record: (histBy.get(stock.id) ?? []).slice(-8) }))
    .sort((a, b) => (a.nextReportDate ?? "9999").localeCompare(b.nextReportDate ?? "9999"));
}

// ---------- price alerts ----------

export interface AlertView {
  id: number;
  ticker: string;
  direction: "above" | "below";
  price: number;
  note: string | null;
  createdAt: string;
  triggeredAt: string | null;
  lastPrice: number | null;
  /** Percent the price must move to reach the level (negative when the level is below the price). */
  distancePct: number | null;
}

/** Lists alerts, and marks and sends any whose level the stored price has now passed. */
export async function listAlerts(): Promise<AlertView[]> {
  const db = await getDb();
  const user = await uid();
  const [rows, prices, list] = await Promise.all([db.select().from(priceAlerts).where(eq(priceAlerts.userId, user)).orderBy(desc(priceAlerts.id)), latestPrices(), listStocks()]);
  const tickerBy = new Map(list.map((s) => [s.id, s.ticker]));
  const now = new Date().toISOString();
  const newly: number[] = [];
  const out: AlertView[] = [];
  for (const a of rows) {
    const ticker = tickerBy.get(a.stockId);
    if (!ticker) continue;
    const last = prices.get(a.stockId)?.price ?? null;
    const hit = last !== null && (a.direction === "above" ? last >= a.price : last <= a.price);
    let triggeredAt = a.triggeredAt;
    if (hit && !triggeredAt) {
      triggeredAt = now;
      newly.push(a.id);
    }
    out.push({
      id: a.id,
      ticker,
      direction: a.direction === "below" ? "below" : "above",
      price: a.price,
      note: a.note,
      createdAt: a.createdAt,
      triggeredAt,
      lastPrice: last,
      distancePct: last ? (a.price / last - 1) * 100 : null,
    });
  }
  if (newly.length) {
    // Mark them and send the email and push messages, unless a scheduled check got there first.
    const fired = await claimAlerts(newly, prices);
    if (fired.length) await deliver(fired);
  }
  return out;
}

export async function createAlert(stockId: number, input: { direction?: unknown; price?: unknown; note?: unknown }) {
  const price = Number(input.price);
  if (!Number.isFinite(price) || price <= 0 || price > 1e7) throw new BadRequestError("Enter a price above zero.");
  if (input.direction !== "above" && input.direction !== "below") throw new BadRequestError('direction must be "above" or "below".');
  const db = await getDb();
  const user = await uid();
  const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(priceAlerts).where(eq(priceAlerts.userId, user));
  if (n >= 200) throw new BadRequestError("There are already 200 alerts. Delete some first.");
  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 140) : null;
  await db.insert(priceAlerts).values({ stockId, direction: input.direction, price, note, createdAt: new Date().toISOString(), userId: user });
}

export async function deleteAlert(id: number) {
  await (await getDb()).delete(priceAlerts).where(and(eq(priceAlerts.id, id), eq(priceAlerts.userId, await uid())));
}

// ---------- holdings ----------

export interface HoldingRow {
  ticker: string;
  name: string;
  sector: string | null;
  shares: number;
  avgCost: number | null;
  price: number | null;
  changePct: number | null;
  value: number | null;
  cost: number | null;
  gain: number | null;
  gainPct: number | null;
  dayChange: number | null;
  /** Share of total portfolio value, 0 to 100. */
  weightPct: number | null;
}

export interface HoldingsView {
  /** Every portfolio stock, held or not, so shares can be entered for any of them. */
  rows: HoldingRow[];
  totals: { value: number; cost: number | null; gain: number | null; gainPct: number | null; dayChange: number; dayChangePct: number | null; positions: number };
  sectors: { sector: string; value: number; weightPct: number }[];
}

export async function holdingsView(): Promise<HoldingsView> {
  const db = await getDb();
  const user = await uid();
  const [list, held, prices] = await Promise.all([listStocks(), db.select().from(holdings).where(eq(holdings.userId, user)), latestPrices()]);
  const heldBy = new Map(held.map((h) => [h.stockId, h]));
  const rows: HoldingRow[] = list.map((s) => {
    const h = heldBy.get(s.id);
    const q = prices.get(s.id);
    const shares = h?.shares ?? 0;
    const price = q?.price ?? null;
    const value = shares > 0 && price !== null ? shares * price : null;
    const cost = shares > 0 && h?.avgCost != null ? shares * h.avgCost : null;
    const gain = value !== null && cost !== null ? value - cost : null;
    // Yesterday's value is today's divided by (1 + change).
    const dayChange = value !== null && q ? value - value / (1 + q.changePct / 100) : null;
    return {
      ticker: s.ticker,
      name: s.name,
      sector: s.sector,
      shares,
      avgCost: h?.avgCost ?? null,
      price,
      changePct: q?.changePct ?? null,
      value,
      cost,
      gain,
      gainPct: gain !== null && cost ? (gain / cost) * 100 : null,
      dayChange,
      weightPct: null,
    };
  });
  const total = rows.reduce((s, r) => s + (r.value ?? 0), 0);
  for (const r of rows) r.weightPct = r.value !== null && total > 0 ? (r.value / total) * 100 : null;
  // Gain is only meaningful over positions that have a cost entered.
  const withCost = rows.filter((r) => r.value !== null && r.cost !== null);
  const cost = withCost.length ? withCost.reduce((s, r) => s + r.cost!, 0) : null;
  const gain = cost !== null ? withCost.reduce((s, r) => s + r.value!, 0) - cost : null;
  const dayChange = rows.reduce((s, r) => s + (r.dayChange ?? 0), 0);
  const bySector = new Map<string, number>();
  for (const r of rows) if (r.value) bySector.set(r.sector ?? "Other", (bySector.get(r.sector ?? "Other") ?? 0) + r.value);
  return {
    rows,
    totals: {
      value: total,
      cost,
      gain,
      gainPct: gain !== null && cost ? (gain / cost) * 100 : null,
      dayChange,
      dayChangePct: total - dayChange > 0 ? (dayChange / (total - dayChange)) * 100 : null,
      positions: rows.filter((r) => r.shares > 0).length,
    },
    sectors: [...bySector.entries()].map(([sector, value]) => ({ sector, value, weightPct: (value / total) * 100 })).sort((a, b) => b.value - a.value),
  };
}

export async function saveHolding(stockId: number, input: { shares?: unknown; avgCost?: unknown }) {
  const shares = Number(input.shares);
  if (!Number.isFinite(shares) || shares < 0 || shares > 1e12) throw new BadRequestError("Shares must be zero or more.");
  const raw = input.avgCost;
  const avgCost = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  if (avgCost !== null && (!Number.isFinite(avgCost) || avgCost < 0 || avgCost > 1e7)) throw new BadRequestError("Average cost must be zero or more.");
  const db = await getDb();
  const user = await uid();
  if (shares === 0) {
    await db.delete(holdings).where(and(eq(holdings.stockId, stockId), eq(holdings.userId, user)));
    return;
  }
  const updatedAt = new Date().toISOString();
  await db.insert(holdings).values({ stockId, shares, avgCost, updatedAt, userId: user }).onConflictDoUpdate({ target: [holdings.userId, holdings.stockId], set: { shares, avgCost, updatedAt } });
}

/** Stock rows by ticker, for routes that take a ticker in the body. */
export async function stockIdFor(ticker: unknown): Promise<number> {
  if (typeof ticker !== "string" || !ticker.trim()) throw new BadRequestError("Send a ticker.");
  const [row] = await (await getDb()).select({ id: stocks.id }).from(stocks).where(eq(stocks.ticker, ticker.trim().toUpperCase()));
  if (!row || !(await watches(row.id))) throw new BadRequestError(`${ticker} is not in the portfolio. Add it first.`);
  return row.id;
}
