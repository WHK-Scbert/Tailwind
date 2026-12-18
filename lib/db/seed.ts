// Default factor list (spec 4.2) and default settings. Idempotent.
import { sql } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { factors, settings } from "./schema";

export const DEFAULT_FACTORS: { name: string; description: string }[] = [
  { name: "General market", description: "Broad US equity risk appetite and index direction" },
  { name: "Rates & Fed", description: "Interest rates, Fed policy and bond yields" },
  { name: "Inflation", description: "Price-level data such as CPI, PCE and wages" },
  { name: "Tech", description: "Large-cap technology and software" },
  { name: "AI", description: "AI spending, adoption and sentiment" },
  { name: "Semiconductors", description: "Chip demand, supply and export rules" },
  { name: "Financials", description: "Banks, credit conditions and lending" },
  { name: "Energy", description: "Oil, gas and power prices and supply" },
  { name: "Healthcare", description: "Pharma, biotech, insurers and policy" },
  { name: "Consumer", description: "Consumer spending, retail and sentiment" },
  { name: "Industrials", description: "Manufacturing, transport and capex" },
  { name: "Geopolitics", description: "Conflicts, sanctions, trade and elections" },
];

export interface AppSettings {
  compositeWeights: { market_exposure: number; technical: number; news: number; earnings: number };
  monthlyBudgetUsd: number;
  schedule: {
    briefMorning: string; // cron, US Eastern
    briefMidday: string;
    quotes: string;
    news: string;
    candles: string;
    earnings: string;
    nightlyBatch: string;
  };
  webSearchEnabled: boolean;
  webSearchMaxUses: number;
  useBatchForNightly: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  compositeWeights: { market_exposure: 0.3, technical: 0.25, news: 0.3, earnings: 0.15 },
  monthlyBudgetUsd: Number(process.env.MONTHLY_AI_BUDGET_USD ?? 15) || 15,
  schedule: {
    briefMorning: "0 9 * * 1-5", // 9:00 ET, before the open
    briefMidday: "30 12 * * 1-5", // 12:30 ET
    quotes: "*/15 9-16 * * 1-5", // checked against market hours in the job
    news: "0 */2 * * 1-5",
    candles: "30 16 * * 1-5", // after close
    earnings: "0 7 * * *",
    nightlyBatch: "0 22 * * 0-4", // pre-compute card scores for the next day
  },
  webSearchEnabled: false,
  webSearchMaxUses: 3,
  useBatchForNightly: true,
};

export function seedDefaults(db: BetterSQLite3Database<Record<string, unknown>>) {
  const count = db.select({ n: sql<number>`count(*)` }).from(factors).get();
  if (!count || count.n === 0) {
    for (const f of DEFAULT_FACTORS) {
      db.insert(factors).values({ name: f.name, description: f.description, active: true }).onConflictDoNothing().run();
    }
  }
  const existing = db.select({ key: settings.key }).from(settings).all();
  const have = new Set(existing.map((r) => r.key));
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (!have.has(key)) db.insert(settings).values({ key, valueJson: JSON.stringify(value) }).run();
  }
}
