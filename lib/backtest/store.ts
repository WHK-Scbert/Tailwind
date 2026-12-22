// Saved backtest strategies, kept in the same documents table as agent teams (kind "strategy").
// Server only.
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { teamDocs } from "../db/schema";
import { BadRequestError } from "../errors";
import { uid } from "../auth/current";
import { checkStrategy, parseStrategy, type SavedStrategy } from "./formula";

const KIND = "strategy";
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_BYTES = 60_000;

export function strategyId(raw: unknown): string {
  if (typeof raw === "string" && ID_RE.test(raw)) return raw;
  throw new BadRequestError("id must be 1 to 80 letters, digits, dashes or underscores.");
}

/** Check a strategy sent by the browser. Throws a 400 with the reasons. */
export function parseSaved(raw: unknown): SavedStrategy {
  const r = raw as Partial<SavedStrategy> | null;
  if (!r || typeof r !== "object") throw new BadRequestError("Send { strategy }.");
  const formula = parseStrategy(r.formula);
  if (!formula.success) throw new BadRequestError("The formula is not in the expected format.");
  const problems = checkStrategy(formula.data);
  if (problems.length) throw new BadRequestError(`The formula cannot be run: ${problems.slice(0, 3).join(" ")}`);
  const now = new Date().toISOString();
  const name = String(r.name ?? formula.data.name).trim().slice(0, 80) || "Untitled strategy";
  return {
    id: strategyId(r.id),
    name,
    description: String(r.description ?? "").slice(0, 4000),
    formula: formula.data,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : now,
    updatedAt: now,
  };
}

export async function listStrategies(): Promise<SavedStrategy[]> {
  const db = await getDb();
  const rows = await db.select().from(teamDocs).where(and(eq(teamDocs.userId, await uid()), eq(teamDocs.kind, KIND))).orderBy(asc(teamDocs.sortAt), asc(teamDocs.id));
  return rows.flatMap((row) => {
    try {
      const s = JSON.parse(row.docJson) as SavedStrategy;
      const formula = parseStrategy(s.formula);
      return formula.success ? [{ ...s, formula: formula.data }] : [];
    } catch {
      return [];
    }
  });
}

export async function saveStrategy(s: SavedStrategy): Promise<void> {
  const docJson = JSON.stringify(s);
  if (Buffer.byteLength(docJson) > MAX_BYTES) throw new BadRequestError("That strategy is too large to save.");
  const db = await getDb();
  await db
    .insert(teamDocs)
    .values({ kind: KIND, id: s.id, docJson, sortAt: s.createdAt, userId: await uid() })
    .onConflictDoUpdate({ target: [teamDocs.userId, teamDocs.kind, teamDocs.id], set: { docJson } });
}

export async function deleteStrategy(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(teamDocs).where(and(eq(teamDocs.userId, await uid()), eq(teamDocs.kind, KIND), eq(teamDocs.id, id)));
}
