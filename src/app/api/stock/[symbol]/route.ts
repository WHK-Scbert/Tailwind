import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/http";
import { getSnapshot, normalizeSymbol } from "@/lib/market";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/stock/[symbol]">) {
  try {
    const symbol = normalizeSymbol((await ctx.params).symbol);
    return Response.json(await getSnapshot(symbol));
  } catch (err) {
    return errorResponse(err);
  }
}
