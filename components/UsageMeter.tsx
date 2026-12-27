export function UsageMeter({ spent, cap }: { spent: number; cap: number }) {
  const pct = cap > 0 ? Math.min(100, (spent / cap) * 100) : 100;
  const color = pct >= 100 ? "var(--neg-mid)" : pct >= 80 ? "var(--warn)" : "var(--accent)";
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span>Month to date</span>
        <span className="num">
          ${spent.toFixed(4)} of ${cap.toFixed(2)}
        </span>
      </div>
      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]" role="meter" aria-valuemin={0} aria-valuemax={cap} aria-valuenow={spent} aria-label="Claude spend this month">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
      {pct >= 100 && <p className="mt-1 text-xs" style={{ color: "var(--neg-pale)" }}>Over the cap: scheduled jobs run once a day, and other accounts need bought AI requests to run AI features. Your own requests still run.</p>}
    </div>
  );
}
