// The signed-in account.
//   GET                              { account, plan, usage }
//   POST { action: "plan", plan }    move to a plan (moving up is a request the owner approves)
//   POST { action: "code", code }    enter the owner code
//   POST { action: "trial" }         start the free trial (once per account, no card)
//   POST { action: "refund" }        ask for a refund in the first 30 days of a paid plan
import { NextResponse } from "next/server";
import { sql, eq } from "drizzle-orm";
import { apiError, handleError, readJson } from "@/lib/api";
import { AuthRequiredError, uid } from "@/lib/auth/current";
import { accountById, aiUsedToday, redeemOwnerCode, requestPlan, requestRefund, startTrial } from "@/lib/auth/users";
import { getDb } from "@/lib/db";
import { userStocks } from "@/lib/db/schema";
import { PLANS } from "@/lib/plans";

export const dynamic = "force-dynamic";

async function view() {
  const id = await uid();
  const account = await accountById(id);
  if (!account) throw new AuthRequiredError();
  const [{ n }] = await (await getDb()).select({ n: sql<number>`count(*)`.mapWith(Number) }).from(userStocks).where(eq(userStocks.userId, id));
  return { account, plan: PLANS[account.plan], usage: { aiToday: await aiUsedToday(id), stocks: n } };
}

export async function GET() {
  try {
    return NextResponse.json(await view());
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  const body = await readJson<{ action: string; plan: string; code: string }>(req);
  try {
    if (body.action === "plan") await requestPlan(body.plan);
    else if (body.action === "code") await redeemOwnerCode(body.code);
    else if (body.action === "trial") await startTrial(await uid());
    else if (body.action === "refund") await requestRefund();
    else return apiError("bad_request", 'Send { action: "plan" }, { action: "code" }, { action: "trial" } or { action: "refund" }.', 400);
    return NextResponse.json(await view());
  } catch (e) {
    return handleError(e);
  }
}
