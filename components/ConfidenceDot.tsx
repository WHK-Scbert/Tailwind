const FILL: Record<string, number> = { low: 1, medium: 2, high: 3 };

export function ConfidenceDot({ level }: { level: string }) {
  const n = FILL[level] ?? 0;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-fg2" aria-label={`Confidence ${level}`} title={`Confidence ${level}`}>
      <span aria-hidden className="inline-flex gap-0.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: i <= n ? "var(--accent)" : "var(--border)" }} />
        ))}
      </span>
      {level}
    </span>
  );
}
