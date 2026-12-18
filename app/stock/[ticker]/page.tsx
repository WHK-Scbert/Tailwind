// Stock detail page (spec 3.2). Reads only from the database; the chart fetches its range from the API.
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisPanel } from "@/components/AnalysisPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { ConfidenceDot } from "@/components/ConfidenceDot";
import { EarningsBars, EarningsTable } from "@/components/EarningsBars";
import { FundamentalsPanel } from "@/components/FundamentalsPanel";
import { IndicatorTable } from "@/components/IndicatorTable";
import { NewsList } from "@/components/NewsList";
import { PriceChart } from "@/components/PriceChart";
import { ScoreBadge, SubScoreChip } from "@/components/ScoreBadge";
import { ScoreHistory } from "@/components/ScoreHistory";
import { StaleTag } from "@/components/StaleTag";
import { StockTabs } from "@/components/StockTabs";
import { EmptyState } from "@/components/States";
import { RemoveStockButton } from "@/components/RemoveStockButton";
import { aiConfigured } from "@/lib/ai/client";
import { formatNyDateTime } from "@/lib/market/hours";
import { changeColor, pctText, priceText } from "@/lib/ui";
import { analysisView, earningsView, newsView, stockView, technicalsView } from "@/lib/views";

export const dynamic = "force-dynamic";

export default async function StockPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker: raw } = await params;
  const ticker = decodeURIComponent(raw).toUpperCase();
  const v = await stockView(ticker);
  if (!v) notFound();
  const { stock, quote, score, isStale, exposures, history } = v;
  const [tech, earn, news, analysis] = await Promise.all([technicalsView(stock.id), earningsView(stock.id), newsView(stock.id), analysisView(stock.id)]);
  const configured = aiConfigured();

  return (
    <div className="space-y-4">
      <Link href="/" className="text-sm">
        ← Portfolio
      </Link>
      <section className="card grid gap-4 p-5 md:grid-cols-[1fr_auto]" aria-label={`${stock.ticker} score`}>
        <div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="num text-2xl font-semibold">{stock.ticker}</h1>
            <span className="text-fg2">{stock.name}</span>
            <span className="text-xs text-fg2">{[stock.exchange, stock.sector, stock.industry].filter(Boolean).join(" · ")}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="num text-xl">{priceText(quote?.price)}</span>
            <span className="num" style={{ color: changeColor(quote?.changePct) }}>
              {pctText(quote?.changePct)}
            </span>
            {quote && <span className="text-xs text-fg2">{formatNyDateTime(quote.fetchedAt)}</span>}
          </div>
          {score ? (
            <>
              <div className="mt-3 flex flex-wrap gap-4">
                <SubScoreChip label="Market exposure" score={score.marketExposure} />
                <SubScoreChip label="News" score={score.news} />
                <SubScoreChip label="Technical" score={score.technical} />
                <SubScoreChip label="Earnings" score={score.earnings} />
              </div>
              <p className="mt-3">&ldquo;{score.oneLineReason}&rdquo;</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-fg2">
                <ConfidenceDot level={score.confidence} />
                <span>
                  as of {formatNyDateTime(score.runAt)} · {score.model}
                </span>
                {isStale && <StaleTag reason={score.staleReason} />}
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-fg2">Not scored yet.</p>
          )}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-accent">Factor exposures ({exposures.length})</summary>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {exposures.map((e) => (
                <li key={e.factor}>
                  <span className="num">{e.weight.toFixed(1)}</span> {e.factor}
                  {e.reason && <span className="text-xs text-fg2"> · {e.reason}</span>}
                </li>
              ))}
            </ul>
          </details>
        </div>
        <div className="flex flex-col items-end gap-3">
          {score && <ScoreBadge score={score.outlook} size="lg" />}
          <div className="w-56">
            <p className="text-right text-xs text-fg2">Outlook history (90 days)</p>
            <ScoreHistory points={history} />
          </div>
          <Link href={`/team?ticker=${encodeURIComponent(stock.ticker)}`} className="text-sm">
            Run agent team on {stock.ticker}
          </Link>
          <RemoveStockButton ticker={stock.ticker} />
        </div>
      </section>

      <StockTabs
        panels={{
          Analysis: <AnalysisPanel ticker={stock.ticker} initial={analysis} claudeConfigured={configured} />,
          Chart: <PriceChart ticker={stock.ticker} />,
          Technicals:
            tech.snapshot.historyDays === 0 ? (
              <EmptyState title="No price history stored yet" />
            ) : (
              <IndicatorTable reads={tech.reads} score={tech.score} support={tech.snapshot.support} resistance={tech.snapshot.resistance} />
            ),
          Fundamentals: <FundamentalsPanel ticker={stock.ticker} />,
          Earnings: (
            <div className="space-y-4">
              <div className="card p-4">
                <p className="text-sm">
                  Next report: <span className="num">{earn.nextReportDate ?? "not announced"}</span>
                </p>
                {earn.summary && <p className="mt-2 text-sm text-fg2">{earn.summary}</p>}
                {earn.earningsScore !== null && (
                  <p className="mt-2">
                    <SubScoreChip label="Earnings sub-score" score={earn.earningsScore} />
                  </p>
                )}
              </div>
              {earn.history.length ? (
                <>
                  <div className="card p-4">
                    <h3 className="text-sm font-semibold">EPS, actual vs estimate</h3>
                    <EarningsBars quarters={earn.history} />
                  </div>
                  <div className="card p-4">
                    <h3 className="text-sm font-semibold">Last 8 quarters</h3>
                    <EarningsTable quarters={earn.history} />
                  </div>
                </>
              ) : (
                <EmptyState title="No earnings history stored" />
              )}
            </div>
          ),
          News: <NewsList items={news} />,
          "Ask Claude": <ChatPanel ticker={stock.ticker} claudeConfigured={configured} />,
        }}
      />
    </div>
  );
}
