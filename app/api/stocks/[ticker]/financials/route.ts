// GET: long-run financial statements for a portfolio stock, from SEC filings
// (stored for a day in the database); sample figures in fixture mode.
import { NextResponse } from "next/server";
import { handleError, notFound, tickerParam } from "@/lib/api";
import { latestQuote } from "@/lib/data/cache";
import { loadFinancials } from "@/lib/financials";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    const [result, quote] = await Promise.all([loadFinancials(stock.ticker), latestQuote(stock.id)]);
    return NextResponse.json({ ...result, price: quote?.price ?? null });
  } catch (e) {
    return handleError(e);
  }
}
