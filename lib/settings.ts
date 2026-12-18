import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { settings } from "./db/schema";
import { DEFAULT_SETTINGS, type AppSettings } from "./db/seed";

export type { AppSettings };

export function getSettings(): AppSettings {
  const rows = getDb().select().from(settings).all();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.valueJson);
    } catch {
      /* keep default */
    }
  }
  const s = out as unknown as AppSettings;
  // Merge nested objects so a new default key appears for older databases.
  s.schedule = { ...DEFAULT_SETTINGS.schedule, ...(s.schedule ?? {}) };
  s.compositeWeights = { ...DEFAULT_SETTINGS.compositeWeights, ...(s.compositeWeights ?? {}) };
  return s;
}

export function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  getDb()
    .insert(settings)
    .values({ key, valueJson: JSON.stringify(value) })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value) } })
    .run();
}

/** Free-form key/value for internal state (e.g. pending batch ids). */
export function getRaw<T>(key: string): T | null {
  const row = getDb().select().from(settings).where(eq(settings.key, key)).get();
  if (!row) return null;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return null;
  }
}

export function setRaw(key: string, value: unknown) {
  getDb()
    .insert(settings)
    .values({ key, valueJson: JSON.stringify(value) })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value) } })
    .run();
}
