// Checks every waiting price alert and sends email and push messages for the ones that fired.
// Called by Vercel Cron (vercel.json) and by any outside scheduler, such as the GitHub Actions
// workflow in .github/workflows/price-alerts.yml. Public in proxy.ts; guarded by CRON_SECRET instead.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { apiError, handleError } from "@/lib/api";
import { checkAlerts } from "@/lib/alerts/check";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function run(req: Request) {
  if (!process.env.CRON_SECRET) return apiError("config", "Set CRON_SECRET to turn on scheduled alert checks.", 503);
  if (!authorized(req)) return apiError("auth", "Wrong or missing cron secret.", 401);
  try {
    const r = await checkAlerts({ refresh: true });
    console.log(`[alerts] ${JSON.stringify(r)}`);
    return NextResponse.json({ ok: true, ...r }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return handleError(e);
  }
}

export const GET = run;
export const POST = run;
