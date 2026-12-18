"use client";
// Fundamentals tab: valuation, growth, margins, balance sheet, returns and analyst consensus.
// Loaded from /api/stocks/[ticker]/fundamentals when the tab opens (the panel mounts then).
import { useCallback, useEffect, useState } from "react";
import type { Fundamentals } from "@/lib/types";
import { api, EmptyState, ErrorState, Skeleton, type ApiErr } from "./States";

type Row = [label: string, value: string, note?: string];

const NA = "n/a";

function compact(n: number) {
  const a = Math.abs(n);
  const [div, unit] = a >= 1e12 ? [1e12, "T"] : a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  return `${(a / (div as number)).toFixed(a >= 1e3 ? 2 : 0)}${unit}`;
}
/** Large money amount, e.g. $4.78T, or "4.78T EUR" for other currencies. */
function big(n: number | null, currency: string | null) {
  if (n === null) return NA;
  const sign = n < 0 ? "-" : "";
  return currency === null || currency === "USD" ? `${sign}$${compact(n)}` : `${sign}${compact(n)} ${currency}`;
}
const count = (n: number | null) => (n === null ? NA : compact(n));
const ratio = (n: number | null, suffix = "") => (n === null ? NA : `${n.toFixed(2)}${suffix}`);
const pct = (n: number | null, signed = false) => (n === null ? NA : `${signed && n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`);
const money = (n: number | null) => (n === null ? NA : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

function Section({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section className="card overflow-x-auto p-4" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      <table className="mt-2 w-full text-sm">
        <tbody>
          {rows.map(([label, value, note]) => (
            <tr key={label} className="border-t border-line">
              <th scope="row" className="py-1.5 pr-3 text-left font-normal text-fg2">
                {label}
              </th>
              <td className="num py-1.5 text-right" style={value === NA ? { color: "var(--text-2)" } : undefined}>
                {value}
                {note && <span className="ml-2 font-sans text-xs text-fg2">{note}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const RATINGS = [
  ["strongBuy", "Strong buy", "var(--pos-strong)"],
  ["buy", "Buy", "var(--pos-mid)"],
  ["hold", "Hold", "var(--neutral)"],
  ["sell", "Sell", "var(--neg-mid)"],
  ["strongSell", "Strong sell", "var(--neg-strong)"],
] as const;

function Analyst({ a }: { a: Fundamentals["analyst"] }) {
  const total = a.breakdown ? RATINGS.reduce((s, [k]) => s + a.breakdown![k], 0) : 0;
  const upside = a.targetMean !== null && a.currentPrice ? a.targetMean / a.currentPrice - 1 : null;
  const hasRange = a.targetLow !== null && a.targetHigh !== null && a.targetHigh > a.targetLow;
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - a.targetLow!) / (a.targetHigh! - a.targetLow!)) * 100))}%`;
  const nothing = a.recommendation === null && a.targetMean === null && !total;
  return (
    <section className="card p-4 lg:col-span-2" aria-label="Analyst consensus">
      <h3 className="text-sm font-semibold">Analyst consensus</h3>
      {nothing ? (
        <p className="mt-2 text-sm text-fg2">No analyst coverage reported.</p>
      ) : (
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-sm">
              <span className="font-medium capitalize">{a.recommendation?.replace(/_/g, " ") ?? "No rating"}</span>
              {a.recommendationMean !== null && (
                <span className="text-fg2">
                  {" "}
                  · mean <span className="num">{a.recommendationMean.toFixed(2)}</span> (1 = strong buy, 5 = strong sell)
                </span>
              )}
              {a.analystCount !== null && (
                <span className="text-fg2">
                  {" "}
                  · <span className="num">{a.analystCount}</span> analysts
                </span>
              )}
            </p>
            {a.breakdown && total > 0 && (
              <>
                <div className="mt-3 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={RATINGS.map(([k, l]) => `${l} ${a.breakdown![k]}`).join(", ")}>
                  {RATINGS.map(([k, , color]) => (a.breakdown![k] > 0 ? <div key={k} style={{ width: `${(a.breakdown![k] / total) * 100}%`, background: color }} /> : null))}
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg2">
                  {RATINGS.map(([k, label, color]) => (
                    <li key={k} className="flex items-center gap-1.5">
                      <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
                      {label} <span className="num text-fg">{a.breakdown![k]}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div>
            <p className="text-sm">
              Mean price target <span className="num font-medium">{money(a.targetMean)}</span>
              {upside !== null && (
                <span className="num ml-2" style={{ color: upside >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                  {pct(upside, true)}
                </span>
              )}
              {upside !== null && <span className="text-xs text-fg2"> vs price</span>}
            </p>
            {hasRange && (
              <div className="mt-4">
                <div className="relative h-1.5 rounded-full bg-raised">
                  {a.targetMean !== null && <span title="Mean target" className="absolute top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-sm" style={{ left: pos(a.targetMean), background: "var(--accent)" }} />}
                  {a.currentPrice !== null && (
                    <span title="Current price" className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ left: pos(a.currentPrice), borderColor: "var(--text)", background: "var(--surface)" }} />
                  )}
                </div>
                <div className="num mt-2 flex justify-between text-xs text-fg2">
                  <span>Low {money(a.targetLow)}</span>
                  {a.targetMedian !== null && <span>Median {money(a.targetMedian)}</span>}
                  <span>High {money(a.targetHigh)}</span>
                </div>
                <p className="mt-1 text-xs text-fg2">Ring: current price ({money(a.currentPrice)}). Bar: mean target.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function FundamentalsPanel({ ticker }: { ticker: string }) {
  const [data, setData] = useState<Fundamentals | null>(null);
  const [empty, setEmpty] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    const r = await api<{ data: Fundamentals; empty: boolean }>(`/api/stocks/${encodeURIComponent(ticker)}/fundamentals`);
    if (r.ok) {
      setData(r.data.data);
      setEmpty(r.data.empty);
    } else setErr(r.err);
    setLoading(false);
  }, [ticker]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card p-4">
            <Skeleton lines={5} />
          </div>
        ))}
      </div>
    );
  }
  if (err && !data) return <ErrorState err={err} onRetry={load} />;
  if (!data || empty) return <EmptyState title="No fundamentals reported for this ticker">Funds, indexes and very new listings often have none.</EmptyState>;

  const { valuation: v, growth: g, margins: m, balanceSheet: b, returns: r, trading: t, currency: c } = data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg2">
        <p>
          {data.source === "sample" ? (
            <span className="rounded border px-1.5 py-0.5" style={{ borderColor: "var(--warn)", color: "var(--warn)" }}>
              Sample data: made-up figures for offline mode
            </span>
          ) : (
            <>Source: Yahoo Finance · trailing twelve months unless noted</>
          )}
          {c && c !== "USD" && <> · reported in {c}</>}
        </p>
        <button className="btn" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {err && <ErrorState err={err} onRetry={load} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <Analyst a={data.analyst} />
        <Section
          title="Valuation"
          rows={[
            ["Market cap", big(v.marketCap, "USD")],
            ["Enterprise value", big(v.enterpriseValue, "USD")],
            ["P/E (trailing)", ratio(v.trailingPE)],
            ["P/E (forward)", ratio(v.forwardPE)],
            ["PEG ratio", ratio(v.pegRatio)],
            ["Price / sales", ratio(v.priceToSales)],
            ["Price / book", ratio(v.priceToBook)],
            ["EV / EBITDA", ratio(v.evToEbitda)],
            ["EV / revenue", ratio(v.evToRevenue)],
            ["EPS (trailing)", money(v.trailingEps)],
            ["EPS (forward)", money(v.forwardEps)],
          ]}
        />
        <div className="space-y-4">
          <Section
            title="Growth"
            rows={[
              ["Revenue", big(g.revenue, c)],
              ["Revenue growth", pct(g.revenueGrowth, true), "year over year"],
              ["Earnings growth", pct(g.earningsGrowth, true), "year over year"],
              ["Quarterly earnings growth", pct(g.earningsQuarterlyGrowth, true), "year over year"],
            ]}
          />
          <Section
            title="Margins"
            rows={[
              ["Gross margin", pct(m.grossMargin)],
              ["Operating margin", pct(m.operatingMargin)],
              ["EBITDA margin", pct(m.ebitdaMargin)],
              ["Profit margin", pct(m.profitMargin)],
            ]}
          />
        </div>
        <Section
          title="Balance sheet and cash flow"
          rows={[
            ["Cash", big(b.totalCash, c)],
            ["Debt", big(b.totalDebt, c)],
            ["Debt / equity", b.debtToEquity === null ? NA : `${b.debtToEquity.toFixed(1)}%`],
            ["Current ratio", ratio(b.currentRatio)],
            ["Quick ratio", ratio(b.quickRatio)],
            ["EBITDA", big(b.ebitda, c)],
            ["Operating cash flow", big(b.operatingCashflow, c)],
            ["Free cash flow", big(b.freeCashflow, c)],
          ]}
        />
        <div className="space-y-4">
          <Section
            title="Returns"
            rows={[
              ["Return on equity", pct(r.returnOnEquity)],
              ["Return on assets", pct(r.returnOnAssets)],
              ["Dividend yield", pct(r.dividendYield)],
              ["Payout ratio", pct(r.payoutRatio)],
            ]}
          />
          <Section
            title="Trading and ownership"
            rows={[
              ["Beta", ratio(t.beta)],
              ["52-week range", t.fiftyTwoWeekLow === null || t.fiftyTwoWeekHigh === null ? NA : `${money(t.fiftyTwoWeekLow)} – ${money(t.fiftyTwoWeekHigh)}`],
              ["Shares outstanding", count(t.sharesOutstanding)],
              ["Short interest", pct(t.shortPercentOfFloat), "of float"],
              ["Held by institutions", pct(t.heldByInstitutions)],
              ["Held by insiders", pct(t.heldByInsiders)],
            ]}
          />
        </div>
      </div>
    </div>
  );
}
