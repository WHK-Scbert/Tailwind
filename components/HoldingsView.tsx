"use client";
// Holdings page body: totals, sector mix, editable positions, dividend income, Claude review.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { StoredPortfolioReview } from "@/lib/insights/types";
import type { HoldingRow, HoldingsView as View } from "@/lib/radar";
import { priceText } from "@/lib/ui";
import { api, EmptyState, ErrorState, Skeleton, type ApiErr } from "./States";

type Data = View & {
  dividends: { ticker: string; yieldPct: number | null; annualIncome: number | null }[];
  dividendIncome: number;
  dividendYieldPct: number | null;
  review: StoredPortfolioReview | null;
};

const usd = (n: number | null, digits = 0) => (n === null ? "n/a" : `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`);
const signedPct = (n: number | null) => (n === null ? "" : `${n > 0 ? "+" : ""}${n.toFixed(1)}%`);
const tone = (n: number | null) => (n === null || n === 0 ? undefined : n > 0 ? "var(--pos-mid)" : "var(--neg-mid)");
const SECTOR_COLORS = ["var(--accent)", "var(--accent-2)", "var(--pos-mid)", "var(--warn)", "var(--neg-mid)", "#9aa4c7", "#c58af9", "#5ec4d6"];

function Row({ row, dividend, onSave }: { row: HoldingRow; dividend?: Data["dividends"][number]; onSave: (ticker: string, shares: string, avgCost: string) => Promise<string | null> }) {
  const [shares, setShares] = useState(row.shares ? String(row.shares) : "");
  const [cost, setCost] = useState(row.avgCost !== null ? String(row.avgCost) : "");
  const [state, setState] = useState<"idle" | "saving" | string>("idle");
  const dirty = shares !== (row.shares ? String(row.shares) : "") || cost !== (row.avgCost !== null ? String(row.avgCost) : "");
  const save = async () => {
    if (!dirty || state === "saving") return;
    setState("saving");
    setState((await onSave(row.ticker, shares, cost)) ?? "idle");
  };
  const onKey = (e: React.KeyboardEvent) => e.key === "Enter" && save();
  return (
    <tr>
      <th scope="row" className="text-left font-normal">
        <Link href={`/stock/${encodeURIComponent(row.ticker)}`} className="num font-semibold hover:underline">
          {row.ticker}
        </Link>
        <span className="block max-w-40 truncate text-xs text-fg3">{row.sector ?? row.name}</span>
      </th>
      <td>
        <input className="input num w-24" type="number" min="0" step="any" inputMode="decimal" aria-label={`${row.ticker} shares`} placeholder="0" value={shares} onChange={(e) => setShares(e.target.value)} onBlur={save} onKeyDown={onKey} />
      </td>
      <td>
        <input className="input num w-24" type="number" min="0" step="any" inputMode="decimal" aria-label={`${row.ticker} average cost per share`} placeholder="optional" value={cost} onChange={(e) => setCost(e.target.value)} onBlur={save} onKeyDown={onKey} />
        {state !== "idle" && state !== "saving" && (
          <span role="alert" className="block max-w-40 text-xs" style={{ color: "var(--neg-mid)" }}>
            {state}
          </span>
        )}
      </td>
      <td className="num text-right">
        {priceText(row.price)}
        <span className="block text-xs" style={{ color: tone(row.changePct) }}>{signedPct(row.changePct)}</span>
      </td>
      <td className="num text-right">{row.value === null ? "" : usd(row.value)}</td>
      <td className="num text-right">{row.weightPct === null ? "" : `${row.weightPct.toFixed(1)}%`}</td>
      <td className="num text-right" style={{ color: tone(row.gain) }}>
        {row.gain === null ? "" : usd(row.gain)}
        <span className="block text-xs">{signedPct(row.gainPct)}</span>
      </td>
      <td className="num text-right">
        {dividend?.annualIncome ? usd(dividend.annualIncome) : ""}
        {dividend?.yieldPct ? <span className="block text-xs text-fg3">{dividend.yieldPct.toFixed(2)}%</span> : null}
      </td>
    </tr>
  );
}

