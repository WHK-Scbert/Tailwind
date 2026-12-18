"use client";

import Link from "next/link";
import { useJson, useWatchlist } from "@/lib/client";
import { fmtPrice } from "@/lib/format";
import type { MarketOverview, Quote } from "@/lib/types";
import { SearchBox } from "./SearchBox";
import { Card, Change, DemoBadge, Skeleton } from "./ui";

const POPULAR = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "TSLA", "META", "JPM"];

export function Home() {
  const market = useJson<MarketOverview>("/api/market");
  const { symbols, toggle } = useWatchlist();
  const watch = useJson<MarketOverview>(symbols.length ? `/api/market?symbols=${encodeURIComponent(symbols.join(","))}` : null);
  const watchQuotes = new Map((watch.data?.quotes ?? []).map((q) => [q.symbol, q]));

  return (
    <div className="flex flex-col gap-8">
      <section className="mx-auto w-full max-w-2xl pt-8 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Every angle on a stock, in one place</h1>
        <p className="mt-3 text-muted">
          Live quotes, charts, fundamentals, technicals and news — with a written analysis and Q&amp;A from Claude.
        </p>
        <div className="mt-6 text-left">
          <SearchBox autoFocus />
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {POPULAR.map((s) => (
            <Link key={s} href={`/stock/${s}`} className="rounded-full border border-line px-3 py-1 font-mono text-xs text-muted hover:border-accent hover:text-fg">
              {s}
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-sm font-semibold text-muted">Markets</h2>
          {market.data?.source === "demo" && <DemoBadge />}
        </div>
        {market.error ? (
          <p className="rounded-xl border border-line bg-panel px-4 py-3 text-sm text-muted">{market.error}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {market.data
              ? market.data.quotes.map((q) => <Tile key={q.symbol} q={q} />)
              : Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[92px]" />)}
          </div>
        )}
      </section>

      <Card title="Watchlist">
        {symbols.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted">
            Nothing here yet. Open a stock and choose “Add to watchlist” to track it.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {symbols.map((s) => {
              const q = watchQuotes.get(s);
              return (
                <li key={s} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-panel-2">
                  <Link href={`/stock/${encodeURIComponent(s)}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="w-20 shrink-0 font-mono font-semibold">{s}</span>
                    <span className="min-w-0 flex-1 truncate text-muted">{q?.name ?? (watch.error ? "Quote unavailable" : "…")}</span>
                    <span className="tnum font-medium">{fmtPrice(q?.price, q?.currency)}</span>
                    <Change pct={q?.changePct} className="w-20 text-right" />
                  </Link>
                  <button onClick={() => toggle(s)} aria-label={`Remove ${s} from watchlist`} className="text-muted hover:text-down">
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Tile({ q }: { q: Quote }) {
  return (
    <Link href={`/stock/${encodeURIComponent(q.symbol)}`} className="rounded-xl border border-line bg-panel p-4 hover:border-accent/60">
      <div className="truncate text-xs text-muted">{q.name}</div>
      <div className="tnum mt-1 text-xl font-semibold">{fmtPrice(q.price)}</div>
      <Change change={q.change} pct={q.changePct} className="text-sm" />
    </Link>
  );
}
