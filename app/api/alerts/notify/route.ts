// How the signed-in account hears about fired price alerts.
// GET returns the settings. PUT { email?, push? } changes them.
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { uid } from "@/lib/auth/current";
import { getNotifySettings, saveNotifySettings } from "@/lib/alerts/notify";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getNotifySettings(await uid()));
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(req: Request) {
  const body = await readJson<{ email: boolean; push: boolean }>(req);
  try {
    const user = await uid();
    await saveNotifySettings(user, body);
    return NextResponse.json(await getNotifySettings(user));
  } catch (e) {
    return handleError(e);
  }
}
