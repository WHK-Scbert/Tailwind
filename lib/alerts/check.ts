// Checks every waiting price alert, on every account, against the latest price, marks the ones that
// fired and sends their email and push messages. Runs from /api/cron/alerts (Vercel Cron or any
// outside scheduler), from the local scheduler, after "Refresh now", and when the Radar page loads.
// Server only.
import { eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { priceAlerts, stocks } from "../db/schema";
import { isCrypto } from "../asset";
import { isMarketOpen } from "../market/hours";
import { refreshQuote } from "../data/cache";
import { latestPrices } from "../radar";
import { deliver, type Delivery, type Notifier } from "./notify";
import { claimAlerts, crossed } from "./claim";

/** Most quotes one run fetches, so a run fits in a Vercel function's time limit. */
const MAX_QUOTES = 120;
const PARALLEL = 6;

export interface CheckResult {
  waiting: number;
  quotesRefreshed: number;
  fired: number;
  delivery: Delivery;
  quoteErrors: string[];
}

/**
 * refresh: fetch a fresh quote first for each stock that has a waiting alert (stocks while the US
 * market is open, cryptocurrencies at any hour). Without it, only stored prices are used.
 */
export async function checkAlerts(opts: { refresh?: boolean; notifier?: Notifier; now?: Date } = {}): Promise<CheckResult> {
  const db = await getDb();
  const waiting = await db
    .select({ id: priceAlerts.id, stockId: priceAlerts.stockId, direction: priceAlerts.direction, price: priceAlerts.price, ticker: stocks.ticker })
    .from(priceAlerts)
    .innerJoin(stocks, eq(stocks.id, priceAlerts.stockId))
    .where(isNull(priceAlerts.triggeredAt));

  const quoteErrors: string[] = [];
  let quotesRefreshed = 0;
  if (opts.refresh && waiting.length) {
    const open = isMarketOpen(opts.now);
    const seen = new Map<number, string>();
    for (const w of waiting) if (open || isCrypto(w.ticker)) seen.set(w.stockId, w.ticker);
    const queue = [...seen].slice(0, MAX_QUOTES);
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          try {
            await refreshQuote(next[0], next[1]);
            quotesRefreshed++;
          } catch (e) {
            quoteErrors.push(`${next[1]}: ${(e as Error).message}`);
          }
        }
      }),
    );
  }

  const prices = await latestPrices();
  const hits = waiting.filter((w) => {
    const p = prices.get(w.stockId);
    return p !== undefined && crossed(w.direction, w.price, p.price);
  });
  const fired = await claimAlerts(
    hits.map((h) => h.id),
    prices,
  );
  const delivery = await deliver(fired, opts.notifier);
  return { waiting: waiting.length - fired.length, quotesRefreshed, fired: fired.length, delivery, quoteErrors };
}
