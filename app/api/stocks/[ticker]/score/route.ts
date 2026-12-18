// Runs one card scoring pass now (first pass after adding a stock, or a manual re-score).
import { NextResponse } from "next/server";
import { handleError, notFound, readJson, tickerParam } from "@/lib/api";
import { scoreStock } from "@/lib/ai/jobs/stockCard";
import { stockView } from "@/lib/views";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  const body = await readJson<{ confirm: boolean; force: boolean }>(req);
  try {
    const result = await scoreStock(stock.id, { confirm: Boolean(body.confirm), force: Boolean(body.force) });
    return NextResponse.json({ result, view: await stockView(ticker) });
  } catch (e) {
    return handleError(e);
  }
}
