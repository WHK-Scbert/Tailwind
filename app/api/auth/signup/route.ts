// POST { email, password, name }: create an account on the Free plan and sign it in.
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { SESSION_COOKIE, makeSession, sessionCookieOptions } from "@/lib/auth/session";
import { createUser } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const account = await createUser(await readJson<{ email: string; password: string; name: string }>(req));
    const res = NextResponse.json({ account }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, makeSession(account.id), sessionCookieOptions());
    return res;
  } catch (e) {
    return handleError(e);
  }
}
