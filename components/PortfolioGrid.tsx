"use client";
import { useMemo, useState } from "react";
import type { PortfolioItem } from "@/lib/queries";
import { StockCard } from "./StockCard";
import { AddStockModal } from "./AddStockModal";
import { EmptyState } from "./States";

type SortKey = "manual" | "outlook" | "change" | "alpha";

export function PortfolioGrid({ items, now, claudeConfigured }: { items: PortfolioItem[]; now: number; claudeConfigured: boolean }) {
  const [sort, setSort] = useState<SortKey>("manual");
  const [adding, setAdding] = useState(false);
  const sorted = useMemo(() => {
    const a = [...items];
    if (sort === "outlook") a.sort((x, y) => (y.score?.outlook ?? -99) - (x.score?.outlook ?? -99));
    else if (sort === "change") a.sort((x, y) => (y.quote?.changePct ?? -999) - (x.quote?.changePct ?? -999));
    else if (sort === "alpha") a.sort((x, y) => x.stock.ticker.localeCompare(y.stock.ticker));
    return a;
  }, [items, sort]);
  return (
    <section aria-labelledby="pf-h">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="pf-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
          My portfolio
        </h2>
        <div className="flex items-center gap-2">
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            + Add stock
          </button>
          <label className="flex items-center gap-2 text-sm text-fg2">
            Sort
            <select className="input py-1" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="manual">Manual order</option>
              <option value="outlook">Outlook score</option>
              <option value="change">Day change</option>
              <option value="alpha">A to Z</option>
            </select>
          </label>
        </div>
      </div>
      {sorted.length === 0 ? (
        <EmptyState title="No stocks yet">Add a ticker to start tracking it.</EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {sorted.map((it) => (
            <li key={it.stock.id} className="relative">
              <StockCard item={it} now={now} />
            </li>
          ))}
        </ul>
      )}
      {adding && <AddStockModal onClose={() => setAdding(false)} claudeConfigured={claudeConfigured} />}
    </section>
  );
}
