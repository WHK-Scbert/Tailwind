const FILL: Record<string, number> = { low: 1, medium: 2, high: 3 };

export function ConfidenceDot({ level }: { level: string }) {
  const n = FILL[level] ?? 0;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-fg2" aria-label={`Confidence ${level}`} title={`Confidence ${level}`}>
      <span aria-hidden className="inline-flex items-end gap-0.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className="inline-block w-[3px] rounded-sm" style={{ height: 3 + i * 3, background: i <= n ? "var(--accent)" : "rgba(255,255,255,0.14)" }} />
        ))}
      </span>
      {level} confidence
    </span>
  );
}
