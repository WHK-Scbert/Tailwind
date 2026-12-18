import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

/**
 * Neon (serverless Postgres) storage for the watchlist and saved AI reports.
 *
 * Optional: without DATABASE_URL the app still runs, the watchlist stays in the
 * browser and reports are not kept. Tables are created on first use, so there is
 * no separate migration step.
 */

export interface SavedReport {
  id: number;
  symbol: string;
  content: string;
  model: string;
  source: string;
  createdAt: string;
}

type Sql = NeonQueryFunction<false, false>;

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

export const dbEnabled = () => url() !== "";

let ready: Promise<Sql> | undefined;

function db(): Promise<Sql> {
  if (!ready) {
    ready = (async () => {
      const sql = neon(url());
      await sql`
        CREATE TABLE IF NOT EXISTS watchlist (
          symbol   TEXT PRIMARY KEY,
          added_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS reports (
          id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          symbol     TEXT NOT NULL,
          content    TEXT NOT NULL,
          model      TEXT NOT NULL,
          source     TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`CREATE INDEX IF NOT EXISTS reports_symbol_created ON reports (symbol, created_at DESC)`;
      return sql;
    })();
    // Let the next request retry if setup failed (bad URL, database waking up).
    ready.catch(() => (ready = undefined));
  }
  return ready;
}

/* ---------- Watchlist ---------- */

export async function listWatchlist(): Promise<string[]> {
  const sql = await db();
  const rows = await sql`SELECT symbol FROM watchlist ORDER BY added_at, symbol`;
  return rows.map((r) => r.symbol as string);
}

export async function addToWatchlist(symbols: string[]): Promise<void> {
  if (!symbols.length) return;
  const sql = await db();
  // WITH ORDINALITY keeps the given order when several symbols arrive at once.
  await sql`
    INSERT INTO watchlist (symbol, added_at)
    SELECT s, now() + n * interval '1 microsecond'
    FROM unnest(${symbols}::text[]) WITH ORDINALITY AS t(s, n)
    ON CONFLICT (symbol) DO NOTHING`;
}

export async function removeFromWatchlist(symbol: string): Promise<void> {
  const sql = await db();
  await sql`DELETE FROM watchlist WHERE symbol = ${symbol}`;
}

/* ---------- AI reports ---------- */

export async function saveReport(r: { symbol: string; content: string; model: string; source: string }): Promise<void> {
  const sql = await db();
  await sql`
    INSERT INTO reports (symbol, content, model, source)
    VALUES (${r.symbol}, ${r.content}, ${r.model}, ${r.source})`;
}

/** Newest first. */
export async function listReports(symbol: string, limit = 10): Promise<SavedReport[]> {
  const sql = await db();
  const rows = await sql`
    SELECT id, symbol, content, model, source, created_at
    FROM reports
    WHERE symbol = ${symbol}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}`;
  return rows.map((r) => ({
    id: Number(r.id),
    symbol: r.symbol as string,
    content: r.content as string,
    model: r.model as string,
    source: r.source as string,
    createdAt: new Date(r.created_at as string).toISOString(),
  }));
}
