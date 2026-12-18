// Creates the tables if they do not exist. Kept in step with schema.ts by hand
// so the app needs no migration step: the first request creates the database.
import type Database from "better-sqlite3";

export const DDL = `
CREATE TABLE IF NOT EXISTS stocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticker TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  exchange TEXT,
  sector TEXT,
  industry TEXT,
  added_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  profile_fetched_at TEXT
);
CREATE TABLE IF NOT EXISTS factors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS stock_exposures (
  stock_id INTEGER NOT NULL,
  factor_id INTEGER NOT NULL,
  weight REAL NOT NULL,
  reason TEXT,
  PRIMARY KEY (stock_id, factor_id)
);
CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_id INTEGER NOT NULL,
  price REAL NOT NULL,
  change_pct REAL NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS quotes_stock_idx ON quotes (stock_id, fetched_at);
CREATE TABLE IF NOT EXISTS candles (
  stock_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  open REAL NOT NULL,
  high REAL NOT NULL,
  low REAL NOT NULL,
  close REAL NOT NULL,
  volume REAL NOT NULL,
  PRIMARY KEY (stock_id, date)
);
CREATE TABLE IF NOT EXISTS news_items (
  id TEXT PRIMARY KEY,
  stock_id INTEGER,
  headline TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  published_at TEXT NOT NULL,
  sentiment TEXT,
  why_it_matters TEXT
);
CREATE INDEX IF NOT EXISTS news_stock_idx ON news_items (stock_id, published_at);
CREATE TABLE IF NOT EXISTS earnings (
  stock_id INTEGER NOT NULL,
  period TEXT NOT NULL,
  eps_actual REAL,
  eps_estimate REAL,
  revenue_actual REAL,
  revenue_estimate REAL,
  report_date TEXT,
  PRIMARY KEY (stock_id, period)
);
CREATE TABLE IF NOT EXISTS earnings_calendar (
  stock_id INTEGER PRIMARY KEY,
  next_report_date TEXT,
  fetched_at TEXT
);
CREATE TABLE IF NOT EXISTS market_briefs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  run_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  drivers_json TEXT NOT NULL,
  model TEXT NOT NULL,
  input_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS factor_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brief_id INTEGER NOT NULL,
  factor_id INTEGER NOT NULL,
  score INTEGER NOT NULL,
  rationale TEXT NOT NULL,
  confidence TEXT NOT NULL,
  driver_ids_json TEXT NOT NULL DEFAULT '[]',
  change_vs_yesterday INTEGER
);
CREATE TABLE IF NOT EXISTS stock_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_id INTEGER NOT NULL,
  run_at TEXT NOT NULL,
  outlook INTEGER NOT NULL,
  market_exposure INTEGER NOT NULL,
  technical INTEGER NOT NULL,
  news INTEGER NOT NULL,
  earnings INTEGER NOT NULL,
  confidence TEXT NOT NULL,
  one_line_reason TEXT NOT NULL,
  model TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  brief_id INTEGER,
  stale_reason TEXT
);
CREATE INDEX IF NOT EXISTS scores_stock_idx ON stock_scores (stock_id, run_at);
CREATE TABLE IF NOT EXISTS analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_id INTEGER NOT NULL,
  run_at TEXT NOT NULL,
  content_json TEXT NOT NULL,
  model TEXT NOT NULL,
  brief_id INTEGER,
  input_hash TEXT
);
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  est_cost_usd REAL NOT NULL DEFAULT 0,
  run_at TEXT NOT NULL,
  batch INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
`;

export function migrate(sqlite: Database.Database) {
  sqlite.exec(DDL);
}
