// Price alerts. GET lists them (and marks those the stored price has passed).
// POST { ticker, direction, price, note } adds one. DELETE ?id= removes one.
import { NextResponse } from "next/server";
import { apiError, handleError, readJson } from "@/lib/api";
import { createAlert, deleteAlert, listAlerts, stockIdFor } from "@/lib/radar";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ alerts: await listAlerts() });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  const body = await readJson<{ ticker: string; direction: string; price: number; note: string }>(req);
  try {
    await createAlert(await stockIdFor(body.ticker), body);
    return NextResponse.json({ alerts: await listAlerts() }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return apiError("bad_request", "Send ?id=<alert id>.", 400);
  try {
    await deleteAlert(id);
    return NextResponse.json({ alerts: await listAlerts() });
  } catch (e) {
    return handleError(e);
  }
}
