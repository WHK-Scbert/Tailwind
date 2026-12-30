// Drizzle schema for the Postgres database (spec section 7). Neon in production, PGlite locally.
// A few columns were added beyond the spec, each marked "added":
// they hold evidence links and stale markers the acceptance checks need.
import { pgTable, text, integer, doublePrecision, boolean, primaryKey, index, uniqueIndex } from "drizzle-orm/pg-core";

// Timestamps are ISO-8601 strings in TEXT columns, so they sort and compare as text.

export const stocks = pgTable("stocks", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  ticker: text("ticker").notNull().unique(),
  name: text("name").notNull(),
  exchange: text("exchange"),
  sector: text("sector"),
  industry: text("industry"),
  addedAt: text("added_at").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  profileFetchedAt: text("profile_fetched_at"), // added: weekly profile refresh
});

export const factors = pgTable("factors", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  name: text("name").notNull().unique(),
  description: text("description"),
  active: boolean("active").notNull().default(true),
});

export const stockExposures = pgTable(
  "stock_exposures",
  {
    stockId: integer("stock_id").notNull(),
    factorId: integer("factor_id").notNull(),
    weight: doublePrecision("weight").notNull(),
    reason: text("reason"),
  },
  (t) => [primaryKey({ columns: [t.stockId, t.factorId] })],
);

export const quotes = pgTable(
  "quotes",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    stockId: integer("stock_id").notNull(),
    price: doublePrecision("price").notNull(),
    changePct: doublePrecision("change_pct").notNull(),
    fetchedAt: text("fetched_at").notNull(),
  },
  (t) => [index("quotes_stock_idx").on(t.stockId, t.fetchedAt)],
);

export const candles = pgTable(
  "candles",
  {
    stockId: integer("stock_id").notNull(),
    date: text("date").notNull(),
    open: doublePrecision("open").notNull(),
    high: doublePrecision("high").notNull(),
    low: doublePrecision("low").notNull(),
    close: doublePrecision("close").notNull(),
    volume: doublePrecision("volume").notNull(),
  },
  (t) => [primaryKey({ columns: [t.stockId, t.date] })],
);

export const newsItems = pgTable(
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

export const earnings = pgTable(
  "earnings",
  {
    stockId: integer("stock_id").notNull(),
    period: text("period").notNull(),
    epsActual: doublePrecision("eps_actual"),
    epsEstimate: doublePrecision("eps_estimate"),
    revenueActual: doublePrecision("revenue_actual"),
    revenueEstimate: doublePrecision("revenue_estimate"),
    reportDate: text("report_date"),
  },
  (t) => [primaryKey({ columns: [t.stockId, t.period] })],
);

export const earningsCalendar = pgTable("earnings_calendar", {
  stockId: integer("stock_id").primaryKey(),
  nextReportDate: text("next_report_date"),
  fetchedAt: text("fetched_at"), // added
});

export const marketBriefs = pgTable("market_briefs", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  date: text("date").notNull(),
  runAt: text("run_at").notNull(),
  summary: text("summary").notNull(),
  driversJson: text("drivers_json").notNull(),
  model: text("model").notNull(),
  inputHash: text("input_hash").notNull(),
});

export const factorScores = pgTable("factor_scores", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  briefId: integer("brief_id").notNull(),
  factorId: integer("factor_id").notNull(),
  score: integer("score").notNull(),
  rationale: text("rationale").notNull(),
  confidence: text("confidence").notNull(),
  driverIdsJson: text("driver_ids_json").notNull().default("[]"), // added: driver indexes + source ids
  changeVsYesterday: integer("change_vs_yesterday"), // added (spec 4.2)
});

export const stockScores = pgTable(
  "stock_scores",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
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

export const analyses = pgTable("analyses", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  stockId: integer("stock_id").notNull(),
  runAt: text("run_at").notNull(),
  contentJson: text("content_json").notNull(),
  model: text("model").notNull(),
  briefId: integer("brief_id"),
  inputHash: text("input_hash"), // added
});

