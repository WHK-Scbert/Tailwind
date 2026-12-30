// "Refresh now": refresh quotes, daily candles and market news, run the market brief, then re-score the cards.
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { listStocks } from "@/lib/queries";
import { refreshCandles, refreshQuote } from "@/lib/data/cache";
import { aiConfigured } from "@/lib/ai/client";
import { assertBudget } from "@/lib/ai/budget";
import { runMarketBrief } from "@/lib/ai/jobs/marketBrief";
import { scoreAllStocks } from "@/lib/ai/jobs/stockCard";
import { checkAlerts } from "@/lib/alerts/check";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = await readJson<{ confirm: boolean; force: boolean }>(req);
  try {
    const quoteErrors: string[] = [];
    for (const s of await listStocks()) {
      try {
        await refreshQuote(s.id, s.ticker);
        // Without the scheduler (Vercel), this is the only way new daily bars reach followed stocks.
        await refreshCandles(s.id, s.ticker);
      } catch (e) {
        quoteErrors.push(`${s.ticker}: ${(e as Error).message}`);
      }
    }
    // New prices can fire price alerts on any account; send those messages now.
    await checkAlerts().catch((e) => console.error(`[alerts] check after refresh failed: ${(e as Error).message}`));
    if (!aiConfigured()) {
      return NextResponse.json({ ok: true, quotesOnly: true, quoteErrors, note: "Claude is not configured, so only prices were refreshed." });
    }
    await assertBudget(Boolean(body.confirm));
    const brief = await runMarketBrief({ confirm: true, force: Boolean(body.force) });
    const cards = await scoreAllStocks({ confirm: true });
    return NextResponse.json({ ok: brief.ok, brief, cards, quoteErrors });
  } catch (e) {
    return handleError(e);
  }
}
