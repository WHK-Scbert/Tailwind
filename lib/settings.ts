import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { settings } from "./db/schema";
import { DEFAULT_SETTINGS, type AppSettings } from "./db/seed";

export type { AppSettings };

export async function getSettings(): Promise<AppSettings> {
  const rows = await (await getDb()).select().from(settings);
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

export async function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  await setRaw(key, value);
}

/** Free-form key/value for internal state (e.g. pending batch ids). */
export async function getRaw<T>(key: string): Promise<T | null> {
  const [row] = await (await getDb()).select().from(settings).where(eq(settings.key, key));
  if (!row) return null;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return null;
  }
}

export async function setRaw(key: string, value: unknown) {
  await (await getDb())
    .insert(settings)
    .values({ key, valueJson: JSON.stringify(value) })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value) } });
}
