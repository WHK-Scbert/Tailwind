export function StaleTag({ reason }: { reason?: string | null }) {
  return (
    <span className="pill" style={{ "--tone": "var(--warn)" } as React.CSSProperties} title={reason ?? "This is older than its refresh window"}>
      <span aria-hidden className="live-dot" style={{ width: 5, height: 5 }} /> Stale<span className="sr-only">: {reason ?? "older than its refresh window"}</span>
    </span>
  );
}

export function SampleTag() {
  return (
    <span className="pill" title="Offline sample data, not real market data">
      Sample data
    </span>
  );
}
