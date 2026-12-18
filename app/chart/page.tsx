// /chart opens the full chart on the first stock in the portfolio.
import Link from "next/link";
import { redirect } from "next/navigation";
import { listStocks } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ChartIndex() {
  const [first] = await listStocks();
  if (first) redirect(`/chart/${encodeURIComponent(first.ticker)}`);
  return (
    <div className="card mx-auto mt-10 max-w-lg p-10 text-center">
      <p className="serif text-3xl">Add a stock to start charting.</p>
      <p className="mt-2 text-sm text-fg2">The chart works on the stocks in your portfolio, since that is where price history is stored.</p>
      <Link href="/" className="btn mt-5" style={{ color: "var(--text)" }}>
        Go to the portfolio
      </Link>
    </div>
  );
}
