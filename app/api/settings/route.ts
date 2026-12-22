import { NextResponse } from "next/server";
import cron from "node-cron";
import { z } from "zod";
import { apiError, handleError, readJson } from "@/lib/api";
import { getSettings, setSetting } from "@/lib/settings";
import { allFactors } from "@/lib/queries";
import { aiConfigured } from "@/lib/ai/client";
import { dataMode } from "@/lib/data/composite";
import { persistentDb } from "@/lib/db";
import { requireOwner } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

const Cron = z.string().refine((s) => cron.validate(s), "not a valid cron expression");
const Body = z
  .object({
    compositeWeights: z.object({ market_exposure: z.number().min(0), technical: z.number().min(0), news: z.number().min(0), earnings: z.number().min(0) }),
    monthlyBudgetUsd: z.number().min(0).max(10000),
    schedule: z.object({ briefMorning: Cron, briefMidday: Cron, quotes: Cron, news: Cron, candles: Cron, earnings: Cron, nightlyBatch: Cron }),
    webSearchEnabled: z.boolean(),
    webSearchMaxUses: z.number().int().min(1).max(10),
    useBatchForNightly: z.boolean(),
  })
  .partial();

export async function GET() {
  try {
    return NextResponse.json({
      settings: await getSettings(),
      factors: await allFactors(),
      status: { claudeConfigured: aiConfigured(), dataMode: dataMode(), schedulerEnabled: process.env.ENABLE_SCHEDULER === "true", persistentDb: persistentDb() },
    });
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(req: Request) {
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return apiError("bad_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
  try {
    await requireOwner();
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) await setSetting(k as keyof typeof parsed.data, v as never);
    }
    return NextResponse.json({ settings: await getSettings(), note: "Schedule changes apply after the server or `npm run jobs` restarts." });
  } catch (e) {
    return handleError(e);
  }
}
