// Cron wiring (spec 5.3, 6.1, 6.4). All times are US Eastern.
// Started from instrumentation.ts when ENABLE_SCHEDULER=true, or by `npm run jobs`.
import { isCrypto } from "../asset";
import cron, { type ScheduledTask } from "node-cron";
import { desc, gte } from "drizzle-orm";
import { getDb } from "../db";
import { marketBriefs, stockScores } from "../db/schema";
import { allStocks } from "../queries";
import { getSettings } from "../settings";
import { isMarketOpen, isWeekday, MARKET_TZ, nyToday } from "../market/hours";
import { pruneOldQuotes, refreshCandles, refreshCompanyNews, refreshEarnings, refreshMarketNews, refreshQuote } from "../data/cache";
import { refreshProfileIfOld } from "../portfolio";
import { aiConfigured } from "../ai/client";
import { overBudget } from "../ai/budget";
import { runMarketBrief } from "../ai/jobs/marketBrief";
import { scoreAllStocks, scoreStock } from "../ai/jobs/stockCard";
import { collectNightlyBatch, submitNightlyBatch } from "../ai/jobs/nightlyBatch";
import { ensureScreenerFresh } from "../screener/data";

const g = globalThis as unknown as { __marketPulseCron?: ScheduledTask[] };

function log(job: string, msg: string) {
  console.log(`[scheduler ${new Date().toISOString()}] ${job}: ${msg}`);
}

async function safe(job: string, fn: () => Promise<unknown>) {
  try {
    const r = await fn();
    if (r !== undefined) log(job, typeof r === "string" ? r : JSON.stringify(r));
  } catch (e) {
    log(job, `failed: ${(e as Error).message}`);
  }
}

/** Over budget, scheduled Claude jobs drop to once a day. */
async function ranToday(kind: "brief" | "cards") {
  // Look back 30 hours, then compare calendar days in New York (handles daylight saving).
  const since = new Date(Date.now() - 30 * 3600_000).toISOString();
  const table = kind === "brief" ? marketBriefs : stockScores;
  const [r] = await (await getDb()).select({ t: table.runAt }).from(table).where(gte(table.runAt, since)).orderBy(desc(table.runAt)).limit(1);
  return Boolean(r && nyToday(new Date(r.t)) === nyToday());
}

export async function briefAndScore(label: string) {
  if (!aiConfigured()) return "Claude not configured; skipped";
  if ((await overBudget()) && (await ranToday("brief"))) return "over budget and already ran today; skipped";
  const brief = await runMarketBrief({ scheduled: true });
  if (brief.skipped && (await overBudget()) && (await ranToday("cards"))) return `brief ${JSON.stringify(brief)}; cards skipped (over budget)`;
  const cards = await scoreAllStocks({ scheduled: true });
  return `${label}: brief ${brief.skipped ? "unchanged" : brief.ok ? "ok" : "stale"}, cards ok ${cards.filter((c) => c.ok).length}/${cards.length}`;
}

export async function startScheduler() {
  if (g.__marketPulseCron) return g.__marketPulseCron;
  const s = (await getSettings()).schedule;
  if (g.__marketPulseCron) return g.__marketPulseCron; // started by another caller while the settings loaded
  const opts = { timezone: MARKET_TZ };
  const tasks: ScheduledTask[] = [];
  const add = (name: string, expr: string, fn: () => Promise<unknown>) => {
    if (!cron.validate(expr)) {
      log(name, `invalid cron "${expr}", not scheduled`);
      return;
    }
    tasks.push(cron.schedule(expr, () => safe(name, fn), { ...opts, name, noOverlap: true }));
  };

  add("quotes", s.quotes, async () => {
    // Stocks only while the market is open. Cryptocurrencies trade at all hours.
    const open = isMarketOpen();
    const list = (await allStocks()).filter((st) => open || isCrypto(st.ticker));
    for (const st of list) await refreshQuote(st.id, st.ticker);
    return `refreshed ${list.length} quotes`;
  });
  add("news", s.news, async () => {
    if (!isMarketOpen()) return;
    await refreshMarketNews();
    let rescored = 0;
    for (const st of await allStocks()) {
      const added = await refreshCompanyNews(st.id, st.ticker);
      // New company news triggers a card re-score (spec 6.1), unless over budget.
      if (added > 0 && aiConfigured() && !(await overBudget())) {
        await scoreStock(st.id, { scheduled: true });
        rescored++;
      }
    }
    return `news refreshed, ${rescored} cards re-scored`;
  });
  add("candles", s.candles, async () => {
    if (!isWeekday()) return;
    for (const st of await allStocks()) await refreshCandles(st.id, st.ticker);
    await pruneOldQuotes();
    return "candles refreshed";
  });
  add("earnings", s.earnings, async () => {
    for (const st of await allStocks()) {
      await refreshEarnings(st.id, st.ticker);
      await refreshProfileIfOld(st.id, st.ticker, st.profileFetchedAt);
    }
    return "earnings and profiles refreshed";
  });
  // Screener: quotes for the whole universe when stale, then a few minutes of fundamentals and
  // candle figures for the stocks with the oldest. Every 30 minutes, at all hours.
  add("screener", "10,40 * * * *", async () => {
    await ensureScreenerFresh({ detailLimit: 600, budgetMs: 8 * 60_000 });
    return "screener refreshed";
  });
  add("brief-morning", s.briefMorning, () => briefAndScore("morning"));
  add("brief-midday", s.briefMidday, () => briefAndScore("midday"));
  add("nightly-batch", s.nightlyBatch, async () => {
    if (!(await getSettings()).useBatchForNightly) return "batch disabled in settings";
    return submitNightlyBatch();
  });
  add("collect-batch", "*/30 * * * *", async () => {
    if (!aiConfigured()) return;
    const r = await collectNightlyBatch();
    return r.status === "none" ? undefined : r;
  });

  g.__marketPulseCron = tasks;
  log("start", `${tasks.length} jobs scheduled (${MARKET_TZ})`);
  return tasks;
}

export function stopScheduler() {
  for (const t of g.__marketPulseCron ?? []) t.stop();
  g.__marketPulseCron = undefined;
}
