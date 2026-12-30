// Fill the whole stock screener at once: quotes for every stock, then fundamentals and a year of
// candles for every stock not refreshed in the last day (two Yahoo calls each, about 1,000 calls).
// Usage: npm run screener:refresh        (no Claude call is made)
import "./env";
import { getDbHandle } from "../lib/db";
import { loadScreener, refreshScreenerDetail, refreshScreenerQuotes } from "../lib/screener/data";

const t0 = Date.now();
console.log(`Quotes: ${await refreshScreenerQuotes()} stocks.`);
for (;;) {
  const n = await refreshScreenerDetail({ limit: 50, budgetMs: 120_000 });
  const d = await loadScreener();
  console.log(`Detail: ${d.detailed} of ${d.total} stocks.`);
  if (n === 0 || d.detailed >= d.total) break;
}
console.log(`Done in ${Math.round((Date.now() - t0) / 1000)} s.`);
await (await getDbHandle()).close();
process.exit(0);
