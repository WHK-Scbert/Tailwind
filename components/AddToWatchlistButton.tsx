"use client";
// Puts a stored stock on the signed-in account's watchlist, then reloads the page so the full stock page shows.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./States";

export function AddToWatchlistButton({ ticker, className = "btn btn-primary" }: { ticker: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <button
        className={`${className} whitespace-nowrap`}
        style={{ color: "var(--on-accent)" }}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const r = await api("/api/portfolio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticker, confirm: true }) });
          setBusy(false);
          if (r.ok) router.refresh();
          else setMsg(r.err.error);
        }}
      >
        {busy ? "Adding…" : `Add ${ticker} to watchlist`}
      </button>
      {msg && (
        <span role="alert" className="mt-1 text-xs" style={{ color: "var(--neg-mid)" }}>
          {msg}
        </span>
      )}
    </span>
  );
}
