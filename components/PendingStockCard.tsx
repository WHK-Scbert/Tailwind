// Placeholder card shown the moment a stock is added, while its data is still being fetched.
export interface PendingStock {
  ticker: string;
  name: string;
  status: "loading" | "failed";
  error?: string;
}

export function PendingStockCard({ item, onDismiss }: { item: PendingStock; onDismiss: () => void }) {
  const failed = item.status === "failed";
  return (
    <article className="card relative flex h-full flex-col p-5" aria-busy={!failed}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="num text-xl font-semibold leading-tight">{item.ticker}</h3>
          <p className="mt-0.5 truncate text-xs text-fg2" title={item.name}>
            {item.name}
          </p>
        </div>
        <span className="pill" style={failed ? { color: "var(--neg-mid)" } : undefined}>
          {failed ? "Not added" : "Not ready"}
        </span>
      </div>
      {failed ? (
        <div className="mt-4 text-sm">
          <p role="alert" style={{ color: "var(--neg-pale)" }}>
            {item.error ?? "Could not add this stock."}
          </p>
          <button type="button" className="btn mt-3" onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-2" aria-hidden>
            <div className="skeleton h-7 w-1/2" />
            <div className="skeleton h-10 w-full" />
          </div>
          <p role="status" className="mt-auto pt-4 text-[11px] text-fg3">
            Fetching prices, news and earnings…
          </p>
        </>
      )}
    </article>
  );
}
