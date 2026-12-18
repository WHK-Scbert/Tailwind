// Offline demo: fills a separate database (data/demo.pglite by default) with sample stocks,
// a sample market brief and sample scores, so the whole UI can be tried with no API keys.
// Every headline is marked "[Sample]" and every Claude-written field says it is sample text.
// No provider or Claude call is made.
//   npm run db:demo            then   npm run dev:demo
import "./env";
process.env.DATABASE_URL = process.env.DEMO_DATABASE_URL ?? "file:./data/demo.db";
delete process.env.POSTGRES_URL; // never write sample data into a real database

const { getDb, getDbHandle } = await import("../lib/db");
const { setProvider } = await import("../lib/data/composite");
const { FixtureProvider } = await import("../lib/data/fixture");
const { refreshMarketNews, ingestTicker, getStockByTicker } = await import("../lib/data/cache");
const { stocks, marketBriefs } = await import("../lib/db/schema");
const { activeFactors, saveExposures, latestBriefRow } = await import("../lib/queries");
const { heuristicExposures } = await import("../lib/ai/jobs/exposures");
const { checkBrief, saveBrief } = await import("../lib/ai/jobs/marketBrief");
const { checkCard, prepareCard, saveCard } = await import("../lib/ai/jobs/stockCard");
const { MarketBrief, StockCardScore } = await import("../lib/ai/schemas");
const { nyToday } = await import("../lib/market/hours");
const { sql } = await import("drizzle-orm");

setProvider(new FixtureProvider());
const db = await getDb();
console.log(`Demo database: ${(await getDbHandle()).location}`);

// 1. Stocks with five years of sample prices, news and earnings.
const TICKERS = ["NVDA", "JPM", "XOM", "AAPL", "MSFT", "UNH"];
const fx = new FixtureProvider();
const names = (await activeFactors()).map((f) => f.name);
for (const [i, t] of TICKERS.entries()) {
  let s = await getStockByTicker(t);
  if (!s) {
    const p = await fx.getCompanyProfile(t);
    [s] = await db
      .insert(stocks)
      .values({ ticker: t, name: p.name, exchange: p.exchange ?? null, sector: p.sector ?? null, industry: p.industry ?? null, addedAt: new Date().toISOString(), sortOrder: i + 1, profileFetchedAt: new Date().toISOString() })
      .returning();
    await saveExposures(s.id, heuristicExposures(s, names));
  }
  await ingestTicker(s.id, t);
}
await refreshMarketNews();

// 2. A sample market brief, checked by the same validator that checks Claude's output.
const today = nyToday();
const ids = Array.from({ length: 6 }, (_, i) => `fx-mkt-${new Date().toISOString().slice(0, 10)}-${i}`);
const brief = MarketBrief.parse({
  summary:
    "[Sample brief, not written by Claude] Markets were mixed: chip names fell on export-rule reports while energy and banks firmed. The Fed held rates and signalled patience.",
  drivers: [
    { headline: "Fed holds rates, signals patience", explanation: "Sample: no change to policy; tone read as slightly easier.", affected_factors: ["Rates & Fed", "General market"], source_ids: [ids[0]] },
    { headline: "Chip export-rule reports", explanation: "Sample: reports of tighter export rules weighed on semiconductors.", affected_factors: ["Semiconductors", "AI", "Geopolitics"], source_ids: [ids[1]] },
    { headline: "Oil up as supply talks stall", explanation: "Sample: crude rose after producers failed to agree on output.", affected_factors: ["Energy", "Inflation"], source_ids: [ids[2]] },
    { headline: "Banks report solid lending", explanation: "Sample: stronger net interest income at large banks.", affected_factors: ["Financials"], source_ids: [ids[3]] },
    { headline: "AI spending questions", explanation: "Sample: a cloud provider's guidance raised questions about AI capex.", affected_factors: ["AI", "Tech"], source_ids: [ids[5], ids[4]] },
  ],
  factors: [
    ["General market", 0, [0], "Sample: offsetting moves across sectors."],
    ["Rates & Fed", 1, [0], "Sample: patient Fed is a slight tailwind."],
    ["Inflation", -1, [2], "Sample: higher oil adds to price pressure."],
    ["Tech", -1, [4], "Sample: AI spending doubts weigh on large-cap tech."],
    ["AI", -2, [1, 4], "Sample: export rules and capex questions."],
    ["Semiconductors", -2, [1], "Sample: export-rule reports are a headwind."],
    ["Financials", 2, [3], "Sample: solid lending results."],
    ["Energy", 2, [2], "Sample: oil strength supports the sector."],
    ["Healthcare", 0, [], "Sample: no relevant news."],
    ["Consumer", 0, [], "Sample: no relevant news."],
    ["Industrials", 0, [], "Sample: no relevant news."],
    ["Geopolitics", -1, [1], "Sample: trade tension around chips."],
  ]
    .filter(([n]) => names.includes(n as string))
    .map(([name, score, driver_indexes, rationale]) => ({ name, score, driver_indexes, rationale, confidence: "medium" })),
});
const problems = checkBrief(brief, names, new Set(ids), { webSources: [] });
if (problems.length) throw new Error(`Sample brief failed validation: ${problems.join("; ")}`);
const prev = await latestBriefRow();
const briefId = await saveBrief(brief, { date: today, hash: `demo-${today}`, model: "sample data (no Claude)", webSources: [], prevBriefId: prev?.id ?? null, factors: await activeFactors() });
const [briefCount] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(marketBriefs);
console.log(`Sample brief #${briefId} stored (${briefCount?.n} total).`);

// 3. Sample card scores: market and technical computed by the real code; news and earnings are sample values.
for (const t of TICKERS) {
  const s = (await getStockByTicker(t))!;
  const ctx = await prepareCard(s.id);
  const items = ctx.news.map((n, i) => ({
    id: n.id,
    sentiment: (n.headline.includes("beats") || n.headline.includes("new product") ? "positive" : n.headline.includes("trim") ? "negative" : "neutral") as "positive" | "negative" | "neutral",
    why_it_matters: i === 0 ? "Sample: the most recent item for this stock." : "Sample note.",
  }));
  const pos = items.filter((x) => x.sentiment === "positive").length;
  const neg = items.filter((x) => x.sentiment === "negative").length;
  const last = ctx.earnings.history.at(-1);
  const beat = last && last.epsActual !== null && last.epsEstimate !== null ? last.epsActual >= last.epsEstimate : null;
  const card = StockCardScore.parse({
    news_score: Math.max(-5, Math.min(5, pos - neg)),
    earnings_score: beat === null ? 0 : beat ? 1 : -1,
    one_line_reason: `Sample reading: market ${ctx.exposure.score >= 0 ? "tailwind" : "headwind"}, ${ctx.tech.trend} trend`.slice(0, 90),
    news_items: items,
    earnings_summary: last ? `Sample: latest quarter EPS ${last.epsActual} vs ${last.epsEstimate} estimate.` : "No earnings data available.",
  });
  const errs = checkCard(card, new Set(ctx.news.map((n) => n.id)));
  if (errs.length) throw new Error(`${t}: ${errs.join("; ")}`);
  await saveCard(ctx, card, "sample data (no Claude)");
}
console.log(`Scored ${TICKERS.length} sample stocks. Start the app with: npm run dev:demo`);
await (await getDbHandle()).close();
