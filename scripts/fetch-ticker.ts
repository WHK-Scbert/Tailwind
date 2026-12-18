// Phase 2 check (spec 12): fetch quote, candles, news and earnings for one ticker and store them.
// Usage: npm run fetch:ticker -- NVDA        (no Claude call is made)
import "./env";
import { sql } from "drizzle-orm";
import { getDb, getDbHandle } from "../lib/db";
import { stocks } from "../lib/db/schema";
import { getProvider } from "../lib/data/composite";
import { getStockByTicker, ingestTicker, loadCandles, loadCompanyNews, loadEarnings, latestQuote } from "../lib/data/cache";

const ticker = (process.argv[2] ?? "").toUpperCase();
if (!ticker) {
  console.error("Usage: npm run fetch:ticker -- TICKER");
  process.exit(1);
}

let s = await getStockByTicker(ticker);
if (!s) {
  const p = await getProvider().getCompanyProfile(ticker);
  const db = await getDb();
  const [o] = await db.select({ m: sql<number>`coalesce(max(sort_order),0)`.mapWith(Number) }).from(stocks);
  const order = o?.m ?? 0;
  [s] = await db
    .insert(stocks)
    .values({ ticker, name: p.name, exchange: p.exchange ?? null, sector: p.sector ?? null, industry: p.industry ?? null, addedAt: new Date().toISOString(), sortOrder: order + 1, profileFetchedAt: new Date().toISOString() })
    .returning();
  console.log(`Added ${ticker}: ${p.name} (${p.sector ?? "sector unknown"})`);
}
const t0 = Date.now();
const r = await ingestTicker(s.id, ticker);
const q = await latestQuote(s.id);
const e = await loadEarnings(s.id);
console.log(`Fetched in ${((Date.now() - t0) / 1000).toFixed(1)} s. OK: ${r.ok.join(", ") || "none"}`);
for (const f of r.failed) console.log(`FAILED ${f.step}: ${f.error}`);
console.log(`Quote: ${q ? `${q.price} (${q.changePct.toFixed(2)}%)` : "none"}`);
console.log(`Candles stored: ${(await loadCandles(s.id)).length}`);
console.log(`News (7 days): ${(await loadCompanyNews(s.id)).length}`);
console.log(`Earnings quarters: ${e.history.length}; next report: ${e.nextReportDate ?? "unknown"}`);
await (await getDbHandle()).close();
process.exit(r.failed.length ? 2 : 0);
