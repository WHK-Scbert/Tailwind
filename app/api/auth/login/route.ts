// POST { email, password }: sign in.
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { SESSION_COOKIE, makeSession, sessionCookieOptions } from "@/lib/auth/session";
import { signIn } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const account = await signIn(await readJson<{ email: string; password: string }>(req));
    const res = NextResponse.json({ account });
    res.cookies.set(SESSION_COOKIE, makeSession(account.id), sessionCookieOptions());
    return res;
  } catch (e) {
    return handleError(e);
  }
}
