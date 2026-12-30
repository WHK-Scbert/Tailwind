// Market overview: headline gauges, a sector heatmap, market breadth, sector returns and the economic calendar.
// Quotes come from lib/data/overview.ts (shared five-minute cache); the calendar is built in and needs no network.
import Link from "next/link";
import { PageHeader, SectionHead } from "@/components/PageHeader";
import { EmptyState } from "@/components/States";
import { SampleTag, StaleTag } from "@/components/StaleTag";
import { EconCalendar } from "@/components/market/EconCalendar";
import { SectorHeatmap } from "@/components/market/SectorHeatmap";
import { marketOverview } from "@/lib/data/overview";
import { formatNyDateTime, nyToday } from "@/lib/market/hours";
import { breadthOf, pctOf, rollUp, type Breadth, type GaugeSnap, type SectorPerf } from "@/lib/overview/compute";
import { SCHEDULE_ENDS, upcomingEvents, type EconEvent } from "@/lib/overview/calendar";
import { UNIVERSE_TICKERS } from "@/lib/overview/universe";
import { earningsCalendarAll } from "@/lib/radar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Market" };

const tone = (n: number | null) => (n === null ? undefined : n >= 0 ? "var(--pos-mid)" : "var(--neg-mid)");
const signed = (n: number | null, d = 1) => (n === null ? "n/a" : `${n > 0 ? "+" : ""}${n.toFixed(d)}%`);

function GaugeCard({ g }: { g: GaugeSnap }) {
  const value = g.kind === "yield" ? `${g.price.toFixed(2)}%` : g.price.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  // A yield's move reads best in basis points; VIX rising is bad news, so it keeps neutral colours.
  const move = g.kind === "yield" ? `${g.change > 0 ? "+" : ""}${Math.round(g.change * 100)} bp` : signed(g.changePct, 2);
  const color = g.symbol === "^VIX" || g.kind === "yield" ? "var(--text-2)" : tone(g.changePct);
  return (
    <div className="card px-4 py-3">
      <p className="eyebrow">{g.label}</p>
      <p className="num mt-1 text-lg font-semibold">{value}</p>
      <p className="num text-xs font-medium" style={{ color }}>
        {move}
      </p>
    </div>
  );
}

function Meter({ label, part, of, hint }: { label: string; part: number; of: number; hint: string }) {
  const p = pctOf(part, of);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="num font-semibold">{of ? `${p.toFixed(0)}%` : "n/a"}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fg/10" role="img" aria-label={`${label}: ${part} of ${of}`}>
        <div className="h-full rounded-full" style={{ width: `${p}%`, background: p >= 50 ? "var(--pos-mid)" : "var(--neg-mid)" }} />
      </div>
      <p className="mt-1 text-xs text-fg3">
        {part} of {of} · {hint}
      </p>
    </div>
  );
}

function BreadthPanel({ b }: { b: Breadth }) {
  const adv = pctOf(b.advancers, b.total);
  const dec = pctOf(b.decliners, b.total);
  const ratio = b.decliners ? b.advancers / b.decliners : null;
  return (
    <div className="card space-y-5 p-5">
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span>
            <span className="num font-semibold" style={{ color: "var(--pos-mid)" }}>
              {b.advancers}
            </span>{" "}
            up
          </span>
          {b.unchanged > 0 && <span className="text-xs text-fg3">{b.unchanged} flat</span>}
          <span>
            <span className="num font-semibold" style={{ color: "var(--neg-mid)" }}>
              {b.decliners}
            </span>{" "}
            down
          </span>
        </div>
        <div className="mt-1.5 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${b.advancers} stocks up, ${b.decliners} down, ${b.unchanged} flat`}>
          <div style={{ width: `${adv}%`, background: "var(--pos-mid)" }} />
          <div className="flex-1 bg-fg/10" />
          <div style={{ width: `${dec}%`, background: "var(--neg-mid)" }} />
        </div>
        <p className="mt-1 text-xs text-fg3">Advancers against decliners today{ratio !== null && <> · ratio {ratio.toFixed(2)}</>}</p>
      </div>
      <Meter label="Above 50-day average" part={b.above50} of={b.with50} hint="short-term trend" />
      <Meter label="Above 200-day average" part={b.above200} of={b.with200} hint="long-term trend" />
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg bg-fg/5 px-3 py-2">
          <p className="num text-lg font-semibold">{b.nearHigh}</p>
          <p className="text-xs text-fg2">near a 52-week high</p>
        </div>
        <div className="rounded-lg bg-fg/5 px-3 py-2">
          <p className="num text-lg font-semibold">{b.nearLow}</p>
          <p className="text-xs text-fg2">near a 52-week low</p>
        </div>
      </div>
      <p className="text-xs text-fg3">Within 2% counts as near. Breadth is measured over the {b.total} stocks in the heatmap.</p>
    </div>
  );
}

