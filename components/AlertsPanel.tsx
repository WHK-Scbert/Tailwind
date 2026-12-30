"use client";
// Price alerts: a level per stock. Checked on a schedule (/api/cron/alerts), after each refresh and when
// this list loads; a fired alert is sent by email and push as the account chose.
import { useState } from "react";
import type { AlertView } from "@/lib/radar";
import type { NotifySettingsView } from "@/lib/alerts/types";
import { AlertNotifications } from "./AlertNotifications";
import { priceText } from "@/lib/ui";
import { api, type ApiErr } from "./States";

export function AlertsPanel({ initial, tickers, notify }: { initial: AlertView[]; tickers: { ticker: string; price: number | null }[]; notify: NotifySettingsView }) {
  const [alerts, setAlerts] = useState(initial);
  const [ticker, setTicker] = useState(tickers[0]?.ticker ?? "");
  const [price, setPrice] = useState("");
  const [direction, setDirection] = useState<"auto" | "above" | "below">("auto");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<ApiErr | null>(null);
  const [busy, setBusy] = useState(false);

  const last = tickers.find((t) => t.ticker === ticker)?.price ?? null;
  const target = Number(price);
  // With "auto", a level under the current price means "tell me when it falls to here".
  const dir = direction !== "auto" ? direction : last !== null && target > 0 && target < last ? "below" : "above";

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await api<{ alerts: AlertView[] }>("/api/alerts", { method: "POST", body: JSON.stringify({ ticker, direction: dir, price: target, note }) });
    setBusy(false);
    if (!r.ok) return setErr(r.err);
    setAlerts(r.data.alerts);
    setPrice("");
    setNote("");
  };
  const remove = async (id: number) => {
    const r = await api<{ alerts: AlertView[] }>(`/api/alerts?id=${id}`, { method: "DELETE" });
    if (r.ok) setAlerts(r.data.alerts);
    else setErr(r.err);
  };

  if (!tickers.length) return <p className="text-sm text-fg2">Add stocks on the Portfolio page first.</p>;
  const hit = alerts.filter((a) => a.triggeredAt);
  const waiting = alerts.filter((a) => !a.triggeredAt);
  return (
    <div className="space-y-4">
      <form onSubmit={add} className="card flex flex-wrap items-end gap-3 p-5">
        <label className="block">
          <span className="text-xs text-fg2">Stock</span>
          <select className="input num mt-1 block" value={ticker} onChange={(e) => setTicker(e.target.value)}>
            {tickers.map((t) => (
              <option key={t.ticker}>{t.ticker}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-fg2">When price is</span>
          <select className="input mt-1 block" value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
            <option value="auto">at or past (auto)</option>
            <option value="above">at or above</option>
            <option value="below">at or below</option>
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-fg2">Price{last !== null && <span className="text-fg3"> · now {priceText(last)}</span>}</span>
          <input className="input num mt-1 block w-32" type="number" inputMode="decimal" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
        </label>
        <label className="block min-w-40 flex-1">
          <span className="text-xs text-fg2">Note (optional)</span>
          <input className="input mt-1 block w-full" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this level matters" />
        </label>
        <button className="btn btn-primary" style={{ color: "var(--on-accent)" }} disabled={busy || !(target > 0)}>
          {busy ? "Adding…" : "Add alert"}
        </button>
        {price !== "" && target > 0 && direction === "auto" && (
          <p className="basis-full text-xs text-fg3">
            Will trigger when {ticker} is at or {dir} {priceText(target)}.
          </p>
        )}
        {err && (
          <p role="alert" className="basis-full text-sm" style={{ color: "var(--neg-mid)" }}>
            {err.error}
          </p>
        )}
      </form>

      {!alerts.length ? (
        <p className="text-sm text-fg2">No alerts yet. Set a price level above and you will be told once the price reaches it.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {[...hit, ...waiting].map((a) => (
            <li key={a.id} className="card flex items-start justify-between gap-3 p-4" style={a.triggeredAt ? { borderColor: "var(--warn)" } : undefined}>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="num font-semibold">{a.ticker}</span>
                  <span className="text-sm text-fg2">
                    at or {a.direction} <span className="num text-fg">{priceText(a.price)}</span>
                  </span>
                  {a.triggeredAt ? (
                    <span className="pill" style={{ "--tone": "var(--warn)" } as React.CSSProperties}>
                      Triggered {a.triggeredAt.slice(0, 10)}
                    </span>
                  ) : (
                    <span className="pill">Waiting</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-fg3">
                  {a.lastPrice === null ? "No price stored yet" : `Now ${priceText(a.lastPrice)}`}
                  {!a.triggeredAt && a.distancePct !== null && ` · ${Math.abs(a.distancePct).toFixed(1)}% away`}
                </p>
                {a.note && <p className="mt-1 break-words text-sm text-fg2">{a.note}</p>}
              </div>
              <button className="btn btn-ghost shrink-0" onClick={() => remove(a.id)} aria-label={`Delete alert for ${a.ticker} at ${priceText(a.price)}`}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <AlertNotifications initial={notify} />
    </div>
  );
}
