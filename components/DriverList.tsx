import type { BriefView } from "@/lib/queries";
import { formatSigned, isSampleId, scoreHue } from "@/lib/ui";

export function SourceLink({ id, brief }: { id: string; brief: BriefView }) {
  const s = brief.sources[id];
  if (!s) return <span className="text-xs text-fg3">Source {id} (no longer stored)</span>;
  const label = `${s.headline} · ${s.source}`;
  return s.url && !isSampleId(id) ? (
    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs hover:underline">
      {label}
    </a>
  ) : (
    <span className="text-xs text-fg2">{label}</span>
  );
}

export function DriverList({ brief }: { brief: BriefView }) {
  const scoreOf = new Map(brief.factors.map((f) => [f.name, f.score]));
  return (
    <ol className="card divide-y divide-[var(--hairline)]">
      {brief.drivers.map((d, i) => (
        <li key={i} className="rise grid gap-x-5 gap-y-2 p-5 sm:grid-cols-[2.5rem_1fr] lg:grid-cols-[2.5rem_1fr_minmax(0,18rem)]" style={{ "--i": i } as React.CSSProperties}>
          <span aria-hidden className="num pt-0.5 text-sm text-fg3">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <h3 className="text-[17px] font-medium leading-snug tracking-tight">{d.headline}</h3>
            <p className="mt-1 text-sm leading-relaxed text-fg2">{d.explanation}</p>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-accent">
                {d.source_ids.length} source{d.source_ids.length === 1 ? "" : "s"}
              </summary>
              <ul className="mt-1.5 space-y-1 pl-3.5">
                {d.source_ids.map((sid) => (
                  <li key={sid}>
                    <SourceLink id={sid} brief={brief} />
                  </li>
                ))}
              </ul>
            </details>
          </div>
          <div className="sm:col-start-2 lg:col-start-3">
            <p className="sr-only">Affects:</p>
            <ul className="flex flex-wrap gap-1.5 lg:justify-end">
              {d.affected_factors.length === 0 && <li className="text-xs text-fg3">No factor affected</li>}
              {d.affected_factors.map((name) => {
                const s = scoreOf.get(name);
                return (
                  <li key={name} className="pill" style={s === undefined || s === 0 ? undefined : ({ "--tone": scoreHue(s) } as React.CSSProperties)}>
                    {name}
                    {s !== undefined && <span className="num">{formatSigned(s)}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}
