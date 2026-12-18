import Link from "next/link";
import type { PortfolioItem } from "@/lib/queries";
import { changeColor, pctText, priceText, scoreHue, timeAgo } from "@/lib/ui";
import { ConfidenceDot } from "./ConfidenceDot";
import { ScoreRow } from "./Score";
import { ScoreBadge } from "./ScoreBadge";
import { Sparkline } from "./Sparkline";
import { StaleTag } from "./StaleTag";

export function StockCard({ item, now }: { item: PortfolioItem; now: number }) {
  const { stock, quote, score, spark, isStale, vs200Pct } = item;
  const hue = score ? scoreHue(score.outlook) : "var(--text-3)";
  return (
    <article className="card card-hover relative flex h-full flex-col overflow-hidden p-5">
      {/* The whole card opens the stock page. The link sits on top of everything, so it is a direct child of the card. */}
      <Link href={`/stock/${encodeURIComponent(stock.ticker)}`} className="absolute inset-0 z-10 rounded-[inherit]" aria-label={`${stock.ticker}, ${stock.name}: open the analysis page`} />
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-44 w-44 rounded-full blur-2xl" style={{ background: `radial-gradient(closest-side, color-mix(in srgb, ${hue} 22%, transparent), transparent)` }} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="num text-xl font-semibold leading-tight">{stock.ticker}</h3>
          <p className="mt-0.5 truncate text-xs text-fg2" title={stock.name}>
            {stock.name}
          </p>
        </div>
        {score ? <ScoreBadge score={score.outlook} size="lg" /> : <span className="pill">Not scored</span>}
      </div>
      <div className="relative mt-4 flex items-baseline justify-between gap-3">
        <span className="num text-2xl font-medium">{priceText(quote?.price)}</span>
        <span className="num text-sm font-medium" style={{ color: changeColor(quote?.changePct) }}>
          {quote && quote.changePct !== 0 && <span aria-hidden>{quote.changePct > 0 ? "▲ " : "▼ "}</span>}
          {pctText(quote?.changePct)}
        </span>
      </div>
      {vs200Pct !== null && (
        <p className="relative mt-2">
          <span
            className="pill"
            style={{ "--tone": vs200Pct >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" } as React.CSSProperties}
            title="Price compared with its average over the last 200 trading days. Above means a long-term uptrend, below a downtrend."
          >
            <span className="num">{Math.abs(vs200Pct).toFixed(1)}%</span> {vs200Pct >= 0 ? "above" : "below"} 200-day avg
          </span>
        </p>
      )}
      <div className="relative -mx-5 mt-2">
        <Sparkline values={spark} label={`${stock.ticker} 30-day price trend`} />
      </div>
      {score && (
        <>
          <div className="mt-4 space-y-2">
            <ScoreRow label="Market" kind="Market exposure" score={score.marketExposure} />
            <ScoreRow label="News" score={score.news} />
            <ScoreRow label="Technical" score={score.technical} />
            <ScoreRow label="Earnings" score={score.earnings} />
          </div>
          <p className="serif mt-4 text-[1.0625rem] leading-snug text-fg">&ldquo;{score.oneLineReason}&rdquo;</p>
        </>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-[11px] text-fg3">
        {score && <ConfidenceDot level={score.confidence} />}
        {score && <span>scored {timeAgo(score.runAt, now)}</span>}
        {isStale && <StaleTag reason={score?.staleReason} />}
      </div>
    </article>
  );
}
