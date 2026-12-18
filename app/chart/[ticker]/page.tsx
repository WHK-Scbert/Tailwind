// Full chart page: the chart workspace on its own, filling the window under the site header,
// with a watchlist of the portfolio and a symbol switcher. Reads only from the database;
// the chart itself fetches its candles from the API.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChartPage } from "@/components/chart/ChartPage";
import { portfolio } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ticker: string }> }): Promise<Metadata> {
  const { ticker } = await params;
  return { title: `${decodeURIComponent(ticker).toUpperCase()} chart · Market Pulse` };
}

export default async function FullChartPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker: raw } = await params;
  const ticker = decodeURIComponent(raw).toUpperCase();
  const items = await portfolio();
  const current = items.find((i) => i.stock.ticker === ticker);
  if (!current) notFound();
  const watchlist = items.map((i) => ({
    ticker: i.stock.ticker,
    name: i.stock.name,
    price: i.quote?.price ?? null,
    changePct: i.quote?.changePct ?? null,
    spark: i.spark,
  }));
  return <ChartPage ticker={ticker} name={current.stock.name} watchlist={watchlist} />;
}
