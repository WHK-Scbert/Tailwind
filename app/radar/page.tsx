// Radar: dips, upcoming earnings and price alerts across the portfolio.
// Renders from the database only: no provider or Claude calls. An alert that fires as the page
// loads is sent by email and push (lib/alerts/notify.ts).
import Link from "next/link";
import { AlertsPanel } from "@/components/AlertsPanel";
import { PageHeader, SectionHead } from "@/components/PageHeader";
import { EmptyState } from "@/components/States";
import { DIP_LABEL, dipLevel, type DipLevel } from "@/lib/dips";
import { dipFinder, earningsCalendarAll, listAlerts } from "@/lib/radar";
import { getNotifySettings } from "@/lib/alerts/notify";
import { uid } from "@/lib/auth/current";
import { priceText } from "@/lib/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Radar" };

const TONE: Record<DipLevel, string | undefined> = { deep: "var(--neg-mid)", dip: "var(--warn)", pullback: "var(--accent)", none: undefined };
const signed = (n: number | null, d = 1) => (n === null ? "n/a" : `${n > 0 ? "+" : ""}${n.toFixed(d)}%`);
const tone = (n: number | null) => (n === null ? undefined : n >= 0 ? "var(--pos-mid)" : "var(--neg-mid)");

function daysUntil(date: string): number {
  return Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(new Date().toISOString().slice(0, 10) + "T00:00:00Z")) / 86400_000);
}