export const aiUsage = pgTable("ai_usage", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  job: text("job").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0), // added
  estCostUsd: doublePrecision("est_cost_usd").notNull().default(0),
  runAt: text("run_at").notNull(),
  batch: boolean("batch").notNull().default(false), // added
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
});

// added: agent teams and their runs, so research survives a browser change.
// One row per team or run; the document is the JSON the workspace already uses.
export const teamDocs = pgTable(
  "team_docs",
  {
    kind: text("kind").notNull(), // "team" | "run" | "strategy"
    id: text("id").notNull(),
    docJson: text("doc_json").notNull(),
    sortAt: text("sort_at").notNull(), // team: first saved; run: started
    userId: integer("user_id").notNull().default(0), // added: the account it belongs to
  },
  (t) => [uniqueIndex("team_docs_user_kind_id").on(t.userId, t.kind, t.id)],
);

// added: fetched or generated documents kept between requests (SEC financial history,
// earnings call summaries, portfolio reviews). One JSON document per (kind, key).
export const docCache = pgTable(
  "doc_cache",
  {
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    docJson: text("doc_json").notNull(),
    fetchedAt: text("fetched_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.key] })],
);

// added: how many shares of a portfolio stock the user holds, and at what average cost.
export const holdings = pgTable(
  "holdings",
  {
    stockId: integer("stock_id").notNull(),
    shares: doublePrecision("shares").notNull(),
    avgCost: doublePrecision("avg_cost"),
    updatedAt: text("updated_at").notNull(),
    userId: integer("user_id").notNull().default(0), // added: the account it belongs to
  },
  (t) => [uniqueIndex("holdings_user_stock").on(t.userId, t.stockId)],
);

// added: price alerts. triggered_at is set the first time the stored quote is seen past the level.
export const priceAlerts = pgTable(
  "price_alerts",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    stockId: integer("stock_id").notNull(),
    direction: text("direction").notNull(), // "above" | "below"
    price: doublePrecision("price").notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    triggeredAt: text("triggered_at"),
    userId: integer("user_id").notNull().default(0), // added: the account it belongs to
  },
  (t) => [index("alerts_stock_idx").on(t.stockId)],
);

// added: accounts. Account id 0 is not a row: it stands for data stored before accounts existed,
// and for tests, scripts and scheduled jobs, which see everything.
export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  plan: text("plan").notNull().default("free"),
  requestedPlan: text("requested_plan"),
  createdAt: text("created_at").notNull(),
  lastLoginAt: text("last_login_at"),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: text("locked_until"),
  // added: Stripe billing. Null until the account first pays.
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  // added: bought AI requests left, used after the day's allowance.
  aiCredits: integer("ai_credits").notNull().default(0),
});

// added: one row per paid AI request pack, keyed by the Stripe Checkout Session, so a pack is granted once.
export const creditPurchases = pgTable("credit_purchases", {
  sessionId: text("session_id").primaryKey(),
  userId: integer("user_id").notNull(),
  credits: integer("credits").notNull(),
  createdAt: text("created_at").notNull(),
});

// added: which stocks are on each account's watchlist. The stock rows and their market data are shared.
export const userStocks = pgTable(
  "user_stocks",
  {
    userId: integer("user_id").notNull(),
    stockId: integer("stock_id").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    addedAt: text("added_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.stockId] })],
);

// added: Claude requests per account per day (New York date), for the plan limit.
export const userUsage = pgTable(
  "user_usage",
  {
    userId: integer("user_id").notNull(),
    day: text("day").notNull(),
    aiCount: integer("ai_count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

// added: how each account wants to hear about a price alert that fires. No row means email on, push off.
export const alertSettings = pgTable("alert_settings", {
  userId: integer("user_id").primaryKey(),
  email: boolean("email").notNull().default(true),
  push: boolean("push").notNull().default(false),
  updatedAt: text("updated_at").notNull(),
});

// added: browsers that agreed to receive push messages, one row per browser. Removed when the push service says it is gone.
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    userId: integer("user_id").notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("push_user_idx").on(t.userId)],
);
