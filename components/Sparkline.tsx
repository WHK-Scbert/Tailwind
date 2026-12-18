export function Sparkline({ values, width = 160, height = 36, label }: { values: number[]; width?: number; height?: number; label?: string }) {
  if (values.length < 2) {
    return (
      <div className="flex items-center text-[11px] text-fg2" style={{ height }}>
        No price history yet
      </div>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`);
  const up = values[values.length - 1] >= values[0];
  const pct = ((values[values.length - 1] - values[0]) / values[0]) * 100;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      role="img"
      aria-label={label ?? `30-day price trend ${pct >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(1)} percent`}
    >
      <polyline points={pts.join(" ")} fill="none" stroke={up ? "var(--pos-mid)" : "var(--neg-mid)"} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
