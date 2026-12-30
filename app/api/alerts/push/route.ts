// This browser's push subscription. POST { subscription } stores it and turns push on.
// DELETE { endpoint } removes it.
import { NextResponse } from "next/server";
import { apiError, handleError, readJson } from "@/lib/api";
import { uid } from "@/lib/auth/current";
import { getNotifySettings, pushKey, removePushSubscription, saveNotifySettings, savePushSubscription } from "@/lib/alerts/notify";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await readJson<{ subscription: unknown }>(req);
  if (!pushKey()) return apiError("config", "Push messages are not set up on this site (VAPID keys).", 503);
  try {
    const user = await uid();
    await savePushSubscription(user, body.subscription);
    await saveNotifySettings(user, { push: true });
    return NextResponse.json(await getNotifySettings(user), { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request) {
  const body = await readJson<{ endpoint: string }>(req);
  if (typeof body.endpoint !== "string" || !body.endpoint) return apiError("bad_request", "Send { endpoint }.", 400);
  try {
    const user = await uid();
    await removePushSubscription(user, body.endpoint);
    return NextResponse.json(await getNotifySettings(user));
  } catch (e) {
    return handleError(e);
  }
}
