"use client";
// Plans page, signed in: the owner code box, the refund request, and for the owner the list of accounts.
import { useEffect, useState } from "react";
import { PLAN_IDS, PLANS, REFUND_DAYS, type PlanId } from "@/lib/plans";

/** Asks for a full refund in the first REFUND_DAYS days of a paid plan. The owner sees the request and refunds it in Stripe. */
export function RefundRequest({ requestedAt }: { requestedAt: string | null }) {
  const [asked, setAsked] = useState(requestedAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (!window.confirm(`Ask for a full refund? The site owner refunds your payment and ends your subscription, and your account moves to Free.`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "refund" }) });
      const body = (await res.json().catch(() => null)) as { account?: { refundRequestedAt: string | null }; error?: string } | null;
      if (res.ok && body?.account) setAsked(body.account.refundRequestedAt);
      else setError(body?.error ?? "Could not send the request. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  if (asked) return <p className="text-sm text-fg2">Refund requested on {asked.slice(0, 10)}. The money goes back to your card, usually within 5 to 10 days of the refund.</p>;
  return (
    <div className="text-sm">
      <p className="text-fg2">
        Not what you hoped? You are inside the {REFUND_DAYS}-day money-back window.{" "}
        <button className="underline" onClick={ask} disabled={busy}>
          {busy ? "Sending…" : "Ask for a full refund"}
        </button>
      </p>
      {error && (
        <p role="alert" className="mt-1" style={{ color: "var(--neg-pale)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

export function OwnerCodeForm() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "code", code }) });
      if (res.ok) return window.location.reload();
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "That did not work. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <details className="card p-5 text-sm">
      <summary className="cursor-pointer font-medium">I run this site</summary>
      <p className="mt-3 text-fg2">
        Enter the site password (the <code className="num">APP_PASSWORD</code> value set on the server). Your account becomes the owner: no limits, plus settings, costs and
        accounts. The first owner also receives the watchlist, holdings, alerts and saved teams stored before accounts existed.
      </p>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-center gap-2">
        <input className="input w-64 max-w-full" type="password" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Site password" autoComplete="off" />
        <button className="btn" disabled={busy || !code}>
          {busy ? "Checking…" : "Unlock owner access"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2" style={{ color: "var(--neg-pale)" }}>
          {error}
        </p>
      )}
    </details>
  );
}

interface Row {
  id: number;
  email: string;
  name: string;
  plan: PlanId;
  requestedPlan: PlanId | null;
  createdAt: string;
  lastLoginAt: string | null;
  stocks: number;
  aiToday: number;
  onTrial: boolean;
  trialEndsAt: string | null;
  billingInterval: "month" | "year" | null;
  refundRequestedAt: string | null;
}

export function AccountsTable() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/admin/users")
      .then(async (r) => {
        const body = (await r.json()) as { accounts?: Row[]; error?: string };
        if (!r.ok || !body.accounts) throw new Error(body.error ?? "Could not load accounts.");
        setRows(body.accounts);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  async function setPlan(id: number, plan: PlanId) {
    setBusy(id);
    setError(null);
    try {
      const r = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, plan }) });
      const body = (await r.json()) as { accounts?: Row[]; error?: string };
      if (!r.ok || !body.accounts) setError(body.error ?? "Could not change the plan.");
      else setRows(body.accounts);
    } catch {
      setError("Could not reach the server.");
    }
    setBusy(null);
  }

  const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "never");

  return (
    <section className="card p-5" aria-labelledby="accounts-h">
      <h2 id="accounts-h" className="eyebrow">
        Accounts
      </h2>
      {error && (
        <p role="alert" className="mt-3 text-sm" style={{ color: "var(--neg-pale)" }}>
          {error}
        </p>
      )}
      {!rows && !error && <p className="mt-3 text-sm text-fg2">Loading…</p>}
      {rows && (
        <div className="mt-3 overflow-x-auto">
          <table className="table w-full text-sm">
            <thead>
              <tr>
                <th className="text-left">Account</th>
                <th className="text-left">Plan</th>
                <th className="text-left">Asked for</th>
                <th className="text-left">Billing</th>
                <th className="text-right">Stocks</th>
                <th className="text-right">AI today</th>
                <th className="text-left">Joined</th>
                <th className="text-left">Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="font-medium">{r.name}</span>
                    <span className="block text-xs text-fg3">{r.email}</span>
                  </td>
                  <td>
                    <select className="input !py-1" value={r.plan} disabled={busy === r.id} onChange={(e) => setPlan(r.id, e.target.value as PlanId)} aria-label={`Plan for ${r.email}`}>
                      {PLAN_IDS.map((p) => (
                        <option key={p} value={p}>
                          {PLANS[p].name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {r.requestedPlan ? (
                      <button className="btn !py-1" disabled={busy === r.id} onClick={() => setPlan(r.id, r.requestedPlan!)}>
                        Approve {PLANS[r.requestedPlan].name}
                      </button>
                    ) : (
                      <span className="text-fg3">nothing</span>
                    )}
                  </td>
                  <td>
                    {r.refundRequestedAt ? (
                      <span style={{ color: "var(--warn)" }} title="Refund the payment in the Stripe Dashboard and cancel the subscription there.">
                        Refund asked {day(r.refundRequestedAt)}
                      </span>
                    ) : r.onTrial ? (
                      <span className="text-fg2">Trial until {day(r.trialEndsAt)}</span>
                    ) : r.billingInterval ? (
                      <span className="text-fg2">{r.billingInterval === "year" ? "Yearly" : "Monthly"}</span>
                    ) : (
                      <span className="text-fg3">none</span>
                    )}
                  </td>
                  <td className="num text-right">{r.stocks}</td>
                  <td className="num text-right">{r.aiToday}</td>
                  <td className="num">{day(r.createdAt)}</td>
                  <td className="num">{day(r.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
