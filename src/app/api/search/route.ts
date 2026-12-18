import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/http";
import { searchSymbols } from "@/lib/market";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (!q) return Response.json({ results: [] });
  try {
    return Response.json({ results: await searchSymbols(q.slice(0, 50)) });
  } catch (err) {
    return errorResponse(err);
  }
}
