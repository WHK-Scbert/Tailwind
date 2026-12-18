export function StaleTag({ reason }: { reason?: string | null }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
      style={{ borderColor: "var(--warn)", color: "var(--warn)" }}
      title={reason ?? "This is older than its refresh window"}
    >
      <span aria-hidden>●</span> Stale<span className="sr-only">: {reason ?? "older than its refresh window"}</span>
    </span>
  );
}

export function SampleTag() {
  return (
    <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-fg2" title="Offline sample data, not real market data">
      Sample data
    </span>
  );
}