export default async function RadarPage() {
  const [dips, cal, alerts, notify] = await Promise.all([dipFinder(), earningsCalendarAll(), listAlerts(), uid().then(getNotifySettings)]);
  const tickers = dips.map((d) => ({ ticker: d.stock.ticker, price: d.trend?.price ?? null }));
  return (
    <div className="space-y-10">
      <PageHeader eyebrow="Across your portfolio" title="Radar">
        Which stocks have fallen from their highs, who reports earnings next, and price levels you asked to be told about.
      </PageHeader>

      <section aria-labelledby="dips-h">
        <SectionHead id="dips-h" title="Dip Finder" hint="Deepest fall from the 52-week high first" />
        {!dips.length ? (
          <EmptyState title="No stocks yet">Add stocks on the Portfolio page.</EmptyState>
        ) : (
          <div className="card overflow-x-auto p-2">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Stock</th>
                  <th scope="col" className="text-right">Price</th>
                  <th scope="col" className="text-right">From 52-week high</th>
                  <th scope="col" className="min-w-40">52-week range</th>
                  <th scope="col" className="text-right">vs 200-day avg</th>
                  <th scope="col" className="text-right">vs 50-day avg</th>
                  <th scope="col" className="text-right">1 month</th>
                  <th scope="col" className="text-right">RSI 14</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {dips.map(({ stock, trend: t }) => {
                  const level = t ? dipLevel(t) : null;
                  return (
                    <tr key={stock.id}>
                      <th scope="row" className="text-left font-normal">
                        <Link href={`/stock/${encodeURIComponent(stock.ticker)}`} className="num font-semibold hover:underline">
                          {stock.ticker}
                        </Link>
                        <span className="block max-w-44 truncate text-xs text-fg3">{stock.name}</span>
                      </th>
                      {!t ? (
                        <td colSpan={8} className="text-sm text-fg3">
                          Not enough price history yet.
                        </td>
                      ) : (
                        <>
                          <td className="num text-right">{priceText(t.price)}</td>
                          <td className="num text-right" style={{ color: t.offHighPct <= -7 ? "var(--neg-mid)" : undefined }}>
                            {t.offHighPct.toFixed(1)}%
                          </td>
                          <td>
                            <div className="flex items-center gap-2" title={`Low ${priceText(t.low52w)}, high ${priceText(t.high52w)}`}>
                              <span className="num text-[11px] text-fg3">{priceText(t.low52w)}</span>
                              <span className="relative h-1.5 min-w-12 flex-1 rounded-full bg-fg/10">
                                <span className="absolute top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-sm" style={{ left: `${Math.min(100, Math.max(0, t.rangePos))}%`, background: "var(--accent)" }} />
                              </span>
                              <span className="num text-[11px] text-fg3">{priceText(t.high52w)}</span>
                            </div>
                          </td>
                          <td className="num text-right" style={{ color: tone(t.vs200Pct) }}>{signed(t.vs200Pct)}</td>
                          <td className="num text-right" style={{ color: tone(t.vs50Pct) }}>{signed(t.vs50Pct)}</td>
                          <td className="num text-right" style={{ color: tone(t.change1mPct) }}>{signed(t.change1mPct)}</td>
                          <td className="num text-right" title={t.rsi14 !== null && t.rsi14 < 30 ? "Under 30: often called oversold" : undefined} style={{ color: t.rsi14 !== null && t.rsi14 < 30 ? "var(--warn)" : undefined }}>
                            {t.rsi14 === null ? "n/a" : t.rsi14.toFixed(0)}
                          </td>
                          <td>
                            <span className="pill whitespace-nowrap" style={{ "--tone": TONE[level!] } as React.CSSProperties}>
                              {DIP_LABEL[level!]}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-fg3">
          Pullback: 7% or more below the high. Dip: 15% or more. Deep dip: 30% or more. A fall can be a bargain or a warning; check why the price fell before acting.
        </p>
      </section>

      <section aria-labelledby="cal-h">
        <SectionHead id="cal-h" title="Earnings calendar" hint="Soonest first" />
        {!cal.length ? (
          <EmptyState title="No stocks yet" />
        ) : (
          <div className="card overflow-x-auto p-2">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Stock</th>
                  <th scope="col">Next report</th>
                  <th scope="col">Beat or miss, oldest to newest</th>
                  <th scope="col" className="text-right">Beat rate</th>
                  <th scope="col" className="text-right">Last surprise</th>
                </tr>
              </thead>
              <tbody>
                {cal.map(({ stock, nextReportDate, record }) => {
                  const d = nextReportDate ? daysUntil(nextReportDate) : null;
                  const beats = record.filter((r) => r.beat).length;
                  const last = record[record.length - 1]?.surprisePct ?? null;
                  return (
                    <tr key={stock.id}>
                      <th scope="row" className="text-left font-normal">
                        <Link href={`/stock/${encodeURIComponent(stock.ticker)}`} className="num font-semibold hover:underline">
                          {stock.ticker}
                        </Link>
                      </th>
                      <td className="whitespace-nowrap">
                        {nextReportDate ? (
                          <>
                            <span className="num">{nextReportDate}</span>
                            {d !== null && d >= 0 && (
                              <span className="pill ml-2" style={{ "--tone": d <= 7 ? "var(--warn)" : undefined } as React.CSSProperties}>
                                {d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`}
                              </span>
                            )}
                            {d !== null && d < 0 && <span className="ml-2 text-xs text-fg3">passed</span>}
                          </>
                        ) : (
                          <span className="text-fg3">not announced</span>
                        )}
                      </td>
                      <td>
                        {record.length ? (
                          <span className="flex gap-1" role="img" aria-label={`${beats} beats in ${record.length} quarters`}>
                            {record.map((r) => (
                              <span
                                key={r.period}
                                title={`${r.period}: ${r.beat ? "beat" : "miss"}${r.surprisePct === null ? "" : ` by ${Math.abs(r.surprisePct).toFixed(1)}%`}`}
                                className="h-4 w-3 rounded-sm"
                                style={{ background: r.beat ? "var(--pos-mid)" : "var(--neg-mid)" }}
                              />
                            ))}
                          </span>
                        ) : (
                          <span className="text-fg3">n/a</span>
                        )}
                      </td>
                      <td className="num text-right">{record.length ? `${beats} of ${record.length}` : "n/a"}</td>
                      <td className="num text-right" style={{ color: tone(last) }}>{signed(last)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="alerts-h">
        <SectionHead id="alerts-h" title="Price alerts" />
        <AlertsPanel initial={alerts} tickers={tickers} notify={notify} />
      </section>
    </div>
  );
}
