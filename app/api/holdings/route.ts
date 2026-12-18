// GET: holdings with value, gain, sector mix and estimated dividend income.
// PUT { ticker, shares, avgCost }: set a position (shares 0 removes it).
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { storedPortfolioReview } from "@/lib/ai/jobs/portfolioReview";
import { loadFundamentals } from "@/lib/data/fundamentals";
import { holdingsView, saveHolding, stockIdFor } from "@/lib/radar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function view() {
  const [v, review] = await Promise.all([holdingsView(), storedPortfolioReview()]);
  // Dividend yield comes from the fundamentals source (cached in memory). A failure for one
  // stock leaves its income blank, it does not fail the page.
  const held = v.rows.filter((r) => r.value !== null);
  const yields = await Promise.all(held.map((r) => loadFundamentals(r.ticker).then((f) => f.returns.dividendYield, () => null)));
  const dividends = held.map((r, i) => ({ ticker: r.ticker, yieldPct: yields[i] === null ? null : yields[i]! * 100, annualIncome: yields[i] === null ? null : r.value! * yields[i]! }));
  const income = dividends.reduce((s, d) => s + (d.annualIncome ?? 0), 0);
  return { ...v, dividends, dividendIncome: income, dividendYieldPct: v.totals.value > 0 ? (income / v.totals.value) * 100 : null, review };
}

export async function GET() {
  try {
    return NextResponse.json(await view());
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(req: Request) {
  const body = await readJson<{ ticker: string; shares: number; avgCost: number | null }>(req);
  try {
    await saveHolding(await stockIdFor(body.ticker), body);
    return NextResponse.json(await view());
  } catch (e) {
    return handleError(e);
  }
}
