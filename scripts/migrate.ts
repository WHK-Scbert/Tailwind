// Creates the SQLite file and tables (idempotent) and seeds default factors and settings.
import "./env";
import { getSqlite } from "../lib/db";
import { resolveDbPath } from "../lib/db";

const db = getSqlite();
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as { name: string }[];
console.log(`Database ready at ${resolveDbPath()}`);
console.log(`Tables: ${tables.map((t) => t.name).join(", ")}`);
