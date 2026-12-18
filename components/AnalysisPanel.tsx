"use client";
// Analysis tab: shows the stored analysis; "Re-analyze" streams a new one as it is written.
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorState, EmptyState, Skeleton, type ApiErr } from "./States";
import { formatNyDateTime } from "@/lib/market/hours";
import { nyToday } from "@/lib/market/hours";

interface Content {
  thesis_today?: string;
  factor_links?: { factor?: string; effect?: string }[];
  bull_points?: string[];
  bear_points?: string[];
  watch_next?: string[];
}
interface Stored {
  id: number;
  runAt: string;
  model: string;
  content: Content;
}

export function AnalysisPanel({ ticker, initial, claudeConfigured }: { ticker: string; initial: Stored | null; claudeConfigured: boolean }) {
  const [stored, setStored] = useState<Stored | null>(initial);
  const [partial, setPartial] = useState<Content | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const started = useRef(false);

  const run = useCallback(
    async (opts: { confirm?: boolean; force?: boolean } = {}) => {
      setRunning(true);
      setErr(null);
      setPartial(null);
      try {
        const res = await fetch(`/api/stocks/${encodeURIComponent(ticker)}/analysis`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ confirm: Boolean(opts.confirm), force: opts.force !== false }),
        });
        if (!res.ok || !res.body) {
          setErr((await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as ApiErr);
          return;
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            if (!line.trim()) continue;
            const msg = JSON.parse(line);
            if (msg.type === "partial") setPartial(msg.data);
            else if (msg.type === "done") {
              setStored(msg.analysis);
              setPartial(null);
            } else if (msg.type === "error") setErr(msg);
          }
        }
      } catch (e) {
        setErr({ error: (e as Error).message });
      } finally {
        setRunning(false);
      }
    },
    [ticker],
  );

  // Spec 6.1: run on the first open of the detail page each day.
  useEffect(() => {
    if (started.current || !claudeConfigured) return;
    started.current = true;
    if (!initial || nyToday(new Date(initial.runAt)) !== nyToday()) run({ force: false });
  }, [initial, claudeConfigured, run]);

  const view = partial ?? stored?.content ?? null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg2">
          {stored ? (
            <>
              Written by {stored.model} · {formatNyDateTime(stored.runAt)}
            </>
          ) : (
            "No analysis yet"
          )}
          {running && <span role="status"> · writing a new analysis…</span>}
        </p>
        <button className="btn" onClick={() => run({ force: true })} disabled={running || !claudeConfigured} title={claudeConfigured ? undefined : "Add ANTHROPIC_API_KEY to run analysis"}>
          {running ? "Analyzing…" : "Re-analyze"}
        </button>
      </div>
      {err && <ErrorState err={err} onRetry={() => run({ force: true })} onConfirm={() => run({ force: true, confirm: true })} />}
      {!view && running && <Skeleton lines={5} />}
      {!view && !running && !err && (
        <EmptyState title="No analysis yet">{claudeConfigured ? "Press Re-analyze to write one." : "Add ANTHROPIC_API_KEY to .env.local to enable Claude analysis."}</EmptyState>
      )}
      {view && (
        <div className="grid gap-4 lg:grid-cols-2" aria-live={running ? "polite" : undefined}>
          <section className="card p-4 lg:col-span-2">
            <h3 className="text-sm font-semibold">Thesis today</h3>
            <p className="mt-2 leading-relaxed">{view.thesis_today}</p>
          </section>
          <section className="card p-4 lg:col-span-2">
            <h3 className="text-sm font-semibold">How today&apos;s factor scores bear on this stock</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {(view.factor_links ?? []).map((f, i) => (
                <li key={i}>
                  <span className="font-medium">{f.factor}</span>: <span className="text-fg2">{f.effect}</span>
                </li>
              ))}
            </ul>
          </section>
          <PointList title="Bull points" items={view.bull_points} color="var(--pos-mid)" />
          <PointList title="Bear points" items={view.bear_points} color="var(--neg-mid)" />
          <div className="lg:col-span-2">
            <PointList title="What to watch next" items={view.watch_next} color="var(--accent)" />
          </div>
        </div>
      )}
    </div>
  );
}

function PointList({ title, items, color }: { title: string; items?: string[]; color: string }) {
  return (
    <section className="card p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2 space-y-2 text-sm">
        {(items ?? []).map((p, i) => (
          <li key={i} className="border-l-2 pl-3" style={{ borderColor: color }}>
            {p}
          </li>
        ))}
        {!items?.length && <li className="text-fg2">None.</li>}
      </ul>
    </section>
  );
}
