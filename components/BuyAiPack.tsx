"use client";
// Buys one pack of extra AI requests: sends the browser to Stripe's checkout page.
import { useState } from "react";
import { AI_PACK } from "@/lib/plans";

export function BuyAiPack() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pack" }) });
      const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (res.ok && body?.url) return window.location.assign(body.url);
      setError(body?.error ?? "Could not reach the payment page. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div>
      <button className="btn btn-primary" onClick={buy} disabled={busy} style={{ color: "var(--on-accent)" }}>
        {busy ? "Opening checkout" : `Buy ${AI_PACK.requests} AI requests for $${AI_PACK.priceUsd}`}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm" style={{ color: "var(--neg-mid)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
