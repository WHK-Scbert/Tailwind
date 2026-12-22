// Owner only. GET: every account. PATCH { id, plan }: set an account's plan.
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { listAccounts, setAccountPlan } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ accounts: await listAccounts() });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: Request) {
  const body = await readJson<{ id: number; plan: string }>(req);
  try {
    await setAccountPlan(body.id, body.plan);
    return NextResponse.json({ accounts: await listAccounts() });
  } catch (e) {
    return handleError(e);
  }
}
