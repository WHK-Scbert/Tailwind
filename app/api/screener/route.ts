// GET -> every screener row with its figures; the browser filters and sorts them.
// Answers from the database at once, then brings stale data up to date after the response.
import { after, NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { ensureScreenerFresh, loadScreener } from "@/lib/screener/data";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    let data = await loadScreener();
    // First visit ever: wait for the quotes so the page is not empty (one call per 100 stocks).
    if (!data.total || !data.quotesAt) {
      await ensureScreenerFresh({ detailLimit: 0, budgetMs: 25_000 });
      data = await loadScreener();
    }
    after(() => ensureScreenerFresh({ budgetMs: 45_000 }));
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return handleError(e);
  }
}
