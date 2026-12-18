// Database client. Postgres everywhere, through one of two drivers:
//   - DATABASE_URL is a postgres:// URL (Neon): node-postgres with a small pool.
//   - otherwise: PGlite, Postgres compiled to WebAssembly, running inside this
//     process. A folder on disk for local work, in memory for tests.
// Both speak the same SQL, so the rest of the app does not care which one it got.
// The handle is kept on globalThis so Next.js hot reload does not open a new one on every edit.
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema";
import { DDL } from "./migrate";
import { seedDefaults } from "./seed";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

interface DbHandle {
  db: DB;
  kind: "postgres" | "pglite";
  /** Where the data lives, safe to print (no password). */
  location: string;
  close: () => Promise<void>;
}

const g = globalThis as unknown as { __marketPulseDb?: Promise<DbHandle> };

export function onVercel() {
  return Boolean(process.env.VERCEL);
}

const isPostgresUrl = (url: string | undefined): url is string => /^postgres(ql)?:\/\//i.test(url ?? "");

/** True when the data is kept in a hosted Postgres (Neon) and so survives restarts and redeploys. */
/**
 * The Postgres connection string, if there is one. DATABASE_URL first; POSTGRES_URL is also
 * accepted because Vercel's storage integrations can set it under that name.
 */
export function postgresUrl(): string | undefined {
  return [process.env.DATABASE_URL, process.env.POSTGRES_URL].find(isPostgresUrl);
}

export function persistentDb() {
  return postgresUrl() !== undefined;
}

/** On Vercel without Postgres each server instance has its own empty database in memory. */
export function ephemeralDb() {
  return onVercel() && !persistentDb();
}

/**
 * The folder PGlite keeps its files in. Vercel's filesystem is read-only, so without a
 * Postgres DATABASE_URL the database there lives in memory and is lost on every cold start.
 * A value left over from the SQLite version ("file:./data/market-pulse.db") still works:
 * the ".db" ending becomes ".pglite", so the old SQLite file is left alone.
 */
export function resolveLocalDbPath(url = process.env.DATABASE_URL) {
  if (url === ":memory:" || url === "file::memory:" || url === "memory://" || onVercel()) return ":memory:";
  const p = (url || "file:./data/market-pulse.pglite").replace(/^file:/, "").replace(/\.db$/, ".pglite");
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), p);
}

// Any constant works; it only has to be the same in every instance.
const MIGRATION_LOCK = 4_815_162_342;

async function openPostgres(url: string): Promise<DbHandle> {
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  // A serverless instance handles few requests at once, and every instance holds its own pool,
  // so keep it small. Use Neon's pooled connection string ("-pooler" in the host name).
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 15_000 });
  pool.on("error", (e) => console.warn("[db] idle connection error:", e.message));
  // Two instances starting together must not create the same table at once.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await client.query(DDL);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  const db = drizzle(pool, { schema }) as unknown as DB;
  let host = "postgres";
  try {
    host = new URL(url).host;
  } catch {}
  return { db, kind: "postgres", location: host, close: () => pool.end() };
}

async function openPglite(file: string): Promise<DbHandle> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const client = await PGlite.create(file === ":memory:" ? undefined : file);
  await client.exec(DDL);
  const db = drizzle(client, { schema }) as unknown as DB;
  return { db, kind: "pglite", location: file, close: () => client.close() };
}

export async function openDb(): Promise<DbHandle> {
  const pg = postgresUrl();
  const handle = pg ? await openPostgres(pg) : await openPglite(resolveLocalDbPath());
  await seedDefaults(handle.db);
  return handle;
}

export function getDbHandle(): Promise<DbHandle> {
  if (!g.__marketPulseDb) {
    const opening = openDb();
    g.__marketPulseDb = opening;
    // Let the next request try again (database waking up, wrong URL fixed) instead of caching the failure.
    opening.catch(() => {
      if (g.__marketPulseDb === opening) g.__marketPulseDb = undefined;
    });
  }
  return g.__marketPulseDb;
}

export async function getDb(): Promise<DB> {
  return (await getDbHandle()).db;
}

/** For tests: swap in a fresh in-memory database. */
export async function useTestDb(): Promise<DbHandle> {
  const handle = openPglite(":memory:").then(async (h) => {
    await seedDefaults(h.db);
    return h;
  });
  g.__marketPulseDb = handle;
  return handle;
}

export { schema };
