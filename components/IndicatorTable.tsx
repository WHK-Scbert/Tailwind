import type { TechnicalScore } from "@/lib/scoring/technical";
import { formatSigned, scoreHue } from "@/lib/ui";
import { ScoreBadge } from "./ScoreBadge";

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="card p-5">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-2 text-xl font-semibold">{children}</dd>
    </div>
  );
}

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
  const levels = (xs: number[]) => (xs.length ? xs.map((n) => n.toFixed(2)).join(" · ") : <span className="font-sans text-base font-normal text-fg3">none found</span>);
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Technical score">
          <span className="num" style={{ color: scoreHue(score.score) }}>
            {formatSigned(score.score)}
          </span>
        </Tile>
        <Tile label="Trend">
          <span className="capitalize">{score.trend}</span>
        </Tile>
        <Tile label="Support">
          <span className="num">{levels(support)}</span>
        </Tile>
        <Tile label="Resistance">
          <span className="num">{levels(resistance)}</span>
        </Tile>
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card overflow-x-auto p-5">
          <h3 className="eyebrow mb-4">Indicators</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Indicator</th>
                <th>Value</th>
                <th>Read</th>
              </tr>
            </thead>
            <tbody>
              {reads.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td className="num">{r.value}</td>
                  <td className="text-fg2">{r.read}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card overflow-x-auto p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="eyebrow">How the score adds up</h3>
            <ScoreBadge score={score.score} kind="Technical" />
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Rule</th>
                <th>Points</th>
                <th>Applied</th>
              </tr>
            </thead>
            <tbody>
              {score.rules.map((r) => (
                <tr key={r.rule} style={{ opacity: r.applied ? 1 : 0.55 }}>
                  <td>{r.rule}</td>
                  <td className="num" style={{ color: r.applied ? scoreHue(r.points) : undefined }}>
                    {r.points > 0 ? `+${r.points}` : r.points}
                  </td>
                  <td className="text-fg2">
                    {r.skipped ? (
                      `skipped: ${r.skipped}`
                    ) : r.applied ? (
                      <span className="pill" style={{ "--tone": "var(--accent)" } as React.CSSProperties}>
                        ✓ yes
                      </span>
                    ) : (
                      "no"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td>Total, clamped to -5..+5</td>
                <td className="num">{score.raw > 0 ? `+${score.raw}` : score.raw}</td>
                <td className="num">{score.score > 0 ? `+${score.score}` : score.score}</td>
              </tr>
            </tfoot>
          </table>
          {score.missingHistory && (
            <p className="mt-3 text-xs" style={{ color: "var(--warn)" }}>
              Some rules were skipped for lack of history, so confidence is low.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
