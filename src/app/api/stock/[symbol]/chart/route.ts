import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/http";
import { getCandles, normalizeSymbol } from "@/lib/market";
import { CHART_RANGES, type ChartRange } from "@/lib/types";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/stock/[symbol]/chart">) {
  try {
    const symbol = normalizeSymbol((await ctx.params).symbol);
    const requested = req.nextUrl.searchParams.get("range") as ChartRange | null;
    const range = requested && CHART_RANGES.includes(requested) ? requested : "1Y";
    return Response.json({ symbol, range, candles: await getCandles(symbol, range) });
  } catch (err) {
    return errorResponse(err);
  }
}
