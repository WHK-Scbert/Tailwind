import { NextResponse } from "next/server";
import { notFound, tickerParam } from "@/lib/api";
import { candleView, RANGES, type Range } from "@/lib/views";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  const r = new URL(req.url).searchParams.get("range") ?? "6M";
  const range = (r in RANGES ? r : "6M") as Range;
  return NextResponse.json(await candleView(stock.id, range));
}
