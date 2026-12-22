// /chart opens the full chart on the first stock in the portfolio, or on a well-known one when it is empty.
import { redirect } from "next/navigation";
import { listStocks } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ChartIndex() {
  const [first] = await listStocks();
  redirect(`/chart/${encodeURIComponent(first?.ticker ?? "AAPL")}`);
}
