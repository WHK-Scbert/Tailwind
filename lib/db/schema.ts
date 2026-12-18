// Drizzle schema for the SQLite database (spec section 7).
// A few columns were added beyond the spec, each marked "added":
// they hold evidence links and stale markers the acceptance checks need.
import { sqliteTable, text, integer, real, primaryKey, index } from "drizzle-orm/sqlite-core";

export const stocks = sqliteTable("stocks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ticker: text("ticker").notNull().unique(),
  name: text("name").notNull(),
  exchange: text("exchange"),
  sector: text("sector"),
  industry: text("industry"),
  addedAt: text("added_at").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  profileFetchedAt: text("profile_fetched_at"), // added: weekly profile refresh
});

export const factors = sqliteTable("factors", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  description: text("description"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

export const stockExposures = sqliteTable(
  "stock_exposures",
  {
    stockId: integer("stock_id").notNull(),
    factorId: integer("factor_id").notNull(),
    weight: real("weight").notNull(),
    reason: text("reason"),
  },
  (t) => [primaryKey({ columns: [t.stockId, t.factorId] })],
);

export const quotes = sqliteTable(
  "quotes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    stockId: integer("stock_id").notNull(),
    price: real("price").notNull(),
    changePct: real("change_pct").notNull(),
    fetchedAt: text("fetched_at").notNull(),
  },
  (t) => [index("quotes_stock_idx").on(t.stockId, t.fetchedAt)],
);

export const candles = sqliteTable(
  "candles",
  {
    stockId: integer("stock_id").notNull(),
    date: text("date").notNull(),
    open: real("open").notNull(),
    high: real("high").notNull(),
    low: real("low").notNull(),
    close: real("close").notNull(),
    volume: real("volume").notNull(),
  },
  (t) => [primaryKey({ columns: [t.stockId, t.date] })],
);

export const newsItems = sqliteTable(
  "news_items",
  {
    id: text("id").primaryKey(),
    stockId: integer("stock_id"), // null = market news
    headline: text("headline").notNull(),
    summary: text("summary").notNull().default(""),
    source: text("source").notNull().default(""),
    url: text("url").notNull().default(""),
    publishedAt: text("published_at").notNull(),
    sentiment: text("sentiment"),
    whyItMatters: text("why_it_matters"),
  },
  (t) => [index("news_stock_idx").on(t.stockId, t.publishedAt)],
);

export const earnings = sqliteTable(
  "earnings",
  {
    stockId: integer("stock_id").notNull(),
    period: text("period").notNull(),
    epsActual: real("eps_actual"),
    epsEstimate: real("eps_estimate"),
    revenueActual: real("revenue_actual"),
    revenueEstimate: real("revenue_estimate"),
    reportDate: text("report_date"),
  },
  (t) => [primaryKey({ columns: [t.stockId, t.period] })],
);

export const earningsCalendar = sqliteTable("earnings_calendar", {
  stockId: integer("stock_id").primaryKey(),
  nextReportDate: text("next_report_date"),
  fetchedAt: text("fetched_at"), // added
});

export const marketBriefs = sqliteTable("market_briefs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  runAt: text("run_at").notNull(),
  summary: text("summary").notNull(),
  driversJson: text("drivers_json").notNull(),
  model: text("model").notNull(),
  inputHash: text("input_hash").notNull(),
});

export const factorScores = sqliteTable("factor_scores", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  briefId: integer("brief_id").notNull(),
  factorId: integer("factor_id").notNull(),
  score: integer("score").notNull(),
  rationale: text("rationale").notNull(),
  confidence: text("confidence").notNull(),
  driverIdsJson: text("driver_ids_json").notNull().default("[]"), // added: driver indexes + source ids
  changeVsYesterday: integer("change_vs_yesterday"), // added (spec 4.2)
});

export const stockScores = sqliteTable(
  "stock_scores",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    stockId: integer("stock_id").notNull(),
    runAt: text("run_at").notNull(),
    outlook: integer("outlook").notNull(),
    marketExposure: integer("market_exposure").notNull(),
    technical: integer("technical").notNull(),
    news: integer("news").notNull(),
    earnings: integer("earnings").notNull(),
    confidence: text("confidence").notNull(),
    oneLineReason: text("one_line_reason").notNull(),
    model: text("model").notNull(),
    inputHash: text("input_hash").notNull(),
    evidenceJson: text("evidence_json").notNull().default("{}"), // added: news ids, technical working, exposure working
    briefId: integer("brief_id"), // added
    staleReason: text("stale_reason"), // added: set when a fallback was used
  },
  (t) => [index("scores_stock_idx").on(t.stockId, t.runAt)],
);

export const analyses = sqliteTable("analyses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  stockId: integer("stock_id").notNull(),
  runAt: text("run_at").notNull(),
  contentJson: text("content_json").notNull(),
  model: text("model").notNull(),
  briefId: integer("brief_id"),
  inputHash: text("input_hash"), // added
});

export const aiUsage = sqliteTable("ai_usage", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  job: text("job").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0), // added
  estCostUsd: real("est_cost_usd").notNull().default(0),
  runAt: text("run_at").notNull(),
  batch: integer("batch", { mode: "boolean" }).notNull().default(false), // added
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
});
