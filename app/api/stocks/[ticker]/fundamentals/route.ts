// GET: fundamentals and analyst consensus for a portfolio stock. Fetched from Yahoo Finance
// on demand (10-minute in-memory cache); sample figures in fixture mode.
import { NextResponse } from "next/server";
import { handleError, notFound, tickerParam } from "@/lib/api";
import { fundamentalsEmpty, loadFundamentals } from "@/lib/data/fundamentals";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    const data = await loadFundamentals(stock.ticker);
    return NextResponse.json({ data, empty: fundamentalsEmpty(data) });
  } catch (e) {
    return handleError(e);
  }
}
