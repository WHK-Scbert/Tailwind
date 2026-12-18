"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PortfolioItem } from "@/lib/queries";
import { StockCard } from "./StockCard";
import { AddStockModal } from "./AddStockModal";
import { SectionHead } from "./PageHeader";
import { PendingStockCard, type PendingStock } from "./PendingStockCard";

type SortKey = "manual" | "outlook" | "change" | "alpha";
const SORTS: [SortKey, string][] = [
  ["manual", "My order"],
  ["outlook", "Outlook"],
  ["change", "Day change"],
  ["alpha", "A to Z"],
];

export function PortfolioGrid({ items, now, claudeConfigured }: { items: PortfolioItem[]; now: number; claudeConfigured: boolean }) {
  const [sort, setSort] = useState<SortKey>("manual");
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  // Stocks being added: shown as placeholder cards until the refreshed list includes them.
  const [pending, setPending] = useState<PendingStock[]>([]);
  useEffect(() => {
    setPending((ps) => {
      const next = ps.filter((p) => p.status === "failed" || !items.some((it) => it.stock.ticker === p.ticker));
      return next.length === ps.length ? ps : next;
    });
  }, [items]);
  const onAddStart = useCallback((ticker: string, name: string) => {
    setPending((ps) => [...ps.filter((p) => p.ticker !== ticker), { ticker, name, status: "loading" }]);
  }, []);
  const onAdded = useCallback(() => router.refresh(), [router]);
  const onAddFailed = useCallback((ticker: string, error: string) => {
    setPending((ps) => ps.map((p) => (p.ticker === ticker ? { ...p, status: "failed", error } : p)));
  }, []);
  const shownPending = pending.filter((p) => !items.some((it) => it.stock.ticker === p.ticker));
  const sorted = useMemo(() => {
    const a = [...items];
    if (sort === "outlook") a.sort((x, y) => (y.score?.outlook ?? -99) - (x.score?.outlook ?? -99));
    else if (sort === "change") a.sort((x, y) => (y.quote?.changePct ?? -999) - (x.quote?.changePct ?? -999));
    else if (sort === "alpha") a.sort((x, y) => x.stock.ticker.localeCompare(y.stock.ticker));
    return a;
  }, [items, sort]);
  return (
    <section aria-labelledby="pf-h">
      <SectionHead id="pf-h" title="My portfolio" hint={items.length ? `${items.length} ${items.length === 1 ? "stock" : "stocks"}` : undefined}>
        <div className="flex flex-wrap items-center gap-2">
          {items.length > 1 && (
            <div className="seg" role="group" aria-label="Sort portfolio">
              {SORTS.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            <span aria-hidden>+</span> Add stock
          </button>
        </div>
      </SectionHead>
      {sorted.length === 0 && shownPending.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <p className="serif text-3xl">No stocks yet</p>
          <p className="mt-2 max-w-md text-sm text-fg2">Add a ticker and Market Pulse starts tracking its price, news and earnings, and scores its outlook from −5 to +5.</p>
          <button className="btn btn-primary mt-5" onClick={() => setAdding(true)}>
            <span aria-hidden>+</span> Add your first stock
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((it, i) => (
            <li key={it.stock.id} className="rise" style={{ "--i": i } as React.CSSProperties}>
              <StockCard item={it} now={now} />
            </li>
          ))}
          {shownPending.map((p) => (
            <li key={`pending-${p.ticker}`}>
              <PendingStockCard item={p} onDismiss={() => setPending((ps) => ps.filter((x) => x.ticker !== p.ticker))} />
            </li>
          ))}
        </ul>
      )}
      {adding && <AddStockModal onClose={() => setAdding(false)} claudeConfigured={claudeConfigured} onAddStart={onAddStart} onAdded={onAdded} onAddFailed={onAddFailed} />}
    </section>
  );
}
