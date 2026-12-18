import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/http";
import { getMarketOverview, getQuotes, normalizeSymbol, SOURCE } from "@/lib/market";

/** Index overview, or quotes for `?symbols=AAPL,MSFT` (used by the watchlist). */
export async function GET(req: NextRequest) {
  try {
    const symbols = req.nextUrl.searchParams.get("symbols");
    if (!symbols) return Response.json(await getMarketOverview());
    const list = symbols.split(",").filter(Boolean).map(normalizeSymbol);
    return Response.json({ source: SOURCE, quotes: list.length ? await getQuotes(list) : [] });
  } catch (err) {
    return errorResponse(err);
  }
}
