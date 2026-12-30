// GET ?t=AAPL,MSFT: closing prices and fundamentals for up to six tickers, for the Compare page.
import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { compareData } from "@/lib/compare";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    return NextResponse.json({ entries: await compareData(new URL(req.url).searchParams.get("t")) });
  } catch (e) {
    return handleError(e);
  }
}
