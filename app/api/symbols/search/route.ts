import { NextResponse } from "next/server";
import { apiError, handleError } from "@/lib/api";
import { getProvider } from "@/lib/data/composite";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 1) return apiError("bad_request", "Send ?q=", 400);
  try {
    return NextResponse.json({ results: (await getProvider().searchSymbols(q)).slice(0, 12) });
  } catch (e) {
    return handleError(e);
  }
}
