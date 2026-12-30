// Marks alerts as fired, once. Server only.
import { and, inArray, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { priceAlerts, stocks } from "../db/schema";
import type { FiredAlert } from "./types";

/** True when the price has reached the alert's level. */
export function crossed(direction: string, level: number, price: number): boolean {
  return direction === "below" ? price <= level : price >= level;
}

/**
 * Marks the given alerts as triggered and returns the ones this call marked. The update only
 * touches rows still waiting, so two checks running at once never send the same alert twice.
 */
export async function claimAlerts(ids: number[], prices: Map<number, { price: number }>): Promise<FiredAlert[]> {
  if (!ids.length) return [];
  const db = await getDb();
  const now = new Date().toISOString();
  const rows = await db
    .update(priceAlerts)
    .set({ triggeredAt: now })
    .where(and(inArray(priceAlerts.id, ids), isNull(priceAlerts.triggeredAt)))
    .returning();
  if (!rows.length) return [];
  const tickers = await db.select({ id: stocks.id, ticker: stocks.ticker }).from(stocks).where(inArray(stocks.id, [...new Set(rows.map((r) => r.stockId))]));
  const tickerBy = new Map(tickers.map((t) => [t.id, t.ticker]));
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    ticker: tickerBy.get(r.stockId) ?? "?",
    direction: r.direction === "below" ? "below" : "above",
    level: r.price,
    price: prices.get(r.stockId)?.price ?? r.price,
    note: r.note,
  }));
}
