export function ScoreHistory({ points }: { points: { runAt: string; outlook: number }[] }) {
  if (points.length < 2) return <p className="text-xs text-fg2">Score history appears after a few scoring runs.</p>;
  const W = 300;
  const H = 60;
  const t0 = new Date(points[0].runAt).getTime();
  const t1 = new Date(points[points.length - 1].runAt).getTime() || t0 + 1;
  const x = (iso: string) => ((new Date(iso).getTime() - t0) / Math.max(1, t1 - t0)) * W;
  const y = (s: number) => H / 2 - (s / 5) * (H / 2 - 3);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.runAt).toFixed(1)},${y(p.outlook).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={`Outlook score history, ${points.length} runs, latest ${points[points.length - 1].outlook}`}>
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--border)" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