function SectorTable({ rows, benchmark, upToday }: { rows: SectorPerf[]; benchmark: SectorPerf | null; upToday: Record<string, Breadth> }) {
  const cols: { key: keyof SectorPerf; label: string }[] = [
    { key: "d1", label: "Today" },
    { key: "w1", label: "1 week" },
    { key: "m1", label: "1 month" },
    { key: "m3", label: "3 months" },
    { key: "ytd", label: "Year to date" },
    { key: "y1", label: "1 year" },
  ];
  const sorted = [...rows].sort((a, b) => (b.d1 ?? -999) - (a.d1 ?? -999));
  return (
    <div className="card overflow-x-auto p-2">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Sector</th>
            {cols.map((c) => (
              <th key={c.key} scope="col" className="text-right">
                {c.label}
              </th>
            ))}
            <th scope="col" className="text-right">Stocks up today</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const b = upToday[r.sectorId];
            return (
              <tr key={r.sectorId}>
                <th scope="row" className="text-left font-normal">
                  <span className="font-medium">{r.name}</span>
                  <Link href={`/chart/${r.etf}`} className="num ml-2 text-xs text-fg3 hover:underline">
                    {r.etf}
                  </Link>
                </th>
                {cols.map((c) => {
                  const v = r[c.key] as number | null;
                  return (
                    <td key={c.key} className="num text-right" style={{ color: tone(v) }}>
                      {signed(v)}
                    </td>
                  );
                })}
                <td className="num text-right">{b ? `${b.advancers} of ${b.total}` : "n/a"}</td>
              </tr>
            );
          })}
          {benchmark && (
            <tr style={{ borderTop: "1px solid var(--hairline-strong)" }}>
              <th scope="row" className="text-left font-semibold">
                {benchmark.name}
              </th>
              {cols.map((c) => {
                const v = benchmark[c.key] as number | null;
                return (
                  <td key={c.key} className="num text-right font-semibold" style={{ color: tone(v) }}>
                    {signed(v)}
                  </td>
                );
              })}
              <td />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default async function MarketPage() {
  const today = nyToday();
  const [overview, earnings] = await Promise.all([marketOverview(), earningsCalendarAll().catch(() => [])]);
  const earningsEvents: EconEvent[] = earnings
    .filter((e) => e.nextReportDate)
    .map((e) => ({ date: e.nextReportDate!, time: "", name: "reports earnings", importance: "medium", kind: "earnings", ticker: e.stock.ticker }));
  const events = upcomingEvents(today, 31, earningsEvents);
  const data = overview.data;
  const sectors = data ? rollUp(data.stocks) : [];
  const breadth = data ? breadthOf(data.stocks) : null;

  return (
    <div className="space-y-10">
      <PageHeader eyebrow="US stocks" title="Market">
        How the whole market is doing today: the main indexes, which sectors lead, how many stocks join in, and the data releases coming up.
      </PageHeader>

      {data && (
        <div className="-mt-4 flex flex-wrap items-center gap-2 text-xs text-fg3">
          <span>Prices as of {formatNyDateTime(data.fetchedAt)}, delayed up to 15 minutes</span>
          {data.sample && <SampleTag />}
          {overview.stale && <StaleTag reason={`Could not refresh: ${overview.error}`} />}
        </div>
      )}

      {!data ? (
        <div role="alert">
          <EmptyState title="Market data is unavailable right now">{overview.error ?? "Try again in a minute."}</EmptyState>
        </div>
      ) : (
        <>
          {data.gauges.length > 0 && (
            <section aria-label="Main indexes" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {data.gauges.map((g) => (
                <GaugeCard key={g.symbol} g={g} />
              ))}
            </section>
          )}

          <section aria-labelledby="heat-h">
            <SectionHead id="heat-h" title="Sector heatmap" hint={`${data.stocks.length} of the largest US stocks${data.stocks.length < UNIVERSE_TICKERS.length ? ` (${UNIVERSE_TICKERS.length - data.stocks.length} had no quote)` : ""}, by sector`} />
            <SectorHeatmap sectors={sectors} />
          </section>

          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <section aria-labelledby="sectors-h" className="min-w-0">
              <SectionHead id="sectors-h" title="Sector returns" hint="SPDR sector funds, best today first" />
              <SectorTable rows={data.sectors} benchmark={data.benchmark} upToday={Object.fromEntries(sectors.map((s) => [s.sectorId, s.breadth]))} />
            </section>
            <section aria-labelledby="breadth-h">
              <SectionHead id="breadth-h" title="Market breadth" />
              {breadth && <BreadthPanel b={breadth} />}
            </section>
          </div>
        </>
      )}

      <section aria-labelledby="cal-h">
        <SectionHead id="cal-h" title="Economic calendar" hint="Times are New York time" />
        <EconCalendar events={events} today={today} scheduleEnds={SCHEDULE_ENDS} />
      </section>
    </div>
  );
}
