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
    <ul className="space-y-3">
      {items.map((n) => (
        <li key={n.id} className="card p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-fg2">
            <span>{n.source}</span>
            <span aria-hidden>·</span>
            <time dateTime={n.publishedAt}>{formatNyDateTime(n.publishedAt)}</time>
            {n.sentiment ? (
              <span className="rounded-full border px-2 py-0.5" style={{ borderColor: TONE[n.sentiment], color: TONE[n.sentiment] === "var(--neutral)" ? "var(--text-2)" : TONE[n.sentiment] }}>
                {n.sentiment}
              </span>
            ) : (
              <span className="rounded-full border border-line px-2 py-0.5">not rated yet</span>
            )}
            <span className="num opacity-60">{n.id}</span>
          </div>
          <p className="mt-1 font-medium">
            {n.url && !isSampleId(n.id) ? (
              <a href={n.url} target="_blank" rel="noopener noreferrer nofollow" style={{ color: "var(--text)" }} className="hover:underline">
                {n.headline}
              </a>
            ) : (
              n.headline
            )}
          </p>
          {n.whyItMatters && <p className="mt-1 text-sm text-fg2">{n.whyItMatters}</p>}
        </li>
      ))}
    </ul>
  );
}
