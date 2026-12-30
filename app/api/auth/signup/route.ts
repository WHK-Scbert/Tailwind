// POST { email, password, name }: create an account on the Free plan, start its free trial, and sign it in.
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { SESSION_COOKIE, makeSession, sessionCookieOptions } from "@/lib/auth/session";
import { createUser, startTrial } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const created = await createUser(await readJson<{ email: string; password: string; name: string }>(req));
    // Every new account tries the paid plan for a week, no card. The owner account is left as it is.
    const account = (created.plan === "free" ? await startTrial(created.id) : null) ?? created;
    const res = NextResponse.json({ account }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, makeSession(account.id), sessionCookieOptions());
    return res;
  } catch (e) {
    return handleError(e);
  }
}
