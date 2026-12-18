// Access gate. The server holds the Claude API key, so on a public URL anyone who can
// open the app can spend it. If APP_PASSWORD is set, every request must carry it
// (browser sign-in box, any user name). On Vercel the app refuses to serve until
// APP_PASSWORD is set, unless ALLOW_PUBLIC=1 says a public deployment is intended.
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

function same(a: string, b: string) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) {
    if (process.env.VERCEL && process.env.ALLOW_PUBLIC !== "1") {
      return new NextResponse(
        "Market Pulse is deployed but locked.\n\nSet APP_PASSWORD in this project's environment variables on Vercel (Settings > Environment Variables), then redeploy.\nSet ALLOW_PUBLIC=1 instead only if anyone with the link should be able to use your Claude API key.\n",
        { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.next();
  }
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (same(given, password)) return NextResponse.next();
    } catch {
      /* fall through to the challenge */
    }
  }
  return new NextResponse("Password required.\n", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Market Pulse", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
