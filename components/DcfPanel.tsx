"use client";
// Valuation tab: a discounted cash flow calculator. Starting figures come from the company's
// filings; every assumption is the user's to change. All maths runs in the browser.
import { useCallback, useEffect, useMemo, useState } from "react";
import { cagr, type Financials } from "@/lib/financials/types";
import { dcf, dcfErrors, impliedReturn, type DcfInput } from "@/lib/valuation/dcf";
import { api, ErrorState, Skeleton, type ApiErr } from "./States";

type Resp = { found: true; data: Financials; price: number | null } | { found: false; reason: string; price: number | null };
type Basis = "fcf" | "eps";

interface Form {
  basis: Basis;
  perShare: string;
  growth1: string;
  growth2: string;
  years: string;
  exitMultiple: string;
  desiredReturn: string;
  netCash: boolean;
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Last four quarters added up, or the last fiscal year when quarters are missing. */
function trailing(f: Financials, pick: (p: Financials["annual"][number]) => number | null): number | null {
  const q = f.quarterly.slice(-4).map(pick);
  if (q.length === 4 && q.every((v) => v !== null)) return (q as number[]).reduce((a, b) => a + b, 0);
  return f.annual.length ? pick(f.annual[f.annual.length - 1]) : null;
}

function starting(f: Financials | null) {
  if (!f) return null;
  const last = f.annual[f.annual.length - 1];
  const shares = last?.shares ?? null;
  const fcf = trailing(f, (p) => p.fcf);
  const eps = trailing(f, (p) => p.eps);
  const fcfPerShare = fcf !== null && shares ? fcf / shares : null;
  const netCashPerShare = last && last.cash !== null && last.debt !== null && shares ? (last.cash - last.debt) / shares : null;
  const hist = cagr(f.annual.map((p) => (p.fcf !== null && p.shares ? p.fcf / p.shares : null)), 5) ?? cagr(f.annual.map((p) => p.eps), 5) ?? cagr(f.annual.map((p) => p.revenue), 5);
  return { fcfPerShare, eps, netCashPerShare, histGrowth: hist };
}

function Field({ label, hint, suffix, value, onChange, step = "0.1" }: { label: string; hint?: string; suffix?: string; value: string; onChange: (v: string) => void; step?: string }) {
  return (
    <label className="block min-w-0">
      <span className="text-sm text-fg2">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <input className="input num w-full min-w-0" type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(e.target.value)} />
        {suffix && <span className="shrink-0 text-sm text-fg3">{suffix}</span>}
      </span>
      {hint && <span className="mt-1 block text-xs text-fg3">{hint}</span>}
    </label>
  );
}

