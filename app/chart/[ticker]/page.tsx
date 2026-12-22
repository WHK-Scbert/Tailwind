// Full chart page: the chart workspace on its own, filling the window under the site header,
// with a watchlist of the portfolio and a symbol switcher. Any ticker opens here, on or off the
// watchlist. Reads only from the database; the chart itself fetches its candles from the API.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChartPage } from "@/components/chart/ChartPage";
import { currentPlan } from "@/lib/auth/users";
import { CHART_TICKER_RE } from "@/lib/chart/candles";
import { getStockByTicker } from "@/lib/data/cache";
import { portfolio } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ticker: string }> }): Promise<Metadata> {
  const { ticker } = await params;
  return { title: `${decodeURIComponent(ticker).toUpperCase()} chart · Tailwind` };
}

export default async function FullChartPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker: raw } = await params;
  const ticker = decodeURIComponent(raw).toUpperCase();
  if (!CHART_TICKER_RE.test(ticker)) notFound();
  const [items, plan] = await Promise.all([portfolio(), currentPlan()]);
  const current = items.find((i) => i.stock.ticker === ticker);
  // Off the watchlist: the company name is known only when another account follows the stock.
  const name = current?.stock.name ?? (await getStockByTicker(ticker))?.name ?? ticker;
  const watchlist = items.map((i) => ({
    ticker: i.stock.ticker,
    name: i.stock.name,
    price: i.quote?.price ?? null,
    changePct: i.quote?.changePct ?? null,
    spark: i.spark,
  }));
  return <ChartPage ticker={ticker} name={name} watched={Boolean(current)} watchlist={watchlist} access={{ tools: plan.chartTools, indicators: plan.chartIndicators }} />;
}
