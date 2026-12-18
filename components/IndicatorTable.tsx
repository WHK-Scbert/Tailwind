import type { TechnicalScore } from "@/lib/scoring/technical";
import { ScoreBadge } from "./ScoreBadge";

export function IndicatorTable({
  reads,
  score,
  support,
  resistance,
}: {
  reads: { name: string; value: string; read: string }[];
  score: TechnicalScore;
  support: number[];
  resistance: number[];
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card overflow-x-auto p-4">
        <h3 className="text-sm font-semibold">Indicators</h3>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-fg2">
            <tr>
              <th className="py-1 font-normal">Indicator</th>
              <th className="py-1 font-normal">Value</th>
              <th className="py-1 font-normal">Read</th>
            </tr>
          </thead>
          <tbody>
            {reads.map((r) => (
              <tr key={r.name} className="border-t border-line">
                <td className="py-1.5 pr-3">{r.name}</td>
                <td className="num py-1.5 pr-3">{r.value}</td>
                <td className="py-1.5 text-fg2">{r.read}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm">
          Trend: <span className="font-medium">{score.trend}</span>
        </p>
        <p className="mt-1 text-sm">
          Support: <span className="num">{support.length ? support.map((n) => n.toFixed(2)).join(", ") : "none found"}</span>
        </p>
        <p className="mt-1 text-sm">
          Resistance: <span className="num">{resistance.length ? resistance.map((n) => n.toFixed(2)).join(", ") : "none found"}</span>
        </p>
      </div>
      <div className="card p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Technical score (rule table)</h3>
          <ScoreBadge score={score.score} kind="Technical" />
        </div>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-fg2">
            <tr>
              <th className="py-1 font-normal">Rule</th>
              <th className="py-1 font-normal">Points</th>
              <th className="py-1 font-normal">Applied</th>
            </tr>
          </thead>
          <tbody>
            {score.rules.map((r) => (
              <tr key={r.rule} className="border-t border-line" style={{ opacity: r.applied ? 1 : 0.6 }}>
                <td className="py-1.5 pr-3">{r.rule}</td>
                <td className="num py-1.5 pr-3">{r.points > 0 ? `+${r.points}` : r.points}</td>
                <td className="py-1.5 text-fg2">{r.skipped ? `skipped: ${r.skipped}` : r.applied ? "yes" : "no"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-medium">
              <td className="py-1.5">Total, clamped to -5..+5</td>
              <td className="num py-1.5">{score.raw > 0 ? `+${score.raw}` : score.raw}</td>
              <td className="num py-1.5">{score.score > 0 ? `+${score.score}` : score.score}</td>
            </tr>
          </tfoot>
        </table>
        {score.missingHistory && <p className="mt-2 text-xs" style={{ color: "var(--warn)" }}>Some rules were skipped for lack of history, so confidence is low.</p>}
      </div>
    </div>
  );
}
