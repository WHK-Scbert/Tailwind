import Link from "next/link";
import type { PortfolioItem } from "@/lib/queries";
import { changeColor, pctText, priceText, timeAgo } from "@/lib/ui";
import { ConfidenceDot } from "./ConfidenceDot";
import { ScoreBadge, SubScoreChip } from "./ScoreBadge";
import { Sparkline } from "./Sparkline";
import { StaleTag } from "./StaleTag";

export function StockCard({ item, now }: { item: PortfolioItem; now: number }) {
  const { stock, quote, score, spark, isStale } = item;
  return (
    <article className="card flex h-full flex-col p-4 hover:border-accent focus-within:border-accent">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="num text-lg font-semibold leading-tight">
            <Link href={`/stock/${encodeURIComponent(stock.ticker)}`} className="text-fg after:absolute after:inset-0 hover:underline" style={{ color: "var(--text)" }}>
              {stock.ticker}
            </Link>
          </h3>
          <p className="truncate text-xs text-fg2" title={stock.name}>
            {stock.name}
          </p>
        </div>
        {score ? <ScoreBadge score={score.outlook} size="lg" /> : <span className="text-xs text-fg2">Not scored</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-3">
        <span className="num text-base">{priceText(quote?.price)}</span>
        <span className="num text-sm" style={{ color: changeColor(quote?.changePct) }}>
          {pctText(quote?.changePct)}
        </span>
      </div>
      <div className="mt-2">
        <Sparkline values={spark} label={`${stock.ticker} 30-day price trend`} />
      </div>
      {score && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
            <SubScoreChip label="Mkt" score={score.marketExposure} />
            <SubScoreChip label="News" score={score.news} />
            <SubScoreChip label="Tech" score={score.technical} />
            <SubScoreChip label="Earn" score={score.earnings} />
          </div>
          <p className="mt-3 text-sm leading-snug">&ldquo;{score.oneLineReason}&rdquo;</p>
        </>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-[11px] text-fg2">
        {score && <ConfidenceDot level={score.confidence} />}
        {score && <span>as of {timeAgo(score.runAt, now)}</span>}
        {isStale && <StaleTag reason={score?.staleReason} />}
      </div>
    </article>
  );
}
