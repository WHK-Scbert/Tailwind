import { useId } from "react";

export function Sparkline({ values, width = 160, height = 44, label }: { values: number[]; width?: number; height?: number; label?: string }) {
  const id = useId();
  if (values.length < 2) {
    return (
      <div className="flex items-center text-[11px] text-fg3" style={{ height }}>
        No price history yet
      </div>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 3 - ((v - min) / span) * (height - 8)).toFixed(1)}`);
  const up = values[values.length - 1] >= values[0];
  const pct = ((values[values.length - 1] - values[0]) / values[0]) * 100;
  const color = up ? "var(--pos-mid)" : "var(--neg-mid)";
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      role="img"
      aria-label={label ?? `30-day price trend ${pct >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(1)} percent`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.28} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${pts.join(" ")} ${width},${height}`} fill={`url(#${id})`} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
