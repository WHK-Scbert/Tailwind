"use client";
// The three plans side by side. Signed out: each leads to sign-up. Signed in: change or ask for a plan.
import Link from "next/link";
import { useState } from "react";
import { PLANS, PUBLIC_PLANS, REFUND_DAYS, TRIAL, monthsFree, trialDaysLeft, yearlyPerMonth, type BillingInterval, type PlanId } from "@/lib/plans";

export interface PlanAccount {
  plan: PlanId;
  requestedPlan: PlanId | null;
  subscribed?: boolean;
  onTrial?: boolean;
  trialEndsAt?: string | null;
  trialAvailable?: boolean;
  billingInterval?: BillingInterval | null;
}


const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** `billing`: Stripe is set up, so paid plans are bought online instead of requested. */
export function PlanCards({ account: initial, billing = false }: { account: PlanAccount | null; billing?: boolean }) {
  const [account, setAccount] = useState(initial);
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [interval, setBillingInterval] = useState<BillingInterval>(initial?.billingInterval ?? "year");

  async function choose(plan: PlanId) {
    setBusy(plan);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "plan", plan }) });
      const body = (await res.json().catch(() => null)) as { account?: PlanAccount; error?: string } | null;
      if (!res.ok || !body?.account) setError(body?.error ?? "Could not change the plan. Try again.");
      else {
        const moved = body.account.plan !== account?.plan;
        setAccount(body.account);
        // The header shows the plan too.
        if (moved) window.location.reload();
      }
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(null);
  }

  /** Sends the browser to Stripe: its checkout page for a plan, or its billing page. */
  async function pay(plan: PlanId | "portal") {
    setBusy(plan === "portal" ? "free" : plan);
    setError(null);
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plan === "portal" ? { action: "portal" } : { action: "checkout", plan, interval }),
      });
      const body = (await res.json().catch(() => null)) as { url?: string; changed?: boolean; error?: string } | null;
      if (res.ok && body?.url) return window.location.assign(body.url);
      if (res.ok && body?.changed) return window.location.reload();
      setError(body?.error ?? "Could not reach the payment page. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(null);
  }

  async function startTrial() {
    setBusy(TRIAL.plan);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "trial" }) });
      if (res.ok) return window.location.reload();
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not start the trial. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(null);
  }

  const onTrial = Boolean(account?.onTrial);
  // During the trial the account is really on Free: prices compare against that.
  const current = account ? PLANS[onTrial ? "free" : account.plan] : null;
  const subscribed = Boolean(account?.subscribed);
  const yearly = interval === "year";
  const daysLeft = trialDaysLeft(account?.trialEndsAt);

  return (
    <div>
      <div className="mb-6 flex flex-col items-center gap-2">
        <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full border border-line p-1 text-sm">
          {(["month", "year"] as const).map((i) => (
            <button
              key={i}
              role="radio"
              aria-checked={interval === i}
              onClick={() => setBillingInterval(i)}
              className="rounded-full px-4 py-1.5 font-medium"
              style={interval === i ? { background: "var(--accent)", color: "var(--on-accent)" } : { color: "var(--text)" }}
            >
              {i === "month" ? "Monthly" : "Yearly"}
              {i === "year" && <span className="ml-1.5 text-xs opacity-80">2 months free</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {PUBLIC_PLANS.map((p) => {
          const featured = p.id === "plus";
          const isCurrent = account?.plan === p.id && !onTrial;
          const trialHere = onTrial && account?.plan === p.id;
          const freeOnTrial = onTrial && p.id === "free";
          const asked = account?.requestedPlan === p.id;
          const perMonth = yearly ? yearlyPerMonth(p) : p.priceUsd;
          const cheaper = current ? (p.priceUsd ?? 0) < (current.priceUsd ?? Infinity) : false;
          return (
            <section
              key={p.id}
              aria-labelledby={`plan-${p.id}`}
              className="card relative flex flex-col p-6"
              style={featured ? { borderColor: "color-mix(in srgb, var(--accent) 60%, transparent)", boxShadow: "0 24px 60px -30px rgb(var(--glow) / 0.7)" } : undefined}
            >
              {featured && (
                <span className="absolute -top-2.5 left-6 rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: "var(--accent)", color: "var(--on-accent)" }}>
                  Most room for the price
                </span>
              )}
              <h3 id={`plan-${p.id}`} className="eyebrow">
                {p.name}
              </h3>
              <p className="mt-3 flex items-baseline gap-1.5">
                <span className="num text-4xl font-semibold">{money(perMonth ?? 0)}</span>
                <span className="text-sm text-fg2">{p.priceUsd ? "a month" : "forever"}</span>
              </p>
              <p className="mt-1 h-5 text-xs text-fg2">
                {p.priceUsd && yearly && p.yearlyUsd ? (
                  <>
                    Billed <span className="num">${p.yearlyUsd}</span> a year · <span style={{ color: "var(--pos-mid)" }}>{monthsFree(p)} months free</span>
                  </>
                ) : p.priceUsd && p.yearlyUsd ? (
                  <>
                    Or <span className="num">${p.yearlyUsd}</span> a year, {monthsFree(p)} months free
                  </>
                ) : null}
              </p>
              <p className="mt-2 text-sm text-fg2">{p.blurb}</p>
              <ul className="mb-6 mt-5 space-y-2.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="mt-0.5 shrink-0">
                      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="var(--accent-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                {!account ? (
                  <Link href="/signup" className={`btn w-full !py-2.5 ${featured ? "btn-primary" : ""}`} style={featured ? undefined : { color: "var(--text)" }}>
                    {p.id === TRIAL.plan ? `Try free for ${TRIAL.days} days` : p.priceUsd ? "Start free, upgrade later" : "Start free"}
                  </Link>
                ) : trialHere && !billing ? (
                  <p className="btn w-full !cursor-default !py-2.5" aria-current="true">
                    Free trial · {daysLeft} {daysLeft === 1 ? "day" : "days"} left
                  </p>
                ) : freeOnTrial ? (
                  <p className="py-2.5 text-center text-sm text-fg3">Where you go when the trial ends</p>
                ) : p.id === TRIAL.plan && account.trialAvailable ? (
                  <button className={`btn w-full !py-2.5 ${featured ? "btn-primary" : ""}`} onClick={startTrial} disabled={busy !== null}>
                    {busy === p.id ? "One moment…" : `Try free for ${TRIAL.days} days`}
                  </button>
                ) : isCurrent && !(billing && subscribed && p.priceUsd && account.billingInterval && account.billingInterval !== interval) ? (
                  <p className="btn w-full !cursor-default !py-2.5" aria-current="true">
                    Your plan
                  </p>
                ) : account.plan === "owner" ? (
                  <p className="py-2.5 text-center text-sm text-fg3">Included in Owner</p>
                ) : billing && subscribed && !p.priceUsd ? (
                  <button className="btn w-full !py-2.5" onClick={() => pay("portal")} disabled={busy !== null}>
                    {busy === p.id ? "One moment…" : "Cancel in billing"}
                  </button>
                ) : billing && p.priceUsd ? (
                  <button className={`btn w-full !py-2.5 ${featured ? "btn-primary" : ""}`} onClick={() => pay(p.id)} disabled={busy !== null}>
                    {busy === p.id
                      ? "One moment…"
                      : isCurrent
                        ? `Switch to ${yearly ? "yearly" : "monthly"} billing`
                        : subscribed
                          ? `Switch to ${p.name}`
                          : `Subscribe to ${p.name}${yearly ? " yearly" : ""}`}
                  </button>
                ) : asked ? (
                  <div className="text-center">
                    <p className="btn w-full !cursor-default !py-2.5">Upgrade requested</p>
                    <button className="mt-2 text-xs text-fg2 underline" onClick={() => choose(account.plan)} disabled={busy !== null}>
                      Cancel request
                    </button>
                  </div>
                ) : (
                  <button className={`btn w-full !py-2.5 ${featured ? "btn-primary" : ""}`} onClick={() => choose(p.id)} disabled={busy !== null}>
                    {busy === p.id ? "One moment…" : cheaper ? `Switch to ${p.name}` : `Request ${p.name}`}
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm" style={{ color: "var(--neg-pale)" }}>
          {error}
        </p>
      )}
      {trialHereNote(account, billing, daysLeft)}
      {billing ? (
        <p className="mt-5 text-center text-xs text-fg3">
          Paid plans are billed monthly or yearly through Stripe and renew until you cancel. Switching plans or billing period is prorated. Not happy? Ask for a full refund
          within {REFUND_DAYS} days of your first payment.
          {subscribed && (
            <>
              {" "}
              <button className="underline" onClick={() => pay("portal")} disabled={busy !== null}>
                Manage billing
              </button>
            </>
          )}
        </p>
      ) : (
        <p className="mt-5 text-center text-xs text-fg3">
          Online payment is not set up yet. Asking for Plus or Pro sends a request, and the site owner switches your account by hand. Nothing is charged here.
        </p>
      )}
    </div>
  );
}

/** With online payment, a trial account sees how long is left above the subscribe buttons' small print. */
function trialHereNote(account: PlanAccount | null, billing: boolean, daysLeft: number) {
  if (!account?.onTrial || !billing) return null;
  return (
    <p className="mt-5 text-center text-sm text-fg2">
      Your free {PLANS[TRIAL.plan].name} trial has {daysLeft} {daysLeft === 1 ? "day" : "days"} left. Subscribe to keep it, or do nothing and move to Free. No charge either way until you
      subscribe.
    </p>
  );
}
