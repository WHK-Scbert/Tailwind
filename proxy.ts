// Sign-in wall. The landing page, the plans page and the sign-in pages are public.
// /api/cron/alerts is public too: it checks CRON_SECRET itself.
// Everything else needs a session: pages send a visitor to /login, API routes answer 401.
// The session cookie is checked here (lib/auth/session.ts) and the account id is passed
// on in a request header, which lib/auth/current.ts reads. A header of that name sent by
// the browser is always removed first, so it cannot be forged.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, USER_HEADER, readSession } from "./lib/auth/session";

const PUBLIC_PAGES = new Set(["/", "/login", "/signup", "/plans"]);
const PUBLIC_FILES = new Set(["/icon.svg", "/robots.txt", "/sw.js", "/manifest.webmanifest"]);

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const userId = readSession(req.cookies.get(SESSION_COOKIE)?.value);

  const headers = new Headers(req.headers);
  headers.delete(USER_HEADER);
  if (userId) headers.set(USER_HEADER, String(userId));
  const pass = () => NextResponse.next({ request: { headers } });

  if (userId) {
    // Someone signed in has no use for the sign-in pages.
    if (pathname === "/login" || pathname === "/signup") return NextResponse.redirect(new URL("/", req.url));
    return pass();
  }
  if (PUBLIC_PAGES.has(pathname) || PUBLIC_FILES.has(pathname) || pathname.startsWith("/api/auth/") || pathname === "/api/stripe/webhook" || pathname === "/api/cron/alerts") return pass();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in to continue.", kind: "auth" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const login = new URL("/login", req.url);
  login.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
