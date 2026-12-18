"use client";
import { useState } from "react";
import type { AppSettings } from "@/lib/db/seed";
import { api, ErrorState, type ApiErr } from "./States";

const SCHEDULE_LABELS: Record<keyof AppSettings["schedule"], string> = {
  briefMorning: "Market brief, morning",
  briefMidday: "Market brief, midday",
  quotes: "Quotes (market hours only)",
  news: "News (market hours only)",
  candles: "Daily candles",
  earnings: "Earnings and profiles",
  nightlyBatch: "Nightly batch scoring",
};

export function SettingsForm({ initial }: { initial: AppSettings }) {
  const [s, setS] = useState(initial);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const wsum = Object.values(s.compositeWeights).reduce((a, b) => a + b, 0);
  const save = async () => {
    setSaving(true);
    setErr(null);
    setMsg(null);
    const r = await api<{ settings: AppSettings; note: string }>("/api/settings", { method: "PUT", body: JSON.stringify(s) });
    setSaving(false);
    if (r.ok) {
      setS(r.data.settings);
      setMsg(`Saved. ${r.data.note}`);
    } else setErr(r.err);
  };
  const num = (v: string) => (v === "" ? 0 : Number(v));
  return (
    <section className="card p-5" aria-labelledby="settings-h">
      <h2 id="settings-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
        Scoring, budget and schedule
      </h2>
      <div className="mt-3 grid gap-6 lg:grid-cols-2">
        <fieldset>
          <legend className="text-sm font-semibold">Composite weights</legend>
          {(Object.keys(s.compositeWeights) as (keyof AppSettings["compositeWeights"])[]).map((k) => (
            <label key={k} className="mt-2 flex items-center justify-between gap-2 text-sm">
              {k.replace("_", " ")}
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                className="input num w-24"
                value={s.compositeWeights[k]}
                onChange={(e) => setS({ ...s, compositeWeights: { ...s.compositeWeights, [k]: num(e.target.value) } })}
              />
            </label>
          ))}
          <p className="mt-2 text-xs" style={{ color: Math.abs(wsum - 1) > 0.001 ? "var(--warn)" : "var(--text-2)" }}>
            Weights add up to <span className="num">{wsum.toFixed(2)}</span>
            {Math.abs(wsum - 1) > 0.001 ? ". The spec's default adds up to 1.00." : "."}
          </p>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Claude budget</legend>
          <label className="mt-2 flex items-center justify-between gap-2 text-sm">
            Monthly cap (USD)
            <input type="number" min={0} step={1} className="input num w-24" value={s.monthlyBudgetUsd} onChange={(e) => setS({ ...s, monthlyBudgetUsd: num(e.target.value) })} />
          </label>
          <label className="mt-2 flex items-center justify-between gap-2 text-sm">
            Nightly scoring through the Batch API (50% off)
            <input type="checkbox" checked={s.useBatchForNightly} onChange={(e) => setS({ ...s, useBatchForNightly: e.target.checked })} />
          </label>
          <label className="mt-2 flex items-center justify-between gap-2 text-sm">
            Let the market brief use Claude web search (billed per search)
            <input type="checkbox" checked={s.webSearchEnabled} onChange={(e) => setS({ ...s, webSearchEnabled: e.target.checked })} />
          </label>
          <label className="mt-2 flex items-center justify-between gap-2 text-sm">
            Max searches per brief
            <input type="number" min={1} max={10} className="input num w-24" value={s.webSearchMaxUses} onChange={(e) => setS({ ...s, webSearchMaxUses: num(e.target.value) })} />
          </label>
        </fieldset>
        <fieldset className="lg:col-span-2">
          <legend className="text-sm font-semibold">Refresh schedule (cron, US Eastern time)</legend>
          <div className="grid gap-x-6 sm:grid-cols-2">
            {(Object.keys(s.schedule) as (keyof AppSettings["schedule"])[]).map((k) => (
              <label key={k} className="mt-2 flex items-center justify-between gap-2 text-sm">
                {SCHEDULE_LABELS[k]}
                <input className="input num w-40" value={s.schedule[k]} onChange={(e) => setS({ ...s, schedule: { ...s.schedule, [k]: e.target.value } })} />
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {err && (
        <div className="mt-3">
          <ErrorState err={err} />
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save settings"}
        </button>
        {msg && (
          <p role="status" className="text-sm text-fg2">
            {msg}
          </p>
        )}
      </div>
    </section>
  );
}
