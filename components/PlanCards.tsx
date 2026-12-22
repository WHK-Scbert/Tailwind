"use client";
// The three plans side by side. Signed out: each leads to sign-up. Signed in: change or ask for a plan.
import Link from "next/link";
import { useState } from "react";
import { PLANS, PUBLIC_PLANS, type PlanId } from "@/lib/plans";

export interface PlanAccount {
  plan: PlanId;
  requestedPlan: PlanId | null;
}

export function PlanCards({ account: initial }: { account: PlanAccount | null }) {
  const [account, setAccount] = useState(initial);
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const current = account ? PLANS[account.plan] : null;

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-3">
        {PUBLIC_PLANS.map((p) => {
          const featured = p.id === "plus";
          const isCurrent = account?.plan === p.id;
          const asked = account?.requestedPlan === p.id;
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
                <span className="num text-4xl font-semibold">${p.priceUsd}</span>
                <span className="text-sm text-fg2">{p.priceUsd ? "a month" : "forever"}</span>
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
                    {p.priceUsd ? "Start free, upgrade later" : "Start free"}
                  </Link>
                ) : isCurrent ? (
                  <p className="btn w-full !cursor-default !py-2.5" aria-current="true">
                    Your plan
                  </p>
                ) : account.plan === "owner" ? (
                  <p className="py-2.5 text-center text-sm text-fg3">Included in Owner</p>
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
      <p className="mt-5 text-center text-xs text-fg3">
        Online payment is not set up yet. Asking for Plus or Pro sends a request, and the site owner switches your account by hand. Nothing is charged here.
      </p>
    </div>
  );
}
