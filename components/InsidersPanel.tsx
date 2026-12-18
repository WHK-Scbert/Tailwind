"use client";
// Insider trades: what officers, directors and large holders reported buying and selling.
import { useCallback, useEffect, useState } from "react";
import type { InsiderActivity } from "@/lib/types";
import { compactMoney, compactNumber } from "@/lib/ui";
import { api, ErrorState, Skeleton, type ApiErr } from "./States";

const TONE = { buy: "var(--pos-mid)", sell: "var(--neg-mid)", other: "var(--text-3)" } as const;
const LABEL = { buy: "Buy", sell: "Sell", other: "Other" } as const;

export function InsidersPanel({ ticker }: { ticker: string }) {
  const [data, setData] = useState<InsiderActivity | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [all, setAll] = useState(false);
  const load = useCallback(async () => {
    setErr(null);
    const r = await api<{ data: InsiderActivity }>(`/api/stocks/${encodeURIComponent(ticker)}/insiders`);
    if (r.ok) setData(r.data.data);
    else setErr(r.err);
  }, [ticker]);
  useEffect(() => {
    load();
  }, [load]);

  const six = data?.sixMonths;
  const rows = data ? (all ? data.trades : data.trades.slice(0, 8)) : [];
  return (
    <section className="card p-5" aria-label="Insider trades">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="eyebrow">Insider trades</h3>
        {data?.source === "sample" && <span className="text-xs" style={{ color: "var(--warn)" }}>Sample data, not real</span>}
      </div>
      {err ? (
        <div className="mt-3">
          <ErrorState err={err} onRetry={load} />
        </div>
      ) : !data ? (
        <Skeleton className="mt-3" />
      ) : !data.trades.length && !six ? (
        <p className="mt-2 text-sm text-fg2">No insider trades reported.</p>
      ) : (
        <>
          {six && (
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-hair p-3">
                <dt className="text-xs text-fg2">Bought, last 6 months</dt>
                <dd className="num mt-1" style={{ color: "var(--pos-mid)" }}>
                  {six.buyShares === null ? "n/a" : `${compactNumber(six.buyShares)} shares`}
                  {six.buyCount !== null && <span className="ml-2 font-sans text-xs text-fg3">{six.buyCount} trades</span>}
                </dd>
              </div>
              <div className="rounded-xl border border-hair p-3">
                <dt className="text-xs text-fg2">Sold, last 6 months</dt>
                <dd className="num mt-1" style={{ color: "var(--neg-mid)" }}>
                  {six.sellShares === null ? "n/a" : `${compactNumber(six.sellShares)} shares`}
                  {six.sellCount !== null && <span className="ml-2 font-sans text-xs text-fg3">{six.sellCount} trades</span>}
                </dd>
              </div>
              <div className="rounded-xl border border-hair p-3">
                <dt className="text-xs text-fg2">Net</dt>
                <dd className="num mt-1">{six.netShares === null ? "n/a" : `${six.netShares > 0 ? "+" : ""}${compactNumber(six.netShares)} shares`}</dd>
              </div>
            </dl>
          )}
          {rows.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Who</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="text-right">Shares</th>
                    <th scope="col" className="text-right">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t, i) => (
                    <tr key={`${t.date}-${t.name}-${i}`} title={t.text || undefined}>
                      <td className="num whitespace-nowrap">{t.date}</td>
                      <td>
                        <span className="capitalize">{t.name.toLowerCase()}</span>
                        {t.relation && <span className="block text-xs text-fg3">{t.relation}</span>}
                      </td>
                      <td style={{ color: TONE[t.kind] }}>{LABEL[t.kind]}</td>
                      <td className="num text-right">{t.shares === null ? "n/a" : compactNumber(t.shares)}</td>
                      <td className="num text-right">{t.value ? compactMoney(t.value) : "n/a"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.trades.length > 8 && (
            <button className="btn btn-ghost mt-3" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${data.trades.length}`}
            </button>
          )}
          <p className="mt-3 text-xs text-fg3">
            &ldquo;Other&rdquo; covers share grants, gifts, option exercises and shares withheld for tax. Insiders sell for many reasons; open-market buying is the rarer signal.
          </p>
        </>
      )}
    </section>
  );
}
