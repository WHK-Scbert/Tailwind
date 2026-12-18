// Budget guard and usage summaries (spec 6.4). Month-to-date cost is the sum of
// ai_usage.est_cost_usd for the current calendar month (US Eastern).
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { aiUsage } from "../db/schema";
import { getSettings } from "../settings";
import { nyToday } from "../market/hours";

export class BudgetConfirmRequiredError extends Error {
  constructor(
    public monthToDateUsd: number,
    public capUsd: number,
  ) {
    super(`This month's estimated Claude cost ($${monthToDateUsd.toFixed(2)}) is past the $${capUsd.toFixed(2)} cap. Confirm to run anyway.`);
    this.name = "BudgetConfirmRequiredError";
  }
}

function monthStartIso() {
  const today = nyToday(); // YYYY-MM-DD in New York
  return `${today.slice(0, 7)}-01`;
}

export function monthToDateUsd(): number {
  const row = getDb()
    .select({ total: sql<number>`coalesce(sum(${aiUsage.estCostUsd}), 0)` })
    .from(aiUsage)
    .where(sql`${aiUsage.runAt} >= ${monthStartIso()}`)
    .get();
  return row?.total ?? 0;
}

export function overBudget(): boolean {
  return monthToDateUsd() >= getSettings().monthlyBudgetUsd;
}

/** On-demand jobs: throw unless the user confirmed, when the cap is passed. */
export function assertBudget(confirm: boolean) {
  if (confirm) return;
  const mtd = monthToDateUsd();
  const cap = getSettings().monthlyBudgetUsd;
  if (mtd >= cap) throw new BudgetConfirmRequiredError(mtd, cap);
}

export interface UsageSummary {
  monthToDateUsd: number;
  capUsd: number;
  rowCount: number;
  byDay: { day: string; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number }[];
  byJob: { job: string; model: string; runs: number; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number }[];
}

export function usageSummary(days = 31): UsageSummary {
  const db = getDb();
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const byDay = db
    .select({
      day: sql<string>`substr(${aiUsage.runAt}, 1, 10)`,
      costUsd: sql<number>`sum(${aiUsage.estCostUsd})`,
      inputTokens: sql<number>`sum(${aiUsage.inputTokens})`,
      outputTokens: sql<number>`sum(${aiUsage.outputTokens})`,
      cacheReadTokens: sql<number>`sum(${aiUsage.cacheReadTokens})`,
    })
    .from(aiUsage)
    .where(sql`${aiUsage.runAt} >= ${since}`)
    .groupBy(sql`substr(${aiUsage.runAt}, 1, 10)`)
    .orderBy(sql`1 desc`)
    .all();
  const byJob = db
    .select({
      job: aiUsage.job,
      model: aiUsage.model,
      runs: sql<number>`count(*)`,
      costUsd: sql<number>`sum(${aiUsage.estCostUsd})`,
      inputTokens: sql<number>`sum(${aiUsage.inputTokens})`,
      outputTokens: sql<number>`sum(${aiUsage.outputTokens})`,
      cacheReadTokens: sql<number>`sum(${aiUsage.cacheReadTokens})`,
    })
    .from(aiUsage)
    .where(sql`${aiUsage.runAt} >= ${monthStartIso()}`)
    .groupBy(aiUsage.job, aiUsage.model)
    .all();
  const rowCount = db.select({ n: sql<number>`count(*)` }).from(aiUsage).where(sql`${aiUsage.runAt} >= ${monthStartIso()}`).get()?.n ?? 0;
  return { monthToDateUsd: monthToDateUsd(), capUsd: getSettings().monthlyBudgetUsd, rowCount, byDay, byJob };
}
