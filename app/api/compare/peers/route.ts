// GET ?ticker=AAPL: up to five similar stocks to compare it with.
import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { findPeers } from "@/lib/compare";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    return NextResponse.json(await findPeers(new URL(req.url).searchParams.get("ticker") ?? ""));
  } catch (e) {
    return handleError(e);
  }
}
