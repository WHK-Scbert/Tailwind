"use client";
// Shared loading / empty / error / rate-limited states (spec 10).
import { useEffect, useState } from "react";
import { useI18n } from "./I18nProvider";

export function Skeleton({ className = "", lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div className={`space-y-2 ${className}`} aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton h-4" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-hair px-6 py-10 text-center" style={{ borderColor: "var(--hairline-strong)" }}>
      <p className="serif text-2xl">{title}</p>
      {children && <div className="mt-1 text-sm text-fg2">{children}</div>}
    </div>
  );
}

export interface ApiErr {
  error: string;
  kind?: string;
  retryAt?: string;
  needsConfirmation?: boolean;
  monthToDateUsd?: number;
  capUsd?: number;
}

export function ErrorState({ err, onRetry, onConfirm }: { err: ApiErr; onRetry?: () => void; onConfirm?: () => void }) {
  const { d } = useI18n();
  if (err.kind === "rate_limited" && err.retryAt) return <RateLimited retryAt={err.retryAt} onRetry={onRetry} />;
  if (err.kind === "budget") {
    return (
      <div role="alert" className="rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)", background: "color-mix(in srgb, var(--warn) 7%, transparent)" }}>
        <p>
          This month&apos;s estimated Claude cost is <span className="num">${err.monthToDateUsd?.toFixed(2)}</span>, past your{" "}
          <span className="num">${err.capUsd?.toFixed(2)}</span> cap.
        </p>
        {onConfirm && (
          <button className="btn mt-2" onClick={onConfirm}>
            Run anyway
          </button>
        )}
      </div>
    );
  }
  if (err.kind === "plan" || err.kind === "auth") {
    return (
      <div role="alert" className="rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)", background: "color-mix(in srgb, var(--accent) 7%, transparent)" }}>
        <p className="font-medium">{err.kind === "plan" ? d.errors.planLimit : d.errors.signedOut}</p>
        <p className="mt-1 text-fg2">{err.error}</p>
        <a className="btn mt-2" href={err.kind === "plan" ? "/plans" : "/login"} style={{ color: "var(--text)" }}>
          {err.kind === "plan" ? d.common.seePlans : d.common.signIn}
        </a>
      </div>
    );
  }
  return (
    <div role="alert" className="rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--neg-mid) 45%, transparent)", background: "color-mix(in srgb, var(--neg-mid) 7%, transparent)" }}>
      <p className="font-medium" style={{ color: "var(--neg-pale)" }}>
        {err.kind === "config" ? "Setup needed" : "Something failed"}
      </p>
      <p className="mt-1 text-fg2">{err.error}</p>
      {onRetry && err.kind !== "config" && (
        <button className="btn mt-2" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function RateLimited({ retryAt, onRetry }: { retryAt: string; onRetry?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.round((new Date(retryAt).getTime() - now) / 1000));
  useEffect(() => {
    if (secs === 0 && onRetry) onRetry();
  }, [secs, onRetry]);
  return (
    <div role="status" className="rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)", background: "color-mix(in srgb, var(--warn) 7%, transparent)" }}>
      The data provider is rate limiting requests. {secs > 0 ? <>Retrying in <span className="num">{secs}</span> s.</> : "Retrying now."}
    </div>
  );
}

/** fetch() wrapper that returns parsed JSON or a typed error. */
export async function api<T>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; err: ApiErr }> {
  try {
    const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
    const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (!res.ok) return { ok: false, err: j as ApiErr };
    return { ok: true, data: j as T };
  } catch (e) {
    return { ok: false, err: { error: (e as Error).message, kind: "network" } };
  }
}
