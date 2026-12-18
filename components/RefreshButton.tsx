"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ErrorState, type ApiErr } from "./States";

export function RefreshButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = async (confirm = false) => {
    setBusy(true);
    setErr(null);
    setNote(null);
    const r = await api<{ ok: boolean; note?: string; quoteErrors?: string[]; brief?: { skipped?: boolean; ok: boolean; error?: string } }>("/api/market/refresh", {
      method: "POST",
      body: JSON.stringify({ confirm }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.err);
    const d = r.data;
    setNote(
      d.note ??
        (d.brief?.skipped ? "No new headlines since the last brief, so it was kept." : d.brief && !d.brief.ok ? `Brief kept from last run: ${d.brief.error}` : null),
    );
    router.refresh();
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <button className="btn" onClick={() => run(false)} disabled={busy} aria-busy={busy}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={busy ? "animate-spin" : undefined}>
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
        {busy ? "Refreshing…" : "Refresh now"}
      </button>
      {note && <p className="max-w-md text-xs text-fg2" role="status">{note}</p>}
      {err && (
        <div className="max-w-sm">
          <ErrorState err={err} onRetry={() => run(false)} onConfirm={() => run(true)} />
        </div>
      )}
    </div>
  );
}