export function DcfPanel({ ticker }: { ticker: string }) {
  const [resp, setResp] = useState<Resp | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [form, setForm] = useState<Form | null>(null);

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
  const start = useMemo(() => starting(data), [data]);
  const price = resp?.price ?? null;

  const defaults = useCallback(
    (basis?: Basis): Form => {
      const b: Basis = basis ?? (start?.fcfPerShare && start.fcfPerShare > 0 ? "fcf" : "eps");
      const base = b === "fcf" ? start?.fcfPerShare : start?.eps;
      // History is a starting point only; very high past growth rarely lasts, so it is capped.
      const g = clamp(Math.round((start?.histGrowth ?? 0.08) * 100), 2, 20);
      return { basis: b, perShare: base && base > 0 ? base.toFixed(2) : "", growth1: String(g), growth2: String(Math.max(2, Math.round(g / 2))), years: "10", exitMultiple: "15", desiredReturn: "10", netCash: false };
    },
    [start],
  );
  useEffect(() => {
    if (resp && !form) setForm(defaults());
  }, [resp, form, defaults]);

  if (err) return <ErrorState err={err} onRetry={load} />;
  if (!resp || !form) return <Skeleton lines={6} />;

  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const input: DcfInput = {
    perShare: Number(form.perShare),
    growth1: Number(form.growth1) / 100,
    growth2: Number(form.growth2) / 100,
    years: Number(form.years),
    exitMultiple: Number(form.exitMultiple),
    desiredReturn: Number(form.desiredReturn) / 100,
    netCashPerShare: form.netCash ? (start?.netCashPerShare ?? 0) : 0,
  };
  const blank = [form.perShare, form.growth1, form.growth2, form.years, form.exitMultiple, form.desiredReturn].some((v) => v.trim() === "");
  const errors = blank ? ["Fill in every field."] : dcfErrors(input);
  const result = errors.length ? null : dcf(input);
  const upside = result && price ? (result.fairValue / price - 1) * 100 : null;
  const implied = !errors.length && price ? impliedReturn(input, price) : null;
  const unit = form.basis === "fcf" ? "free cash flow" : "earnings";
  const maxRow = result ? Math.max(...result.rows.map((r) => r.perShare)) : 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="card space-y-4 p-5" aria-label="Assumptions">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="eyebrow">Your assumptions</h3>
          <button className="btn btn-ghost" onClick={() => setForm(defaults(form.basis))}>
            Reset
          </button>
        </div>
        {!resp.found && <p className="text-sm text-fg2">{resp.reason} Enter the starting figure yourself.</p>}
        {data?.source === "sample" && <p className="text-xs" style={{ color: "var(--warn)" }}>Starting figures are sample data, not real.</p>}
        <div>
          <span className="text-sm text-fg2">Value the company on</span>
          <div className="seg mt-1 flex w-fit" role="group" aria-label="Basis">
            {(["fcf", "eps"] as const).map((b) => (
              <button key={b} aria-pressed={form.basis === b} onClick={() => setForm({ ...defaults(b), growth1: form.growth1, growth2: form.growth2, years: form.years, exitMultiple: form.exitMultiple, desiredReturn: form.desiredReturn, netCash: form.netCash })}>
                {b === "fcf" ? "Free cash flow" : "Earnings"}
              </button>
            ))}
          </div>
        </div>
        <Field label={`Starting ${unit} per share`} suffix="$" step="0.01" value={form.perShare} onChange={(v) => set({ perShare: v })} hint={start ? `Last twelve months from filings: ${form.basis === "fcf" ? (start.fcfPerShare?.toFixed(2) ?? "n/a") : (start.eps?.toFixed(2) ?? "n/a")}.` : undefined} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Growth, years 1 to 5" suffix="% / yr" value={form.growth1} onChange={(v) => set({ growth1: v })} hint={start?.histGrowth != null ? `Past 5 years: ${(start.histGrowth * 100).toFixed(1)}% a year.` : undefined} />
          <Field label="Growth after year 5" suffix="% / yr" value={form.growth2} onChange={(v) => set({ growth2: v })} hint="Growth usually slows as a company gets bigger." />
          <Field label="Years to project" suffix="years" step="1" value={form.years} onChange={(v) => set({ years: v })} />
          <Field label="Exit multiple" suffix="×" step="1" value={form.exitMultiple} onChange={(v) => set({ exitMultiple: v })} hint={`Price as a multiple of ${unit} in the final year.`} />
          <Field label="Return you want" suffix="% / yr" value={form.desiredReturn} onChange={(v) => set({ desiredReturn: v })} hint="Also called the discount rate." />
        </div>
        {start?.netCashPerShare != null && (
          <label className="flex items-start gap-2 text-sm text-fg2">
            <input type="checkbox" className="mt-1" checked={form.netCash} onChange={(e) => set({ netCash: e.target.checked })} />
            <span>
              Add net cash per share (<span className="num">{start.netCashPerShare < 0 ? "-" : ""}{money(Math.abs(start.netCashPerShare))}</span>: cash minus debt at the last fiscal year end)
            </span>
          </label>
        )}
      </section>

      <section className="card p-5" aria-label="Result" aria-live="polite">
        <h3 className="eyebrow">Result</h3>
        {!result ? (
          <p className="mt-3 text-sm" style={{ color: "var(--warn)" }}>
            {errors[0]}
          </p>
        ) : (
          <>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-fg2">Fair value per share</p>
                <p className="num text-3xl font-semibold">{money(result.fairValue)}</p>
              </div>
              <div>
                <p className="text-xs text-fg2">Price now</p>
                <p className="num text-3xl font-semibold">{price ? money(price) : "n/a"}</p>
              </div>
              <div>
                <p className="text-xs text-fg2">{upside !== null && upside < 0 ? "Price is above fair value by" : "Price is below fair value by"}</p>
                <p className="num text-3xl font-semibold" style={{ color: upside === null ? undefined : upside >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                  {upside === null ? "n/a" : `${Math.abs(upside).toFixed(1)}%`}
                </p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-fg2">
              If {unit} per share grows as you entered, it reaches <span className="num text-fg">{money(result.finalPerShare)}</span> in year {Math.round(input.years)}. At {input.exitMultiple}× that is a share price of{" "}
              <span className="num text-fg">{money(result.futurePrice)}</span>. Paying <span className="num text-fg">{money(result.fairValue)}</span> today would earn {form.desiredReturn}% a year.
              {implied !== null && (
                <>
                  {" "}
                  At today&apos;s price the same assumptions give about <span className="num text-fg">{(implied * 100).toFixed(1)}%</span> a year.
                </>
              )}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-hair p-3">
                <p className="text-xs text-fg2">From yearly {unit}</p>
                <p className="num mt-1">{money(result.cashFlowsValue)}</p>
              </div>
              <div className="rounded-xl border border-hair p-3">
                <p className="text-xs text-fg2">From the sale in year {Math.round(input.years)}</p>
                <p className="num mt-1">{money(result.terminalValue)}</p>
              </div>
            </div>
            <div className="mt-5">
              <p className="mb-2 text-xs text-fg2">Projected {unit} per share</p>
              <div className="flex h-28 items-end gap-1" role="img" aria-label={`Projected ${unit} per share by year`}>
                {result.rows.map((r) => (
                  <div key={r.year} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`Year ${r.year}: ${money(r.perShare)} (worth ${money(r.presentValue)} today)`}>
                    <div className="w-full rounded-t" style={{ height: `${Math.max(2, (r.perShare / maxRow) * 92)}px`, background: r.year <= 5 ? "var(--accent)" : "color-mix(in srgb, var(--accent) 55%, transparent)" }} />
                    <span className="num text-[10px] text-fg3">{r.year}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
        <p className="mt-5 text-xs leading-relaxed text-fg3">
          A calculator, not a forecast. The answer is only as good as the assumptions, and small changes in growth or the exit multiple move it a lot. Try a cautious case and an optimistic one.
        </p>
      </section>
    </div>
  );
}
