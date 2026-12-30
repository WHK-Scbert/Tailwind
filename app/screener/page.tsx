// Stock screener: find stocks you do not follow yet, by filters or by describing them in words.
import { PageHeader } from "@/components/PageHeader";
import { Screener } from "@/components/screener/Screener";
import { aiConfigured } from "@/lib/ai/client";
import { listStocks } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Screener" };

export default async function ScreenerPage() {
  const watchlist = (await listStocks()).map((s) => s.ticker);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Find new ideas" title="Screener">
        Filter the S&amp;P 500 by price, size, sector, valuation, growth, balance sheet, analyst views and technicals, or describe what you want and let Claude build the filters. Stocks on your watchlist are included too.
      </PageHeader>
      <Screener watchlist={watchlist} claudeConfigured={aiConfigured()} />
    </div>
  );
}
