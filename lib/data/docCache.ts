// Small JSON document cache in the database (table doc_cache), for data that is slow or
// costly to get again: SEC financial history, earnings call summaries, portfolio reviews.
// Server only.
import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { docCache } from "../db/schema";

export interface CachedDoc<T> {
  data: T;
  fetchedAt: string;
}

export async function getDoc<T>(kind: string, key: string): Promise<CachedDoc<T> | null> {
  const [row] = await (await getDb())
    .select()
    .from(docCache)
    .where(and(eq(docCache.kind, kind), eq(docCache.key, key)));
  if (!row) return null;
  try {
    return { data: JSON.parse(row.docJson) as T, fetchedAt: row.fetchedAt };
  } catch {
    return null;
  }
}

export async function putDoc<T>(kind: string, key: string, data: T): Promise<CachedDoc<T>> {
  const fetchedAt = new Date().toISOString();
  const docJson = JSON.stringify(data);
  await (await getDb())
    .insert(docCache)
    .values({ kind, key, docJson, fetchedAt })
    .onConflictDoUpdate({ target: [docCache.kind, docCache.key], set: { docJson, fetchedAt } });
  return { data, fetchedAt };
}

export function isFresh(doc: { fetchedAt: string } | null, maxAgeMs: number): boolean {
  return Boolean(doc && Date.now() - new Date(doc.fetchedAt).getTime() < maxAgeMs);
}
