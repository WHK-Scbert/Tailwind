// POST { action: "checkout", plan, interval? }: start or change a paid plan, billed "month" (default) or "year". Replies { url } (go and pay) or { changed: true }.
// POST { action: "pack" }: buy one pack of extra AI requests (Plus and Pro). Replies { url }.
// POST { action: "portal" }: replies { url } for Stripe's page to change the card, see invoices or cancel.
import { NextResponse } from "next/server";
import { apiError, handleError, readJson } from "@/lib/api";
import { AuthRequiredError, uid } from "@/lib/auth/current";
import { isBillingInterval } from "@/lib/plans";
import { billingConfigured, isPaidPlan, portalUrl, startAiPack, startPlan } from "@/lib/billing/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await readJson<{ action: string; plan: string; interval?: string }>(req);
  try {
    const id = await uid();
    if (!id) throw new AuthRequiredError();
    if (!billingConfigured()) return apiError("config", "Online payment is not set up on this site.", 503);
    const origin = new URL(req.url).origin;
    if (body.action === "portal") return NextResponse.json({ url: await portalUrl(id, origin) });
    if (body.action === "pack") return NextResponse.json(await startAiPack(id, origin));
    if (body.action === "checkout") {
      if (!isPaidPlan(body.plan)) return apiError("bad_request", "Choose Plus or Pro.", 400);
      const interval = body.interval ?? "month";
      if (!isBillingInterval(interval)) return apiError("bad_request", 'Send interval "month" or "year".', 400);
      return NextResponse.json(await startPlan(id, body.plan, origin, interval));
    }
    return apiError("bad_request", 'Send { action: "checkout" }, { action: "pack" } or { action: "portal" }.', 400);
  } catch (e) {
    return handleError(e);
  }
}
