// GET ?ticker=: daily candles for the chart page, for any ticker, on or off the watchlist.
import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { chartCandles } from "@/lib/chart/candles";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    return NextResponse.json(await chartCandles(new URL(req.url).searchParams.get("ticker") ?? ""));
  } catch (e) {
    return handleError(e);
  }
}
