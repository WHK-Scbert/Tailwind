// Database client. One better-sqlite3 connection per process, kept on globalThis
// so Next.js hot reload does not open a new one on every edit.
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";
import { migrate } from "./migrate";
import { seedDefaults } from "./seed";

export type DB = BetterSQLite3Database<typeof schema>;

interface DbHandle {
  sqlite: Database.Database;
  db: DB;
}

const g = globalThis as unknown as { __marketPulseDb?: DbHandle };

/**
 * Vercel's filesystem is read-only except /tmp, and /tmp is wiped whenever a new
 * instance starts. So on Vercel the database is a scratch cache: tables are created
 * and seeded on first use, and data does not survive a cold start.
 */
export function onVercel() {
  return Boolean(process.env.VERCEL);
}

function defaultDbUrl() {
  return onVercel() ? "file:/tmp/market-pulse.db" : "file:./data/market-pulse.db";
}

export function resolveDbPath(url = (onVercel() ? undefined : process.env.DATABASE_URL) ?? defaultDbUrl()) {
  if (url === ":memory:" || url === "file::memory:") return ":memory:";
  const p = url.startsWith("file:") ? url.slice("file:".length) : url;
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), p);
}

export function openDb(file = resolveDbPath()): DbHandle {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  migrate(sqlite);
  const db = drizzle(sqlite, { schema });
  seedDefaults(db);
  return { sqlite, db };
}

export function getDb(): DB {
  if (!g.__marketPulseDb) g.__marketPulseDb = openDb();
  return g.__marketPulseDb.db;
}

export function getSqlite(): Database.Database {
  if (!g.__marketPulseDb) g.__marketPulseDb = openDb();
  return g.__marketPulseDb.sqlite;
}

/** For tests: swap in a fresh in-memory database. */
export function useTestDb(): DbHandle {
  g.__marketPulseDb = openDb(":memory:");
  return g.__marketPulseDb;
}

export { schema };
