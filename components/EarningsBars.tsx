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
  const W = 150;
  return (
    <div>
      <svg viewBox={`0 0 ${quarters.length * W} ${H + 22}`} width="100%" height={H + 22} role="img" aria-label="Earnings per share, actual versus estimate, last 8 quarters">
        {quarters.map((q, i) => {
          const x = i * W + 44;
          const bars: [number | null, string][] = [
            [q.epsEstimate, "rgba(255,255,255,0.22)"],
            [q.epsActual, q.epsActual !== null && q.epsEstimate !== null && q.epsActual >= q.epsEstimate ? "var(--pos-mid)" : "var(--neg-mid)"],
          ];
          return (
            <g key={q.period}>
              {bars.map(([v, c], j) =>
                v === null ? null : (
                  <rect key={j} x={x + j * 34} width={28} y={v >= 0 ? zero - scale(v) : zero} height={Math.max(1, scale(v))} fill={c} rx={3} />
                ),
              )}
              <text x={x + 31} y={H + 17} textAnchor="middle" fontSize="11" fill="var(--text-2)" className="num">
                {q.period.slice(2, 7)}
              </text>
            </g>
          );
        })}
        <line x1={0} x2={quarters.length * W} y1={zero} y2={zero} stroke="rgba(255,255,255,0.14)" />
      </svg>
      <p className="mt-1 flex gap-4 text-xs text-fg2">
        <span>
          <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: "rgba(255,255,255,0.22)" }} aria-hidden />
          Estimate
        </span>
        <span>
          <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: "var(--pos-mid)" }} aria-hidden />
          Actual (beat)
        </span>
        <span>
          <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: "var(--neg-mid)" }} aria-hidden />
          Actual (miss)
        </span>
      </p>
    </div>
  );
}

export function EarningsTable({ quarters }: { quarters: Q[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Quarter</th>
            <th>Reported</th>
            <th>EPS actual</th>
            <th>EPS est.</th>
            <th>Surprise</th>
            <th>Revenue</th>
            <th>Rev. est.</th>
          </tr>
        </thead>
        <tbody>
          {[...quarters].reverse().map((q) => {
            const s = q.epsActual !== null && q.epsEstimate ? ((q.epsActual - q.epsEstimate) / Math.abs(q.epsEstimate)) * 100 : null;
            return (
              <tr key={q.period} className="num">
                <td>{q.period}</td>
                <td>{q.reportDate ?? "n/a"}</td>
                <td>{q.epsActual ?? "n/a"}</td>
                <td>{q.epsEstimate ?? "n/a"}</td>
                <td style={{ color: s === null ? undefined : s >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                  {s === null ? "n/a" : `${s >= 0 ? "+" : ""}${s.toFixed(1)}%`}
                </td>
                <td>{fmtRev(q.revenueActual)}</td>
                <td>{fmtRev(q.revenueEstimate)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
