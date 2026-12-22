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

// Postgres returns count() and integer sums as strings (they are 64-bit), so every aggregate is mapped to a number.
const num = (q: ReturnType<typeof sql>) => q.mapWith(Number);

export async function monthToDateUsd(): Promise<number> {
  const [row] = await (await getDb())
    .select({ total: num(sql`coalesce(sum(${aiUsage.estCostUsd}), 0)`) })
    .from(aiUsage)
    .where(sql`${aiUsage.runAt} >= ${monthStartIso()}`);
  return row?.total ?? 0;
}

export async function overBudget(): Promise<boolean> {
  return (await monthToDateUsd()) >= (await getSettings()).monthlyBudgetUsd;
}

/** On-demand jobs: throw unless the user confirmed, when the cap is passed. */
export async function assertBudget(confirm: boolean) {
  // Imported here: lib/auth/users imports settings, which this file also uses.
  const { PlanLimitError, chargeAiRequest, isOwner } = await import("../auth/users");
  const owner = await isOwner();
  if (!(owner && confirm)) {
    const mtd = await monthToDateUsd();
    const cap = (await getSettings()).monthlyBudgetUsd;
    if (mtd >= cap) {
      // Only the owner, who pays for Claude, may choose to go past the cap.
      if (!owner) throw new PlanLimitError("AI features are paused for the rest of this month: the site has reached its monthly AI budget.");
      throw new BudgetConfirmRequiredError(mtd, cap);
    }
  }
  // Every on-demand Claude request counts against the account's daily allowance.
  await chargeAiRequest();
}

export interface UsageSummary {
  monthToDateUsd: number;
  capUsd: number;
  rowCount: number;
  byDay: { day: string; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number }[];
  byJob: { job: string; model: string; runs: number; costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number }[];
}

export async function usageSummary(days = 31): Promise<UsageSummary> {
  const db = await getDb();
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const byDay = await db
    .select({
      day: sql<string>`substr(${aiUsage.runAt}, 1, 10)`,
      costUsd: num(sql`sum(${aiUsage.estCostUsd})`),
      inputTokens: num(sql`sum(${aiUsage.inputTokens})`),
      outputTokens: num(sql`sum(${aiUsage.outputTokens})`),
      cacheReadTokens: num(sql`sum(${aiUsage.cacheReadTokens})`),
    })
    .from(aiUsage)
    .where(sql`${aiUsage.runAt} >= ${since}`)
    .groupBy(sql`substr(${aiUsage.runAt}, 1, 10)`)
    .orderBy(sql`1 desc`);
  const byJob = await db
    .select({
      job: aiUsage.job,
      model: aiUsage.model,
      runs: num(sql`count(*)`),
      costUsd: num(sql`sum(${aiUsage.estCostUsd})`),
      inputTokens: num(sql`sum(${aiUsage.inputTokens})`),
      outputTokens: num(sql`sum(${aiUsage.outputTokens})`),
      cacheReadTokens: num(sql`sum(${aiUsage.cacheReadTokens})`),
    })
    .from(aiUsage)
    .where(sql`${aiUsage.runAt} >= ${monthStartIso()}`)
    .groupBy(aiUsage.job, aiUsage.model)
    .orderBy(aiUsage.job, aiUsage.model);
  const [counted] = await db.select({ n: num(sql`count(*)`) }).from(aiUsage).where(sql`${aiUsage.runAt} >= ${monthStartIso()}`);
  return { monthToDateUsd: await monthToDateUsd(), capUsd: (await getSettings()).monthlyBudgetUsd, rowCount: counted?.n ?? 0, byDay, byJob };
}
