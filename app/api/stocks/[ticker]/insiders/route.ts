// GET: recent insider trades for a portfolio stock (Yahoo Finance, 30-minute in-memory cache).
import { NextResponse } from "next/server";
import { handleError, notFound, tickerParam } from "@/lib/api";
import { loadInsiders } from "@/lib/financials";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    return NextResponse.json({ data: await loadInsiders(stock.ticker) });
  } catch (e) {
    return handleError(e);
  }
}
