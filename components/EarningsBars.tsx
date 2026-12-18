// EPS actual vs estimate bars and revenue trend for the last 8 quarters (spec 3.2).
interface Q {
  period: string;
  epsActual: number | null;
  epsEstimate: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
  reportDate: string | null;
}

function fmtRev(n: number | null) {
  if (n === null) return "n/a";
  const a = Math.abs(n);
  return a >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${n.toFixed(0)}`;
}

export function EarningsBars({ quarters }: { quarters: Q[] }) {
  const vals = quarters.flatMap((q) => [q.epsActual, q.epsEstimate]).filter((v): v is number => v !== null);
  const max = Math.max(0.01, ...vals.map(Math.abs));
  const hasNeg = vals.some((v) => v < 0);
  const H = 140;
  const zero = hasNeg ? H / 2 : H;
  const scale = (v: number) => (Math.abs(v) / max) * (hasNeg ? H / 2 - 4 : H - 8);
  const W = 64;
  return (
    <div>
      <svg viewBox={`0 0 ${quarters.length * W} ${H + 22}`} width="100%" height={H + 22} role="img" aria-label="Earnings per share, actual versus estimate, last 8 quarters">
        {quarters.map((q, i) => {
          const x = i * W + 10;
          const bars: [number | null, string][] = [
            [q.epsEstimate, "var(--neutral)"],
            [q.epsActual, q.epsActual !== null && q.epsEstimate !== null && q.epsActual >= q.epsEstimate ? "var(--pos-mid)" : "var(--neg-mid)"],
          ];
          return (
            <g key={q.period}>
              {bars.map(([v, c], j) =>
                v === null ? null : (
                  <rect key={j} x={x + j * 22} width={18} y={v >= 0 ? zero - scale(v) : zero} height={Math.max(1, scale(v))} fill={c} rx={2} />
                ),
              )}
              <text x={x + 20} y={H + 16} textAnchor="middle" fontSize="10" fill="var(--text-2)" className="num">
                {q.period.slice(2, 7)}
              </text>
            </g>
          );
        })}
        <line x1={0} x2={quarters.length * W} y1={zero} y2={zero} stroke="var(--border)" />
      </svg>
      <p className="mt-1 flex gap-4 text-xs text-fg2">
        <span>
          <span className="mr-1 inline-block h-2 w-2" style={{ background: "var(--neutral)" }} aria-hidden />
          Estimate
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-2" style={{ background: "var(--pos-mid)" }} aria-hidden />
          Actual (beat)
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-2" style={{ background: "var(--neg-mid)" }} aria-hidden />
          Actual (miss)
        </span>
      </p>
    </div>
  );
}

export function EarningsTable({ quarters }: { quarters: Q[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-fg2">
          <tr>
            <th className="py-1 font-normal">Quarter</th>
            <th className="py-1 font-normal">Reported</th>
            <th className="py-1 font-normal">EPS actual</th>
            <th className="py-1 font-normal">EPS est.</th>
            <th className="py-1 font-normal">Surprise</th>
            <th className="py-1 font-normal">Revenue</th>
            <th className="py-1 font-normal">Rev. est.</th>
          </tr>
        </thead>
        <tbody>
          {[...quarters].reverse().map((q) => {
            const s = q.epsActual !== null && q.epsEstimate ? ((q.epsActual - q.epsEstimate) / Math.abs(q.epsEstimate)) * 100 : null;
            return (
              <tr key={q.period} className="num border-t border-line">
                <td className="py-1.5 pr-3">{q.period}</td>
                <td className="py-1.5 pr-3">{q.reportDate ?? "n/a"}</td>
                <td className="py-1.5 pr-3">{q.epsActual ?? "n/a"}</td>
                <td className="py-1.5 pr-3">{q.epsEstimate ?? "n/a"}</td>
                <td className="py-1.5 pr-3" style={{ color: s === null ? undefined : s >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                  {s === null ? "n/a" : `${s >= 0 ? "+" : ""}${s.toFixed(1)}%`}
                </td>
                <td className="py-1.5 pr-3">{fmtRev(q.revenueActual)}</td>
                <td className="py-1.5">{fmtRev(q.revenueEstimate)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
