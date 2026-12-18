"use client";
// Financials tab: long-run charts of revenue, profit, cash flow, per-share figures and the
// balance sheet, from the company's SEC filings. Loaded when the tab opens.
import { useCallback, useEffect, useMemo, useState } from "react";
import { cagr, ratio, type FinMetric, type FinPeriod, type Financials } from "@/lib/financials/types";
import { compactMoney, compactNumber } from "@/lib/ui";
import { api, EmptyState, ErrorState, Skeleton, type ApiErr } from "./States";

type Resp = { found: true; data: Financials; price: number | null } | { found: false; reason: string; price: number | null };
type Fmt = "money" | "perShare" | "count";

const fmt = (v: number | null, f: Fmt, currency: string) => {
  if (v === null) return "n/a";
  if (f === "money") return compactMoney(v, currency);
  if (f === "count") return compactNumber(v);
  return `${v < 0 ? "-" : ""}${currency === "USD" ? "$" : ""}${Math.abs(v).toFixed(2)}`;
};
const pctText = (v: number | null) => (v === null ? "n/a" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`);

interface Series {
  name: string;
  color: string;
  values: (number | null)[];
}

/** Grouped bars, one group per period. Hover or focus a group to read its values. */
function Bars({ labels, series, format, title }: { labels: string[]; series: Series[]; format: (v: number | null) => string; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (!all.length) return <p className="py-10 text-center text-sm text-fg3">Not reported in the filings.</p>;
  const max = Math.max(0, ...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const W = 600;
  const H = 150;
  const n = labels.length;
  const slot = W / n;
  const group = Math.min(slot * 0.74, 40);
  const bw = group / series.length;
  const y = (v: number) => ((max - v) / span) * H;
  const zero = y(0);
  const step = Math.max(1, Math.ceil(n / 8));
  const shown = hover ?? n - 1;
  return (
    <div>
      <p className="num mb-2 min-h-5 text-xs text-fg2" aria-live="polite">
        <span className="text-fg">{labels[shown]}</span>
        {series.map((s) => (
          <span key={s.name} className="ml-3">
            {series.length > 1 && <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: s.color }} />}
            {series.length > 1 ? `${s.name} ` : ""}
            {format(s.values[shown])}
          </span>
        ))}
      </p>
      <svg viewBox={`0 0 ${W} ${H + 20}`} width="100%" role="img" aria-label={`${title}, ${labels[0]} to ${labels[n - 1]}`} onMouseLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={zero} y2={zero} stroke="rgba(255,255,255,0.16)" />
        {labels.map((label, i) => {
          const x0 = i * slot + (slot - group) / 2;
          return (
            <g key={label + i} onMouseEnter={() => setHover(i)}>
              <rect x={i * slot} y={0} width={slot} height={H + 20} fill="transparent" />
              {series.map((s, j) => {
                const v = s.values[i];
                if (v === null) return null;
                const top = Math.min(y(v), zero);
                return <rect key={s.name} x={x0 + j * bw} y={top} width={Math.max(1, bw - 1)} height={Math.max(1, Math.abs(y(v) - zero))} rx={Math.min(3, bw / 3)} fill={v < 0 && series.length === 1 ? "var(--neg-mid)" : s.color} opacity={hover === null || hover === i ? 1 : 0.45} />;
              })}
              {(i % step === (n - 1) % step || n <= 8) && (
                <text x={i * slot + slot / 2} y={H + 15} textAnchor="middle" fontSize="10" fill="var(--text-3)" className="num">
                  {label.replace(/^FY/, "").replace(/^(Q\d) \d\d(\d\d)$/, "$1 '$2")}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Card({ title, stat, note, children }: { title: string; stat?: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="card min-w-0 p-5" aria-label={title}>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="eyebrow">{title}</h3>
        {stat && <span className="num text-xs text-fg2">{stat}</span>}
      </div>
      {children}
      {note && <p className="mt-2 text-xs text-fg3">{note}</p>}
    </section>
  );
}

const SPANS = [
  ["5Y", 5],
  ["10Y", 10],
  ["20Y", 20],
  ["All", 99],
] as const;

export function FinancialsPanel({ ticker }: { ticker: string }) {
  const [resp, setResp] = useState<Resp | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [mode, setMode] = useState<"annual" | "quarterly">("annual");
  const [span, setSpan] = useState<number>(10);

  const load = useCallback(async () => {
    setErr(null);
    const r = await api<Resp>(`/api/stocks/${encodeURIComponent(ticker)}/financials`);
    if (r.ok) setResp(r.data);
    else setErr(r.err);
  }, [ticker]);
  useEffect(() => {
    load();
  }, [load]);

  const data = resp?.found ? resp.data : null;
  const periods: FinPeriod[] = useMemo(() => {
    if (!data) return [];
    const all = mode === "annual" ? data.annual : data.quarterly;
    return all.slice(-(mode === "annual" ? span : Math.min(span * 4, 40)));
  }, [data, mode, span]);

  if (err) return <ErrorState err={err} onRetry={load} />;
  if (!resp) return <Skeleton lines={6} />;
  if (!resp.found) return <EmptyState title="No financial history">{resp.reason}</EmptyState>;
  if (!data || !periods.length) return <EmptyState title="No financial history" />;

  const cur = data.currency;
  const labels = periods.map((p) => p.label);
  const col = (k: FinMetric) => periods.map((p) => p[k]);
  const annualCol = (k: FinMetric) => data.annual.map((p) => p[k]);
  const growth = (k: FinMetric) => {
    const g5 = cagr(annualCol(k), 5);
    const g10 = cagr(annualCol(k), 10);
    return [g5 !== null && `5Y ${pctText(g5)}/yr`, g10 !== null && `10Y ${pctText(g10)}/yr`].filter(Boolean).join(" · ") || undefined;
  };
  const one = (k: FinMetric, name: string, color = "var(--accent)"): Series[] => [{ name, color, values: col(k) }];
  const money = (v: number | null) => fmt(v, "money", cur);
  const perShare = (v: number | null) => fmt(v, "perShare", cur);
  const margin = (k: FinMetric) => periods.map((p) => ratio(p[k], p.revenue));
  const fcfPerShare = periods.map((p) => ratio(p.fcf, p.shares));
  const first = data.annual[0];
  const lastA = data.annual[data.annual.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg2">
          {data.source === "sample" ? (
            <span className="pill" style={{ "--tone": "var(--warn)" } as React.CSSProperties}>
              Sample figures, not real
            </span>
          ) : (
            <>
              From {data.entityName ?? ticker}&apos;s SEC filings, {first.label} to {lastA.label}.
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <div className="seg" role="group" aria-label="Period type">
            {(["annual", "quarterly"] as const).map((m) => (
              <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className="capitalize">
                {m}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Years shown">
            {SPANS.map(([label, n]) => (
              <button key={label} aria-pressed={span === n} onClick={() => setSpan(n)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {!data.splitAdjusted && (
        <p role="note" className="text-xs" style={{ color: "var(--warn)" }}>
          Stock split history could not be loaded, so per-share figures and share counts from before a split are not adjusted.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Revenue" stat={growth("revenue")}>
          <Bars title="Revenue" labels={labels} series={one("revenue", "Revenue")} format={money} />
        </Card>
        <Card title="Net income" stat={growth("netIncome")}>
          <Bars title="Net income" labels={labels} series={one("netIncome", "Net income", "var(--accent-2)")} format={money} />
        </Card>
        <Card title="EBITDA" stat={growth("ebitda")} note="Operating income plus depreciation and amortisation.">
          <Bars title="EBITDA" labels={labels} series={one("ebitda", "EBITDA")} format={money} />
        </Card>
        <Card title="Free cash flow" stat={growth("fcf")} note="Operating cash flow minus capital expenditure.">
          <Bars title="Free cash flow" labels={labels} series={one("fcf", "Free cash flow", "var(--accent-2)")} format={money} />
        </Card>
        <Card title="Earnings per share, diluted" stat={growth("eps")}>
          <Bars title="Earnings per share" labels={labels} series={one("eps", "EPS")} format={perShare} />
        </Card>
        <Card title="Free cash flow per share">
          <Bars title="Free cash flow per share" labels={labels} series={[{ name: "FCF per share", color: "var(--accent-2)", values: fcfPerShare }]} format={perShare} />
        </Card>
        <Card title="Margins" note="Share of revenue kept as gross profit, operating income and net income.">
          <Bars
            title="Margins"
            labels={labels}
            series={[
              { name: "Gross", color: "rgba(255,255,255,0.3)", values: margin("grossProfit") },
              { name: "Operating", color: "var(--accent)", values: margin("operatingIncome") },
              { name: "Net", color: "var(--accent-2)", values: margin("netIncome") },
            ]}
            format={(v) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`)}
          />
        </Card>
        <Card title="Shares outstanding, diluted" stat={growth("shares")} note="Falling means buybacks; rising means dilution.">
          <Bars title="Shares outstanding" labels={labels} series={one("shares", "Shares", "rgba(255,255,255,0.4)")} format={(v) => fmt(v, "count", cur)} />
        </Card>
        <Card title="Cash and debt">
          <Bars
            title="Cash and debt"
            labels={labels}
            series={[
              { name: "Cash", color: "var(--pos-mid)", values: col("cash") },
              { name: "Debt", color: "var(--neg-mid)", values: col("debt") },
            ]}
            format={money}
          />
        </Card>
        <Card title="Dividends per share" stat={growth("dividendsPerShare")}>
          <Bars title="Dividends per share" labels={labels} series={one("dividendsPerShare", "Dividends")} format={perShare} />
        </Card>
        <Card title="Stock-based compensation" note="Pay given in shares. It is a real cost that free cash flow does not show.">
          <Bars title="Stock-based compensation" labels={labels} series={one("sbc", "SBC", "var(--warn)")} format={money} />
        </Card>
        <Card title="Return on equity" note="Net income divided by shareholders' equity at the period end.">
          <Bars title="Return on equity" labels={labels} series={[{ name: "ROE", color: "var(--accent)", values: periods.map((p) => ratio(p.netIncome, p.equity)) }]} format={(v) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`)} />
        </Card>
      </div>
      <p className="text-xs text-fg3">
        Figures are as the company filed them; restated years use the latest filing. Companies label items differently, so a missing chart can mean a different label, not a zero.
        Quarterly cash flow and fourth-quarter figures are worked out from year-to-date totals.
      </p>
    </div>
  );
}
