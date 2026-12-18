// GET: the stored earnings call summary, if any. POST: have Claude research and write a new one.
import { NextResponse } from "next/server";
import { handleError, notFound, readJson, tickerParam } from "@/lib/api";
import { aiConfigured, AiNotConfiguredError } from "@/lib/ai/client";
import { runEarningsCall, storedEarningsCall } from "@/lib/ai/jobs/earningsCall";

export const dynamic = "force-dynamic";
export const maxDuration = 240;

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    return NextResponse.json({ call: await storedEarningsCall(stock.ticker) });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  const body = await readJson<{ confirm: boolean }>(req);
  try {
    if (!aiConfigured()) throw new AiNotConfiguredError();
    return NextResponse.json({ call: await runEarningsCall(stock, { confirm: Boolean(body.confirm) }) });
  } catch (e) {
    return handleError(e);
  }
}
