import { formatNyDateTime } from "@/lib/market/hours";
import { isSampleId } from "@/lib/ui";
import { EmptyState } from "./States";

interface N {
  id: string;
  headline: string;
  source: string;
  url: string;
  publishedAt: string;
  sentiment: string | null;
  whyItMatters: string | null;
}

const TONE: Record<string, string> = { positive: "var(--pos-mid)", negative: "var(--neg-mid)", neutral: "var(--neutral)" };

export function NewsList({ items }: { items: N[] }) {
  if (!items.length) return <EmptyState title="No company news in the last 7 days" />;
  return (
    <ul className="card divide-y divide-[var(--hairline)]">
      {items.map((n) => {
        const tone = n.sentiment ? TONE[n.sentiment] : undefined;
        return (
          <li key={n.id} className="relative p-5 pl-6">
            <span aria-hidden className="absolute bottom-5 left-0 top-5 w-[3px] rounded-r-full" style={{ background: tone ?? "rgba(255,255,255,0.1)" }} />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg3">
              <span className="font-medium text-fg2">{n.source}</span>
              <span aria-hidden>·</span>
              <time dateTime={n.publishedAt}>{formatNyDateTime(n.publishedAt)}</time>
              {n.sentiment ? (
                <span className="pill capitalize" style={n.sentiment === "neutral" ? undefined : ({ "--tone": tone } as React.CSSProperties)}>
                  {n.sentiment}
                </span>
              ) : (
                <span className="pill">not rated yet</span>
              )}
              <span className="num ml-auto opacity-60">{n.id}</span>
            </div>
            <p className="mt-2 text-[17px] font-medium leading-snug tracking-tight">
              {n.url && !isSampleId(n.id) ? (
                <a href={n.url} target="_blank" rel="noopener noreferrer nofollow" style={{ color: "var(--text)" }} className="hover:underline">
                  {n.headline} <span aria-hidden className="text-fg3">↗</span>
                </a>
              ) : (
                n.headline
              )}
            </p>
            {n.whyItMatters && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-fg2">{n.whyItMatters}</p>}
          </li>
        );
      })}
    </ul>
  );
}
