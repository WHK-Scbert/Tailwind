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
        <p className="text-xs text-fg3">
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
          <section className="card relative overflow-hidden p-6 sm:p-8 lg:col-span-2">
            <div aria-hidden className="pointer-events-none absolute -left-24 -top-32 h-72 w-72 rounded-full blur-3xl" style={{ background: "radial-gradient(closest-side, rgb(var(--glow) / 0.2), transparent)" }} />
            <h3 className="eyebrow relative">Thesis today</h3>
            <p className="serif relative mt-3 max-w-4xl text-2xl leading-snug sm:text-[1.75rem]">{view.thesis_today}</p>
          </section>
          <PointList title="Bull points" items={view.bull_points} color="var(--pos-mid)" mark="▲" />
          <PointList title="Bear points" items={view.bear_points} color="var(--neg-mid)" mark="▼" />
          <section className="card p-5 sm:p-6">
            <h3 className="eyebrow">How today&apos;s factor scores bear on this stock</h3>
            <ul className="mt-3 divide-y divide-[var(--hairline)] text-sm">
              {(view.factor_links ?? []).map((f, i) => (
                <li key={i} className="grid gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr]">
                  <span className="font-medium">{f.factor}</span>
                  <span className="leading-relaxed text-fg2">{f.effect}</span>
                </li>
              ))}
              {!view.factor_links?.length && <li className="text-fg3">None.</li>}
            </ul>
          </section>
          <PointList title="What to watch next" items={view.watch_next} color="var(--accent)" numbered />
        </div>
      )}
    </div>
  );
}

function PointList({ title, items, color, mark, numbered }: { title: string; items?: string[]; color: string; mark?: string; numbered?: boolean }) {
  return (
    <section className="card relative overflow-hidden p-5 sm:p-6">
      <span aria-hidden className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, ${color}, transparent 70%)` }} />
      <h3 className="eyebrow" style={{ color }}>
        {title}
      </h3>
      <ul className="mt-3 space-y-3 text-sm leading-relaxed">
        {(items ?? []).map((p, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="num mt-0.5 w-5 shrink-0 text-xs" style={{ color }}>
              {numbered ? String(i + 1).padStart(2, "0") : mark}
            </span>
            <span>{p}</span>
          </li>
        ))}
        {!items?.length && <li className="text-fg3">None.</li>}
      </ul>
    </section>
  );
}