function Points({ title, items }: { title: string; items: { title: string; detail: string }[] }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      <h4 className="mb-2 text-sm font-medium">{title}</h4>
      <ul className="space-y-2">
        {items.map((p, i) => (
          <li key={i} className="rounded-xl border border-hair p-3">
            <p className="text-sm font-medium">{p.title}</p>
            <p className="mt-1 text-sm text-fg2">{p.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HoldingsView({ claudeConfigured }: { claudeConfigured: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [reviewErr, setReviewErr] = useState<ApiErr | null>(null);
  const [reviewing, setReviewing] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    const r = await api<Data>("/api/holdings");
    if (r.ok) setData(r.data);
    else setErr(r.err);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const onSave = async (ticker: string, shares: string, avgCost: string) => {
    const r = await api<Data>("/api/holdings", { method: "PUT", body: JSON.stringify({ ticker, shares: shares === "" ? 0 : Number(shares), avgCost: avgCost === "" ? null : Number(avgCost) }) });
    if (!r.ok) return r.err.error;
    setData(r.data);
    return null;
  };
  const review = async (confirm = false) => {
    setReviewing(true);
    setReviewErr(null);
    const r = await api<{ review: StoredPortfolioReview }>("/api/holdings/review", { method: "POST", body: JSON.stringify({ confirm }) });
    setReviewing(false);
    if (r.ok) setData((d) => (d ? { ...d, review: r.data.review } : d));
    else setReviewErr(r.err);
  };

  if (err) return <ErrorState err={err} onRetry={load} />;
  if (!data) return <Skeleton lines={6} />;
  if (!data.rows.length) return <EmptyState title="No stocks yet">Add stocks on the Portfolio page, then enter your shares here.</EmptyState>;

  const t = data.totals;
  const divBy = new Map(data.dividends.map((d) => [d.ticker, d]));
  const rv = data.review?.content;
  return (
    <div className="space-y-6">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-5">
          <dt className="eyebrow">Total value</dt>
          <dd className="num mt-2 text-2xl font-semibold">{usd(t.value)}</dd>
          <dd className="text-xs text-fg3">{t.positions} {t.positions === 1 ? "position" : "positions"}</dd>
        </div>
        <div className="card p-5">
          <dt className="eyebrow">Today</dt>
          <dd className="num mt-2 text-2xl font-semibold" style={{ color: tone(t.dayChange) }}>{t.positions ? usd(t.dayChange) : "n/a"}</dd>
          <dd className="num text-xs" style={{ color: tone(t.dayChangePct) }}>{signedPct(t.dayChangePct)}</dd>
        </div>
        <div className="card p-5">
          <dt className="eyebrow">Total gain</dt>
          <dd className="num mt-2 text-2xl font-semibold" style={{ color: tone(t.gain) }}>{usd(t.gain)}</dd>
          <dd className="num text-xs" style={{ color: tone(t.gainPct) }}>{t.gain === null ? <span className="font-sans text-fg3">Enter average cost to see gain</span> : signedPct(t.gainPct)}</dd>
        </div>
        <div className="card p-5">
          <dt className="eyebrow">Dividend income, per year</dt>
          <dd className="num mt-2 text-2xl font-semibold">{t.positions ? usd(data.dividendIncome) : "n/a"}</dd>
          <dd className="text-xs text-fg3">{data.dividendYieldPct ? `${data.dividendYieldPct.toFixed(2)}% yield, estimated from current yields` : "Estimated from current yields"}</dd>
        </div>
      </dl>

      {data.sectors.length > 0 && (
        <section className="card p-5" aria-label="Sector mix">
          <h2 className="eyebrow">Sector mix</h2>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-fg/10" role="img" aria-label={data.sectors.map((s) => `${s.sector} ${s.weightPct.toFixed(0)}%`).join(", ")}>
            {data.sectors.map((s, i) => (
              <span key={s.sector} style={{ width: `${s.weightPct}%`, background: SECTOR_COLORS[i % SECTOR_COLORS.length] }} title={`${s.sector}: ${s.weightPct.toFixed(1)}%`} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {data.sectors.map((s, i) => (
              <li key={s.sector} className="flex items-center gap-2">
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SECTOR_COLORS[i % SECTOR_COLORS.length] }} />
                <span className="text-fg2">{s.sector}</span>
                <span className="num">{s.weightPct.toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Positions">
        <div className="card overflow-x-auto p-2">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Stock</th>
                <th scope="col">Shares</th>
                <th scope="col">Avg cost</th>
                <th scope="col" className="text-right">Price</th>
                <th scope="col" className="text-right">Value</th>
                <th scope="col" className="text-right">Weight</th>
                <th scope="col" className="text-right">Gain</th>
                <th scope="col" className="text-right">Dividends / yr</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <Row key={r.ticker} row={r} dividend={divBy.get(r.ticker)} onSave={onSave} />
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-fg3">Type your shares and press Enter or click away to save. Set shares to 0 to clear a position. Values use the latest stored price.</p>
      </section>

      <section className="card p-5" aria-label="Portfolio review" aria-busy={reviewing}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="eyebrow">Portfolio review, by Claude</h2>
            {data.review && <p className="mt-1 text-xs text-fg3">Written {data.review.runAt.slice(0, 10)} · {data.review.model}</p>}
          </div>
          {claudeConfigured && (
            <button className={rv ? "btn" : "btn btn-primary"} style={rv ? undefined : { color: "var(--on-accent)" }} disabled={reviewing || !t.positions} onClick={() => review()}>
              {reviewing ? "Reviewing…" : rv ? "Review again" : "Review my portfolio"}
            </button>
          )}
        </div>
        {reviewErr && (
          <div className="mt-3">
            <ErrorState err={reviewErr} onRetry={() => review()} onConfirm={() => review(true)} />
          </div>
        )}
        {reviewing && <Skeleton className="mt-4" lines={4} />}
        {!rv && !reviewing && !reviewErr && (
          <p className="mt-2 max-w-3xl text-sm text-fg2">
            {claudeConfigured
              ? "Claude reads your weights, sectors, gains, trend and upcoming earnings, then points out concentration, shared risks and questions worth checking. It describes the portfolio; it does not tell you what to buy or sell."
              : "Needs a Claude API key. Once it is set, Claude can review the portfolio here."}
          </p>
        )}
        {rv && !reviewing && (
          <div className="mt-4 space-y-5 break-words">
            <p className="max-w-3xl text-sm leading-relaxed">{rv.summary}</p>
            <div className="grid gap-5 lg:grid-cols-3">
              <Points title="Concentration" items={rv.concentration} />
              <Points title="Shared risks" items={rv.risks} />
              <Points title="What looks sound" items={rv.strengths} />
            </div>
            {rv.questions.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-medium">Questions to check yourself</h4>
                <ul className="list-disc space-y-1 pl-5 text-sm text-fg2">
                  {rv.questions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="border-t border-hair pt-3 text-xs text-fg3">Observations from the figures on this page, not investment advice.</p>
          </div>
        )}
      </section>
    </div>
  );
}
