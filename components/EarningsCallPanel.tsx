"use client";
// Earnings call summary and company KPIs, researched and written by Claude with web search.
// Nothing runs until the user asks; the result is stored and reused.
import { useCallback, useEffect, useState } from "react";
import type { StoredEarningsCall } from "@/lib/insights/types";
import { api, ErrorState, Skeleton, type ApiErr } from "./States";

const DIRECTION: Record<string, [string, string]> = {
  raised: ["Raised", "var(--pos-mid)"],
  lowered: ["Lowered", "var(--neg-mid)"],
  maintained: ["Maintained", "var(--text-2)"],
  introduced: ["New", "var(--accent)"],
  withdrawn: ["Withdrawn", "var(--warn)"],
  unclear: ["Unclear", "var(--text-3)"],
};
const TONE: Record<string, string> = { confident: "var(--pos-mid)", cautious: "var(--warn)", mixed: "var(--text-2)", defensive: "var(--neg-mid)" };

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function EarningsCallPanel({ ticker, claudeConfigured }: { ticker: string; claudeConfigured: boolean }) {
  const [call, setCall] = useState<StoredEarningsCall | null | undefined>(undefined);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/stocks/${encodeURIComponent(ticker)}/earnings-call`;

  useEffect(() => {
    api<{ call: StoredEarningsCall | null }>(url).then((r) => (r.ok ? setCall(r.data.call) : (setCall(null), setErr(r.err))));
  }, [url]);

  const run = useCallback(
    async (confirm = false) => {
      setBusy(true);
      setErr(null);
      const r = await api<{ call: StoredEarningsCall }>(url, { method: "POST", body: JSON.stringify({ confirm }) });
      setBusy(false);
      if (r.ok) setCall(r.data.call);
      else setErr(r.err);
    },
    [url],
  );

  const c = call?.content;
  return (
    <section className="card p-5" aria-label="Earnings call summary" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="eyebrow">Latest earnings call, by Claude</h3>
          {call && (
            <p className="mt-1 text-xs text-fg3">
              {c?.quarter}
              {c?.report_date ? ` · reported ${c.report_date}` : ""} · written {call.runAt.slice(0, 10)} · {call.model}
            </p>
          )}
        </div>
        {claudeConfigured && call !== undefined && (
          <button className={call ? "btn" : "btn btn-primary"} style={call ? undefined : { color: "var(--on-accent)" }} disabled={busy} onClick={() => run()}>
            {busy ? "Researching…" : call ? "Refresh" : "Summarise the latest call"}
          </button>
        )}
      </div>
      {err && (
        <div className="mt-3">
          <ErrorState err={err} onRetry={() => run()} onConfirm={() => run(true)} />
        </div>
      )}
      {busy && (
        <div className="mt-4">
          <p className="mb-3 text-sm text-fg2">Claude is searching for the latest results and call coverage. This usually takes under a minute.</p>
          <Skeleton lines={4} />
        </div>
      )}
      {call === undefined && <Skeleton className="mt-3" />}
      {call === null && !busy && !err && (
        <p className="mt-2 max-w-3xl text-sm text-fg2">
          {claudeConfigured
            ? "Claude searches the web for the company's latest quarterly results and earnings call, then summarises the main themes, guidance changes, management's tone and the company's own key figures. Each run costs a few cents."
            : "Needs a Claude API key. Once it is set, Claude can summarise the latest earnings call here."}
        </p>
      )}
      {c && !busy && (
        <div className="mt-4 space-y-5 break-words">
          <div>
            <p className="serif text-2xl leading-snug">{c.headline}</p>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fg2">{c.summary}</p>
          </div>
          {c.kpis.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-medium">Key figures</h4>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {c.kpis.map((k, i) => (
                  <div key={`${k.name}-${i}`} className="min-w-0 rounded-xl border border-hair p-3">
                    <dt className="text-xs text-fg2">{k.name}</dt>
                    <dd className="num mt-1 text-lg">{k.value}</dd>
                    <dd className="text-xs text-fg3">{[k.change, k.period].filter(Boolean).join(" · ")}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {c.guidance.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-medium">Guidance</h4>
              <ul className="space-y-2">
                {c.guidance.map((g, i) => {
                  const [label, tone] = DIRECTION[g.direction] ?? DIRECTION.unclear;
                  return (
                    <li key={`${g.metric}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                      <span className="pill shrink-0" style={{ "--tone": tone } as React.CSSProperties}>
                        {label}
                      </span>
                      <span className="font-medium">{g.metric}</span>
                      <span className="min-w-0 basis-full text-fg2 sm:basis-auto sm:flex-1">{g.detail}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {c.themes.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-medium">Main themes</h4>
              <ul className="grid gap-3 md:grid-cols-2">
                {c.themes.map((t, i) => (
                  <li key={`${t.title}-${i}`} className="min-w-0 rounded-xl border border-hair p-3">
                    <p className="text-sm font-medium">{t.title}</p>
                    <p className="mt-1 text-sm text-fg2">{t.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h4 className="mb-2 text-sm font-medium">
                Management tone: <span className="capitalize" style={{ color: TONE[c.tone] }}>{c.tone}</span>
              </h4>
              <p className="text-sm text-fg2">{c.tone_reason}</p>
            </div>
            {c.risks.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-medium">Concerns raised</h4>
                <ul className="list-disc space-y-1 pl-5 text-sm text-fg2">
                  {c.risks.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="border-t border-hair pt-3 text-xs text-fg3">
            <p>Written by Claude from web pages it found. Check figures against the company&apos;s own report before relying on them.</p>
            {call!.sources.length > 0 && (
              <p className="mt-1">
                Sources:{" "}
                {call!.sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && ", "}
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-fg" title={s.title}>
                      {host(s.url)}
                    </a>
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
