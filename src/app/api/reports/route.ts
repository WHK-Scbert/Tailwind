import type { NextRequest } from "next/server";
import { dbEnabled, listReports } from "@/lib/db";
import { normalizeSymbol } from "@/lib/market";

/** Saved AI reports for `?symbol=AAPL`, newest first. */
export async function GET(req: NextRequest) {
  if (!dbEnabled()) return Response.json({ enabled: false, reports: [] });
  let symbol: string;
  try {
    symbol = normalizeSymbol(req.nextUrl.searchParams.get("symbol") ?? "");
  } catch {
    return Response.json({ error: "Invalid symbol." }, { status: 400 });
  }
  try {
    return Response.json({ enabled: true, reports: await listReports(symbol) });
  } catch (err) {
    console.error(err);
    return Response.json({ error: "The reports database request failed." }, { status: 502 });
  }
}
