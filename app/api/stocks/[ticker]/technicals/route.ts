import { NextResponse } from "next/server";
import { notFound, tickerParam } from "@/lib/api";
import { technicalsView } from "@/lib/views";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  return NextResponse.json({ data: await technicalsView(stock.id) });
}
