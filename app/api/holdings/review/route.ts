// POST: Claude reviews the holdings as a portfolio (concentration, shared risks, open questions).
import { NextResponse } from "next/server";
import { BadRequestError, handleError, readJson } from "@/lib/api";
import { aiConfigured, AiNotConfiguredError } from "@/lib/ai/client";
import { runPortfolioReview } from "@/lib/ai/jobs/portfolioReview";
import { portfolio } from "@/lib/queries";
import { dipFinder, earningsCalendarAll, holdingsView } from "@/lib/radar";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = await readJson<{ confirm: boolean }>(req);
  try {
    if (!aiConfigured()) throw new AiNotConfiguredError();
    const [v, dips, cal, items] = await Promise.all([holdingsView(), dipFinder(), earningsCalendarAll(), portfolio()]);
    const held = v.rows.filter((r) => r.value !== null);
    if (!held.length) throw new BadRequestError("Enter the shares you hold for at least one stock first.");
    const dipBy = new Map(dips.map((d) => [d.stock.ticker, d.trend]));
    const calBy = new Map(cal.map((c) => [c.stock.ticker, c.nextReportDate]));
    const scoreBy = new Map(items.map((i) => [i.stock.ticker, i.score?.outlook ?? null]));
    const review = await runPortfolioReview(
      held.map((r) => ({
        ticker: r.ticker,
        name: r.name,
        sector: r.sector,
        weightPct: r.weightPct ?? 0,
        gainPct: r.gainPct,
        offHighPct: dipBy.get(r.ticker)?.offHighPct ?? null,
        vs200Pct: dipBy.get(r.ticker)?.vs200Pct ?? null,
        outlook: scoreBy.get(r.ticker) ?? null,
        nextEarnings: calBy.get(r.ticker) ?? null,
      })),
      { value: v.totals.value, gainPct: v.totals.gainPct },
      { confirm: Boolean(body.confirm) },
    );
    return NextResponse.json({ review });
  } catch (e) {
    return handleError(e);
  }
}
