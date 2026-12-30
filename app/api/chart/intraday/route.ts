// GET ?ticker=&interval=1m|5m|15m|30m|1h: intraday bars for the chart page, pre-market and after hours included.
import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { chartIntraday } from "@/lib/chart/intraday";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(await chartIntraday(q.get("ticker") ?? "", q.get("interval") ?? ""));
  } catch (e) {
    return handleError(e);
  }
}
