// Compare: several tickers on one chart and a side-by-side table of their figures.
// The page itself reads only the watchlist from the database; prices and figures load from /api/compare.
import { CompareView } from "@/components/compare/CompareView";
import { PageHeader } from "@/components/PageHeader";
import { validTicker } from "@/lib/asset";
import { parseTickers } from "@/lib/compare/math";
import { listStocks } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compare" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ t?: string; peers?: string }> }) {
  const { t, peers } = await searchParams;
  const stocks = await listStocks();
  const watchlist = stocks.map((s) => ({ ticker: s.ticker, name: s.name }));
  // With no tickers given, start from the first two on the watchlist so the page is never blank.
  const initial = t ? parseTickers(t, validTicker) : watchlist.slice(0, 2).map((w) => w.ticker);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Side by side" title="Compare">
        Put up to six stocks on one chart and line up their valuation, growth, margins and balance sheets. Start from one stock and add the companies most like it.
      </PageHeader>
      <CompareView key={initial.join(",")} initial={initial} watchlist={watchlist} autoPeers={peers === "1"} />
    </div>
  );
}
