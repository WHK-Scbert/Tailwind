// Stock detail page (spec 3.2). Reads only from the database; the chart fetches its range from the API.
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisPanel } from "@/components/AnalysisPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { ConfidenceDot } from "@/components/ConfidenceDot";
import { EarningsBars, EarningsTable } from "@/components/EarningsBars";
import { DcfPanel } from "@/components/DcfPanel";
import { EarningsCallPanel } from "@/components/EarningsCallPanel";
import { FinancialsPanel } from "@/components/FinancialsPanel";
import { FundamentalsPanel } from "@/components/FundamentalsPanel";
import { InsidersPanel } from "@/components/InsidersPanel";
import { IndicatorTable } from "@/components/IndicatorTable";
import { NewsList } from "@/components/NewsList";
import { PriceChart } from "@/components/PriceChart";
import { ResearchPanel } from "@/components/ResearchPanel";
import { ScoreDial, ScoreRow } from "@/components/Score";
import { SubScoreChip } from "@/components/ScoreBadge";
import { ScoreHistory } from "@/components/ScoreHistory";
import { StaleTag } from "@/components/StaleTag";
import { StockTabs } from "@/components/StockTabs";
import { EmptyState } from "@/components/States";
import { RemoveStockButton } from "@/components/RemoveStockButton";
import { aiConfigured } from "@/lib/ai/client";
import { isCrypto } from "@/lib/asset";
import { currentPlan } from "@/lib/auth/users";
import { sampleMode } from "@/lib/team/sample";
import { formatNyDateTime } from "@/lib/market/hours";
import { changeColor, pctText, priceText, scoreHue } from "@/lib/ui";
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
  const plan = await currentPlan();
  const crypto = isCrypto(stock.ticker);

  const hue = score ? scoreHue(score.outlook) : "var(--accent)";
  const beats = earn.history.filter((q) => q.epsActual !== null && q.epsEstimate !== null);
  const beatCount = beats.filter((q) => q.epsActual! >= q.epsEstimate!).length;
  const lastQ = beats[beats.length - 1];
  const lastSurprise = lastQ && lastQ.epsEstimate ? ((lastQ.epsActual! - lastQ.epsEstimate) / Math.abs(lastQ.epsEstimate)) * 100 : null;

  return (
    <div className="space-y-5">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-fg2 hover:text-fg" style={{ color: "var(--text-2)" }}>
        <span aria-hidden>←</span> Portfolio
      </Link>
      <section className="card rise relative overflow-hidden" aria-label={`${stock.ticker} score`}>
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-40 h-96 w-96 rounded-full blur-3xl" style={{ background: `radial-gradient(closest-side, color-mix(in srgb, ${hue} 24%, transparent), transparent)` }} />
        <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {[stock.exchange, stock.sector, stock.industry !== stock.sector ? stock.industry : null].filter(Boolean).map((t) => (
                <span key={t} className="pill">
                  {t}
                </span>
              ))}
              {isStale && score && <StaleTag reason={score.staleReason} />}
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h1 className="num text-4xl font-semibold tracking-tight sm:text-5xl">{stock.ticker}</h1>
              <span className="text-lg text-fg2">{stock.name}</span>
            </div>
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="num text-3xl font-medium">{priceText(quote?.price)}</span>
              <span className="num text-lg font-medium" style={{ color: changeColor(quote?.changePct) }}>
                {quote && quote.changePct !== 0 && <span aria-hidden>{quote.changePct > 0 ? "▲ " : "▼ "}</span>}
                {pctText(quote?.changePct)}
              </span>
              {quote && <span className="text-xs text-fg3">as of {formatNyDateTime(quote.fetchedAt)}</span>}
            </div>
            {score ? (
              <>
                <p className="serif mt-5 max-w-3xl text-2xl leading-snug sm:text-[1.75rem]">&ldquo;{score.oneLineReason}&rdquo;</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg3">
                  <ConfidenceDot level={score.confidence} />
                  <span>
                    scored {formatNyDateTime(score.runAt)} · {score.model}
                  </span>
                </div>
              </>
            ) : (
              <p className="mt-5 text-sm text-fg2">Not scored yet.</p>
            )}
          </div>
          {score && (
            <div className="flex flex-col items-center lg:px-4">
              <p className="eyebrow mb-2">Outlook</p>
              <ScoreDial value={score.outlook} kind="Outlook" size={220} />
            </div>
          )}
        </div>
        <div className="relative grid gap-x-10 gap-y-6 border-t border-hair p-6 sm:px-8 lg:grid-cols-[1.1fr_1fr_auto] lg:items-center">
          {score && (
            <div>
              <p className="eyebrow mb-3">What drives the score</p>
              <div className="space-y-2.5">
                <ScoreRow label="Market" kind="Market exposure" score={score.marketExposure} />
                <ScoreRow label="News" score={score.news} />
                <ScoreRow label="Technical" score={score.technical} />
                {!crypto && <ScoreRow label="Earnings" score={score.earnings} />}
              </div>
            </div>
          )}
          <div>
            <p className="eyebrow mb-3">Outlook history, 90 days</p>
            <ScoreHistory points={history} />
          </div>
          <div className="flex flex-wrap items-start gap-2 lg:flex-col lg:items-stretch">
            <Link href={`/team?ticker=${encodeURIComponent(stock.ticker)}`} className="btn btn-primary" style={{ color: "var(--on-accent)" }}>
              Run agent team on {stock.ticker}
            </Link>
            <Link href={`/compare?t=${encodeURIComponent(stock.ticker)}&peers=1`} className="btn">
              Compare with peers
            </Link>
            <RemoveStockButton ticker={stock.ticker} />
          </div>
        </div>
        {exposures.length > 0 && (
          <details className="relative border-t border-hair px-6 py-4 text-sm sm:px-8">
            <summary className="cursor-pointer text-fg2 hover:text-fg">
              Factor exposures <span className="num text-fg3">{exposures.length}</span>
            </summary>
            <ul className="mt-4 grid gap-x-10 gap-y-3 sm:grid-cols-2">
              {exposures.map((e) => (
                <li key={e.factor}>
                  <div className="flex items-center gap-3">
                    <span className="w-36 shrink-0 truncate">{e.factor}</span>
                    <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(1, Math.max(0, e.weight)) * 100}%` }} />
                    </span>
                    <span className="num w-8 shrink-0 text-right text-xs">{e.weight.toFixed(1)}</span>
                  </div>
                  {e.reason && <p className="mt-1 text-xs text-fg3">{e.reason}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <StockTabs
        counts={{ News: news.length }}
        panels={{
          Analysis: <AnalysisPanel ticker={stock.ticker} initial={analysis} claudeConfigured={configured} />,
          Chart: <PriceChart ticker={stock.ticker} access={{ tools: plan.chartTools, indicators: plan.chartIndicators }} />,
          Technicals:
            tech.snapshot.historyDays === 0 ? (
              <EmptyState title="No price history stored yet" />
            ) : (
              <IndicatorTable reads={tech.reads} score={tech.score} support={tech.snapshot.support} resistance={tech.snapshot.resistance} />
            ),
          Fundamentals: crypto ? undefined : (
            <div className="space-y-4">
              <FundamentalsPanel ticker={stock.ticker} />
              <InsidersPanel ticker={stock.ticker} />
            </div>
          ),
          Financials: crypto ? undefined : <FinancialsPanel ticker={stock.ticker} />,
          Valuation: crypto ? undefined : <DcfPanel ticker={stock.ticker} />,
          Earnings: crypto ? undefined : (
            <div className="space-y-4">
              <dl className="grid gap-3 sm:grid-cols-3">
                <div className="card p-5">
                  <dt className="eyebrow">Next report</dt>
                  <dd className="num mt-2 text-2xl font-semibold">{earn.nextReportDate ?? <span className="text-fg3">not announced</span>}</dd>
                </div>
                <div className="card p-5">
                  <dt className="eyebrow">Beat estimates</dt>
                  <dd className="num mt-2 text-2xl font-semibold">
                    {beats.length ? (
                      <>
                        {beatCount} <span className="font-sans text-base font-normal text-fg2">of {beats.length} quarters</span>
                      </>
                    ) : (
                      <span className="text-fg3">n/a</span>
                    )}
                  </dd>
                </div>
                <div className="card p-5">
                  <dt className="eyebrow">Latest EPS surprise</dt>
                  <dd className="num mt-2 text-2xl font-semibold" style={{ color: lastSurprise === null ? undefined : lastSurprise >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                    {lastSurprise === null ? <span className="text-fg3">n/a</span> : `${lastSurprise >= 0 ? "+" : ""}${lastSurprise.toFixed(1)}%`}
                  </dd>
                </div>
              </dl>
              {(earn.summary || earn.earningsScore !== null) && (
                <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
                  {earn.summary && <p className="max-w-3xl text-sm leading-relaxed text-fg2">{earn.summary}</p>}
                  {earn.earningsScore !== null && <SubScoreChip label="Earnings sub-score" score={earn.earningsScore} />}
                </div>
              )}
              {earn.history.length ? (
                <>
                  <div className="card p-5">
                    <h3 className="eyebrow mb-4">EPS, actual vs estimate</h3>
                    <EarningsBars quarters={earn.history} />
                  </div>
                  <div className="card p-5">
                    <h3 className="eyebrow mb-4">Last 8 quarters</h3>
                    <EarningsTable quarters={earn.history} />
                  </div>
                </>
              ) : (
                <EmptyState title="No earnings history stored" />
              )}
              <EarningsCallPanel ticker={stock.ticker} claudeConfigured={configured} />
            </div>
          ),
          News: <NewsList items={news} />,
          Research: <ResearchPanel ticker={stock.ticker} name={stock.name} claudeConfigured={configured || sampleMode()} allowed={plan.deepResearch} />,
          "Ask Claude": <ChatPanel ticker={stock.ticker} claudeConfigured={configured} />,
        }}
      />
    </div>
  );
}
