// Sends a sample alert to the signed-in account by its chosen channels.
import { NextResponse } from "next/server";
import { apiError, handleError } from "@/lib/api";
import { uid } from "@/lib/auth/current";
import { sendTest } from "@/lib/alerts/notify";

export const dynamic = "force-dynamic";

const recent = new Map<number, number>();

export async function POST() {
  try {
    const user = await uid();
    // One test a minute per account, so the button cannot be used to flood an inbox.
    const last = recent.get(user) ?? 0;
    if (Date.now() - last < 60_000) return apiError("rate_limited", "Wait a minute before sending another test.", 429, { retryAt: new Date(last + 60_000).toISOString() });
    recent.set(user, Date.now());
    const r = await sendTest(user);
    return NextResponse.json(r);
  } catch (e) {
    return handleError(e);
  }
}
