import type { BriefView } from "@/lib/queries";
import { isSampleId } from "@/lib/ui";

export function SourceLink({ id, brief }: { id: string; brief: BriefView }) {
  const s = brief.sources[id];
  if (!s) return <span className="text-xs text-fg2">Source {id} (no longer stored)</span>;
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
  return (
    <ul className="space-y-3">
      {brief.drivers.map((d, i) => (
        <li key={i} className="border-l-2 border-line pl-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="font-medium">{d.headline}</span>
            <span className="text-xs text-fg2">affects: {d.affected_factors.join(", ") || "none"}</span>
          </div>
          <p className="mt-1 text-sm text-fg2">{d.explanation}</p>
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-accent">
              {d.source_ids.length} source{d.source_ids.length === 1 ? "" : "s"}
            </summary>
            <ul className="mt-1 space-y-1">
              {d.source_ids.map((sid) => (
                <li key={sid}>
                  <SourceLink id={sid} brief={brief} />
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
