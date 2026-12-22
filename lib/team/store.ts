// Server-side storage for agent teams and their finished runs, so research is not tied to one
// browser. Each team or run is one JSON document, exactly as the workspace holds it.
// Server only: do not import from a client component (lib/team/types.ts is the shared file).
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, onVercel, persistentDb } from "../db";
import { teamDocs } from "../db/schema";
import { BadRequestError } from "../errors";
import { sanitizeTeam, type RunState, type TeamSpec } from "./types";
import { uid } from "../auth/current";

export type DocKind = "team" | "run";

/** How many past runs the workspace gets. Older runs stay in the database. */
export const RUNS_RETURNED = 30;
/** One run holds every agent's report, so allow a few hundred kilobytes. */
export const MAX_DOC_BYTES = 1_500_000;

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * False when the database is the in-memory one a Vercel deployment falls back to without
 * DATABASE_URL. The browser then keeps teams and runs itself, as it did before.
 */
export function teamStoreIsDurable() {
  return persistentDb() || !onVercel();
}

export function docKind(raw: unknown): DocKind {
  if (raw === "team" || raw === "run") return raw;
  throw new BadRequestError('kind must be "team" or "run".');
}

export function docId(raw: unknown): string {
  if (typeof raw === "string" && ID_RE.test(raw)) return raw;
  throw new BadRequestError("id must be 1 to 80 letters, digits, dashes or underscores.");
}

function parse<T>(json: string): T | null {
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

const usableRun = (r: RunState | null): r is RunState => Boolean(r && typeof r.id === "string" && r.team && Array.isArray(r.team.agents));

export async function listTeamStore(): Promise<{ teams: TeamSpec[]; runs: RunState[] }> {
  const db = await getDb();
  const user = await uid();
  const [teamRows, runRows] = await Promise.all([
    db.select().from(teamDocs).where(and(eq(teamDocs.userId, user), eq(teamDocs.kind, "team"))).orderBy(asc(teamDocs.sortAt), asc(teamDocs.id)),
    db.select().from(teamDocs).where(and(eq(teamDocs.userId, user), eq(teamDocs.kind, "run"))).orderBy(desc(teamDocs.sortAt), desc(teamDocs.id)).limit(RUNS_RETURNED),
  ]);
  return {
    teams: teamRows.map((r) => sanitizeTeam(parse(r.docJson))).filter((t): t is TeamSpec => t !== null),
    runs: runRows.map((r) => parse<RunState>(r.docJson)).filter(usableRun),
  };
}

/** Insert or replace one document. Returns its id. */
export async function saveTeamDoc(kind: DocKind, raw: unknown): Promise<string> {
  if (!raw || typeof raw !== "object") throw new BadRequestError("doc must be a JSON object.");
  let doc: TeamSpec | RunState;
  let sortAt = new Date().toISOString();
  if (kind === "team") {
    const team = sanitizeTeam(raw);
    if (!team) throw new BadRequestError("That team has no usable agents.");
    doc = { ...team, builtin: false };
  } else {
    const run = raw as RunState;
    if (!usableRun(run)) throw new BadRequestError("That run is missing its id or its team.");
    doc = run;
    // Runs sort by when they started, so runs carried over from a browser keep their order.
    const started = Date.parse(run.startedAt);
    if (Number.isFinite(started)) sortAt = new Date(started).toISOString();
  }
  const id = docId(doc.id);
  const docJson = JSON.stringify(doc);
  if (Buffer.byteLength(docJson) > MAX_DOC_BYTES) throw new BadRequestError("That is too large to save.");
  const db = await getDb();
  // sort_at is set once: editing a team must not move it in the list.
  await db.insert(teamDocs).values({ kind, id, docJson, sortAt, userId: await uid() }).onConflictDoUpdate({ target: [teamDocs.userId, teamDocs.kind, teamDocs.id], set: { docJson } });
  return id;
}

export async function deleteTeamDoc(kind: DocKind, id: string): Promise<void> {
  const db = await getDb();
  await db.delete(teamDocs).where(and(eq(teamDocs.userId, await uid()), eq(teamDocs.kind, kind), eq(teamDocs.id, id)));
}
