"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="card p-6">
      <p className="font-medium" style={{ color: "var(--neg-pale)" }}>
        This page could not load.
      </p>
      <p className="mt-1 text-sm text-fg2">{error.message}</p>
      <button className="btn mt-3" onClick={reset}>
        Retry
      </button>
    </div>
  );
}
