// Creates the tables (idempotent) and seeds default factors and settings.
// With a Neon DATABASE_URL in .env.local this is also a quick connection check.
import "./env";
import { sql } from "drizzle-orm";
import { getDbHandle } from "../lib/db";

const handle = await getDbHandle();
const rows = (await handle.db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY table_name`)) as unknown as
  | { rows: { table_name: string }[] }
  | { table_name: string }[];
const tables = (Array.isArray(rows) ? rows : rows.rows).map((t) => t.table_name);
console.log(`Database ready: ${handle.kind === "postgres" ? `Postgres at ${handle.location}` : `local PGlite at ${handle.location}`}`);
console.log(`Tables: ${tables.join(", ")}`);
await handle.close();
