"use client";
// Shown when someone on the Free plan opens a paid chart tool: the paid plans, with a way to pay.
import Link from "next/link";
import { useEffect, useState } from "react";
import { PLANS, REFUND_DAYS, TRIAL, monthsFree, type PlanId } from "@/lib/plans";
import { api } from "../States";
import { Icon, ICON_BTN } from "./icons";

const PAID: PlanId[] = ["plus", "pro"];

export function UpgradeDialog({ what, onClose }: { what: string; onClose: () => void }) {
  const [busy, setBusy] = useState<PlanId | "trial" | null>(null);
  const [trialAvailable, setTrialAvailable] = useState(false);

  // A Free account that never had the trial can open everything for a week, no card.
  useEffect(() => {
    let live = true;
    api<{ account: { trialAvailable?: boolean } }>("/api/account").then((r) => {
      if (live && r.ok) setTrialAvailable(Boolean(r.data.account.trialAvailable));
    });
    return () => {
      live = false;
    };
  }, []);

  const startTrial = async () => {
    setBusy("trial");
    const r = await api("/api/account", { method: "POST", body: JSON.stringify({ action: "trial" }) });
    if (r.ok) window.location.reload();
    else window.location.href = "/plans";
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // Straight to checkout when online payment is set up; otherwise the Plans page handles the request.
  const choose = async (plan: PlanId) => {
    setBusy(plan);
    const r = await api<{ url?: string }>("/api/billing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "checkout", plan }) });
    window.location.href = r.ok && r.data.url ? r.data.url : "/plans";
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/60 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="upgrade-title" className="w-full max-w-2xl rounded-xl border border-line bg-raised p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="upgrade-title" className="text-lg font-semibold">
              Plus and Pro include {what}
            </h2>
            <p className="mt-1 text-sm text-fg2">The Free plan charts any stock with the drawing tools and 2 indicators at a time. Pick a plan to open the rest.</p>
          </div>
          <button className={ICON_BTN} onClick={onClose} aria-label="Close" title="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        {trialAvailable && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4">
            <p className="text-sm">
              <span className="font-medium">
                Try {PLANS[TRIAL.plan].name} free for {TRIAL.days} days.
              </span>{" "}
              <span className="text-fg2">No card. You move back to Free on your own when it ends.</span>
            </p>
            <button className="btn btn-primary" disabled={busy !== null} onClick={startTrial}>
              {busy === "trial" ? "Starting…" : "Start free trial"}
            </button>
          </div>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {PAID.map((id) => {
            const p = PLANS[id];
            return (
              <div key={id} className="flex flex-col rounded-lg border border-line bg-surface p-4">
                <p className="text-xs uppercase tracking-wide text-fg2">{p.name}</p>
                <p className="mt-1">
                  <span className="num text-2xl font-semibold">${p.priceUsd}</span> <span className="text-sm text-fg2">a month</span>
                </p>
                {p.yearlyUsd && (
                  <p className="text-xs text-fg2">
                    or ${p.yearlyUsd} a year, {monthsFree(p)} months free
                  </p>
                )}
                <ul className="mt-3 flex-1 space-y-1.5 text-sm">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <span aria-hidden style={{ color: "var(--pos-mid)" }}>
                        ✓
                      </span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <button className={`btn mt-4 w-full ${id === "plus" && !trialAvailable ? "btn-primary" : ""}`} disabled={busy !== null} onClick={() => choose(id)}>
                  {busy === id ? "Opening…" : `Choose ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-fg2">
          <Link href="/plans" className="underline">
            Compare all plans
          </Link>{" "}
          · Monthly or yearly · Cancel any time · {REFUND_DAYS}-day money-back guarantee
        </p>
      </div>
    </div>
  );
}
