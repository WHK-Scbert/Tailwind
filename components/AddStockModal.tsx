"use client";
// Add stock flow (spec 3.3): search -> confirm -> fetch + propose exposures -> edit -> first score.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, ErrorState, type ApiErr } from "./States";

interface Match {
  ticker: string;
  name: string;
  type?: string;
}
interface Exposure {
  factor: string;
  weight: number;
  reason: string | null;
}
interface AddResult {
  ticker: string;
  name: string;
  existed: boolean;
  exposures: Exposure[];
  exposureSource: string;
  exposureError?: string;
  ingest: { failed: { step: string; error: string }[] } | null;
}

interface Props {
  onClose: () => void;
  claudeConfigured: boolean;
  /** Called as soon as the user picks a stock, so the grid can show a "Not ready" card. */
  onAddStart?: (ticker: string, name: string) => void;
  /** The stock is stored: refresh the grid so its card appears. */
  onAdded?: (ticker: string) => void;
  onAddFailed?: (ticker: string, error: string) => void;
}

export function AddStockModal({ onClose, claudeConfigured, onAddStart, onAdded, onAddFailed }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Match[]>([]);
  const [searching, setSearching] = useState(false);
  const [step, setStep] = useState<"search" | "adding" | "edit" | "scoring">("search");
  const [added, setAdded] = useState<AddResult | null>(null);
  const [exps, setExps] = useState<Exposure[]>([]);
  const [factors, setFactors] = useState<string[]>([]);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    api<{ factors: { name: string; active: boolean }[] }>("/api/factors").then((r) => r.ok && setFactors(r.data.factors.filter((f) => f.active).map((f) => f.name)));
  }, []);

  useEffect(() => {
    if (q.trim().length < 1 || step !== "search") return;
    const t = setTimeout(async () => {
      setSearching(true);
      const r = await api<{ results: Match[] }>(`/api/symbols/search?q=${encodeURIComponent(q.trim())}`);
      setSearching(false);
      if (r.ok) {
        setResults(r.data.results);
        setErr(null);
      } else setErr(r.err);
    }, 300);
    return () => clearTimeout(t);
  }, [q, step]);

  const add = async (ticker: string, confirm = false, name = ticker) => {
    setPending(ticker);
    setStep("adding");
    setErr(null);
    onAddStart?.(ticker, name);
    const r = await api<AddResult>("/api/portfolio", { method: "POST", body: JSON.stringify({ ticker, confirm }) });
    if (!r.ok) {
      onAddFailed?.(ticker, r.err.error);
      setStep("search");
      return setErr(r.err);
    }
    onAdded?.(r.data.ticker);
    setAdded(r.data);
    setExps(r.data.exposures.map((e) => ({ ...e })));
    setStep("edit");
  };

  const save = async (confirm = false) => {
    if (!added) return;
    setStep("scoring");
    setErr(null);
    const s = await api(`/api/portfolio/${encodeURIComponent(added.ticker)}/exposures`, {
      method: "PATCH",
      body: JSON.stringify({ exposures: exps.filter((e) => e.factor && e.weight > 0) }),
    });
    if (!s.ok) {
      setStep("edit");
      return setErr(s.err);
    }
    const sc = await api(`/api/stocks/${encodeURIComponent(added.ticker)}/score`, { method: "POST", body: JSON.stringify({ confirm, force: true }) });
    if (!sc.ok) {
      setStep("edit");
      return setErr(sc.err);
    }
    router.refresh();
    close();
  };

  const close = () => {
    dialog.current?.close();
    onClose();
  };

  const unused = factors.filter((f) => !exps.some((e) => e.factor === f));

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="add-h"
      className="card m-auto w-[min(560px,92vw)] p-0 text-fg backdrop:bg-black/60"
      style={{ color: "var(--text)" }}
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id="add-h" className="font-semibold">
          {step === "edit" || step === "scoring" ? `Factor exposures for ${added?.ticker}` : "Add a stock"}
        </h2>
        <button className="btn" onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="max-h-[70vh] overflow-y-auto p-5">
        {err && (
          <div className="mb-3">
            <ErrorState err={err} onRetry={() => setErr(null)} onConfirm={() => (step === "edit" ? save(true) : pending && add(pending, true))} />
          </div>
        )}
        {step === "search" && (
          <>
            <label className="block text-sm text-fg2" htmlFor="sym-q">
              Search by ticker, company or coin name
            </label>
            <input id="sym-q" autoFocus className="input mt-1 w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="NVDA, Nvidia or Bitcoin" />
            <ul className="mt-3 divide-y divide-[var(--border)]" aria-live="polite">
              {searching && <li className="py-2 text-sm text-fg2">Searching…</li>}
              {!searching && q && results.length === 0 && !err && <li className="py-2 text-sm text-fg2">No matches.</li>}
              {results.map((m) => (
                <li key={m.ticker} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="num font-semibold">{m.ticker}</span> <span className="text-sm text-fg2">{m.name}</span>
                  </span>
                  <button className="btn" onClick={() => add(m.ticker, false, m.name)}>
                    Add
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {step === "adding" && (
          <p role="status" className="text-sm text-fg2">
            Fetching {pending}&apos;s profile, five years of prices, news and earnings, then proposing factor exposures. This can take up to a minute on the free data plans.
          </p>
        )}
        {(step === "edit" || step === "scoring") && added && (
          <>
            <p className="text-sm text-fg2">
              {added.existed
                ? `${added.ticker} is already in your portfolio. You can edit its exposures here.`
                : added.exposureSource === "claude"
                  ? "Claude proposed these weights from the company profile. Edit them, then save to run the first score."
                  : "These are starting weights from the company's sector. Edit them, then save."}
            </p>
            {added.exposureError && <p className="mt-1 text-xs" style={{ color: "var(--warn)" }}>Claude could not propose exposures ({added.exposureError}), so sector defaults are shown.</p>}
            {added.ingest?.failed.length ? (
              <p className="mt-1 text-xs" style={{ color: "var(--warn)" }}>
                Some data did not load: {added.ingest.failed.map((f) => f.step).join(", ")}. The scheduler will retry.
              </p>
            ) : null}
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-fg2">
                  <th className="pb-1 font-normal">Factor</th>
                  <th className="pb-1 font-normal">Weight (0 to 1)</th>
                  <th className="sr-only">Remove</th>
                </tr>
              </thead>
              <tbody>
                {exps.map((e, i) => (
                  <tr key={e.factor + i} className="align-top">
                    <td className="py-1 pr-2">
                      <div>{e.factor}</div>
                      {e.reason && <div className="text-xs text-fg2">{e.reason}</div>}
                    </td>
                    <td className="py-1 pr-2">
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.1}
                        aria-label={`${e.factor} weight`}
                        className="input num w-20"
                        value={e.weight}
                        onChange={(ev) => setExps((xs) => xs.map((x, j) => (j === i ? { ...x, weight: Math.max(0, Math.min(1, Number(ev.target.value))) } : x)))}
                      />
                    </td>
                    <td className="py-1">
                      <button className="btn" aria-label={`Remove ${e.factor}`} onClick={() => setExps((xs) => xs.filter((_, j) => j !== i))}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {unused.length > 0 && (
              <label className="mt-2 flex items-center gap-2 text-sm text-fg2">
                Add factor
                <select className="input py-1" value="" onChange={(e) => e.target.value && setExps((xs) => [...xs, { factor: e.target.value, weight: 0.5, reason: null }])}>
                  <option value="">Choose…</option>
                  {unused.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn btn-primary" onClick={() => save(false)} disabled={step === "scoring"} aria-busy={step === "scoring"}>
                {step === "scoring" ? "Scoring…" : claudeConfigured ? "Save and score" : "Save"}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
