import type { Metadata } from "next";
import { StockView } from "@/components/StockView";

const clean = (raw: string) => decodeURIComponent(raw).trim().toUpperCase();

export async function generateMetadata({ params }: PageProps<"/stock/[symbol]">): Promise<Metadata> {
  return { title: clean((await params).symbol) };
}

export default async function StockPage({ params }: PageProps<"/stock/[symbol]">) {
  const symbol = clean((await params).symbol);
  // Key by symbol so chart range, report and chat reset when navigating between tickers.
  return <StockView key={symbol} symbol={symbol} />;
}
