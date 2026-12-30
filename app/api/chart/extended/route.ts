// GET ?ticker=: the pre-market or after-hours price, or { extended: null } during the regular session.
import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { chartExtendedQuote } from "@/lib/chart/intraday";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    return NextResponse.json({ extended: await chartExtendedQuote(new URL(req.url).searchParams.get("ticker") ?? "") });
  } catch (e) {
    return handleError(e);
  }
}
