// Public stock page: what a visitor (or a search engine) sees at /stock/AAPL. Also shown to a
// signed-in account for a stored stock that is not on its watchlist, with "add to watchlist" in place
// of the sign-up prompts. Renders only what lib/publicStock.ts read from the database.
import Link from "next/link";
import { AddToWatchlistButton } from "./AddToWatchlistButton";
import { ConfidenceDot } from "./ConfidenceDot";
import { LandingChart } from "./LandingChart";
import { ScoreDial, ScoreRow } from "./Score";
import type { PublicStock as PublicStockData } from "@/lib/publicStock";
import { formatNyDateTime } from "@/lib/market/hours";
import { changeColor, pctText, priceText, scoreHue, timeAgo } from "@/lib/ui";

type Mode = "visitor" | "member";

function SignUpButtons({ ticker, mode, label }: { ticker: string; mode: Mode; label?: string }) {
  if (mode === "member") return <AddToWatchlistButton ticker={ticker} />;
  const next = encodeURIComponent(`/stock/${ticker}`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/signup?next=${next}`} className="btn btn-primary whitespace-nowrap" style={{ color: "var(--on-accent)" }}>
        {label ?? "Sign up free"}
      </Link>
      <Link href={`/login?next=${next}`} className="btn btn-ghost whitespace-nowrap">
        Sign in
      </Link>
    </div>
  );
}

/** Placeholder lines standing in for text a visitor can't read yet. No real text sits under them. */
function LockedLines({ n }: { n: number }) {
  return (
    <span aria-hidden className="mt-2 block space-y-1.5">
      {Array.from({ length: Math.max(1, Math.min(n, 4)) }, (_, i) => (
        <span key={i} className="block h-2.5 rounded-full" style={{ width: `${92 - ((i * 17) % 35)}%`, background: "rgb(var(--ink) / 0.08)" }} />
      ))}
    </span>
  );
}

export function PublicStock({ data, mode, related, now }: { data: PublicStockData; mode: Mode; related: { ticker: string; name: string }[]; now: number }) {
  const { ticker, score, analysis } = data;
  const hue = score ? scoreHue(score.outlook) : "var(--accent)";
  const tags = [data.exchange, data.sector, data.industry !== data.sector ? data.industry : null].filter((t): t is string => Boolean(t));
  const kind = data.crypto ? "crypto" : "stock";
  const locked = analysis
    ? [
        analysis.bull && { label: "Bull case", n: analysis.bull },
        analysis.bear && { label: "Bear case", n: analysis.bear },
        analysis.watch && { label: "What to watch next", n: analysis.watch },
        analysis.factors && { label: "How market forces reach it", n: analysis.factors },
      ].filter((x): x is { label: string; n: number } => Boolean(x))
    : [];

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-sm text-fg2">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-fg">
              Tailwind
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page" className="num">
            {ticker}
          </li>
        </ol>
      </nav>

      <section className="card rise relative overflow-hidden" aria-label={`${ticker} price and score`}>
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-40 h-96 w-96 rounded-full blur-3xl" style={{ background: `radial-gradient(closest-side, color-mix(in srgb, ${hue} 24%, transparent), transparent)` }} />
        <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {tags.map((t) => (
                  <span key={t} className="pill">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <h1 className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="num text-4xl font-semibold tracking-tight sm:text-5xl">{ticker}</span>
              <span className="text-lg font-normal text-fg2">{data.name}</span>
            </h1>
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="num text-3xl font-medium">{priceText(data.price)}</span>
              <span className="num text-lg font-medium" style={{ color: changeColor(data.changePct) }}>
                {data.changePct !== null && data.changePct !== 0 && <span aria-hidden>{data.changePct > 0 ? "▲ " : "▼ "}</span>}
                {pctText(data.changePct)}
              </span>
              {data.priceAt && <span className="text-xs text-fg3">as of {data.priceAt.length > 10 ? formatNyDateTime(data.priceAt) : data.priceAt}</span>}
            </div>
            {score ? (
              <>
                <p className="serif mt-5 max-w-3xl text-2xl leading-snug sm:text-[1.75rem]">&ldquo;{score.reason}&rdquo;</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg3">
                  <ConfidenceDot level={score.confidence} />
                  <span>AI outlook scored {timeAgo(score.runAt, now)}</span>
                  {score.stale && <span>· may be out of date</span>}
                </div>
              </>
            ) : (
              <p className="mt-5 text-sm text-fg2">Tailwind hasn&apos;t scored {ticker} yet.</p>
            )}
          </div>
          {score && (
            <div className="flex flex-col items-center lg:px-4">
              <p className="eyebrow mb-2">AI outlook, −5 to +5</p>
              <ScoreDial value={score.outlook} kind="Outlook" size={220} />
            </div>
          )}
        </div>

        {score && (
          <div className="relative grid gap-x-10 gap-y-6 border-t border-hair p-6 sm:px-8 lg:grid-cols-2">
            <div>
              <p className="eyebrow mb-3">What drives the score</p>
              <div className="space-y-2.5">
                <ScoreRow label="Market" kind="Market exposure" score={score.market} />
                <ScoreRow label="News" score={score.news} />
                <ScoreRow label="Technical" score={score.technical} />
                {!data.crypto && <ScoreRow label="Earnings" score={score.earnings} />}
              </div>
            </div>
            {data.drivers.length > 0 && (
              <div>
                <p className="eyebrow mb-3">Biggest forces on {ticker}</p>
                <ul className="space-y-2.5 text-sm">
                  {data.drivers.map((d) => (
                    <li key={d.factor}>
                      <span className="font-medium">{d.factor}</span>
                      {d.reason && <span className="text-fg2"> · {d.reason}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {data.bars.length >= 2 && (
        <LandingChart
          symbols={[{ ticker, name: data.name, bars: data.bars }]}
          list={false}
          cta={
            mode === "member"
              ? { href: `/chart/${encodeURIComponent(ticker)}`, label: "Open the full chart", note: "Drag to pan, scroll to zoom. The Chart page adds drawing tools, indicators and backtests." }
              : { href: `/signup?next=${encodeURIComponent(`/stock/${ticker}`)}`, label: "Chart it free", note: `Drag to pan, scroll to zoom. Sign up free to chart ${ticker} with 70 drawing tools, indicators and backtests.` }
          }
        />
      )}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-6 sm:p-7" aria-labelledby="ai-analysis">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="ai-analysis" className="text-lg font-semibold">
              AI analysis of {ticker}
            </h2>
            {analysis && <span className="text-xs text-fg3">written {timeAgo(analysis.runAt, now)}</span>}
          </div>
          {analysis ? (
            <>
              <p className="eyebrow mt-4">The thesis today</p>
              <p className="mt-2 leading-relaxed">{analysis.thesis}</p>
              {locked.length > 0 && (
                <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                  {locked.map((l) => (
                    <li key={l.label} className="rounded-xl border border-hair p-4">
                      <p className="flex items-center justify-between gap-2 text-sm font-medium">
                        {l.label}
                        <span className="num text-xs font-normal text-fg3">
                          {l.n} {l.n === 1 ? "point" : "points"}
                        </span>
                      </p>
                      <LockedLines n={l.n} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-fg2">
              Members get a full write-up on {ticker} from Tailwind&apos;s AI analyst: the thesis today, the bull and bear case, what to watch next and how market forces reach the {kind}.
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl p-4" style={{ background: "color-mix(in srgb, var(--accent) 8%, transparent)" }}>
            <p className="max-w-md text-sm">
              {mode === "member" ? (
                <>Add {ticker} to your watchlist to read the full analysis, ask Claude about it and run deep research.</>
              ) : (
                <>
                  <span className="font-semibold">Sign up free to read the rest</span>, ask Claude follow-up questions about {ticker} and get a daily brief. No card needed.
                </>
              )}
            </p>
            <SignUpButtons ticker={ticker} mode={mode} />
          </div>
        </section>

        <div className="space-y-5">
          {data.stats.length > 0 && (
            <section className="card p-6" aria-labelledby="key-figures">
              <h2 id="key-figures" className="text-lg font-semibold">
                Key figures
              </h2>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                {data.stats.map((s) => (
                  <div key={s.label}>
                    <dt className="text-xs text-fg2">{s.label}</dt>
                    <dd className="num mt-0.5 text-base font-semibold">{s.value}</dd>
                  </div>
                ))}
              </dl>
              {data.statsAt && <p className="mt-4 text-xs text-fg3">Fundamentals as of {data.statsAt.slice(0, 10)}. Prices from stored daily bars.</p>}
            </section>
          )}

          {data.headlines.length > 0 && (
            <section className="card p-6" aria-labelledby="headlines">
              <h2 id="headlines" className="text-lg font-semibold">
                {ticker} in the news
              </h2>
              <ul className="mt-3 divide-y divide-[var(--border)]">
                {data.headlines.map((h) => (
                  <li key={h.url} className="py-2.5">
                    <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sm font-medium hover:underline">
                      {h.headline}
                    </a>
                    <p className="mt-0.5 text-xs text-fg3">
                      {h.source} · {timeAgo(h.publishedAt, now)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {mode === "visitor" && (
        <section className="card p-6 sm:p-8" aria-labelledby="get-more">
          <h2 id="get-more" className="serif text-2xl sm:text-3xl">
            Everything Tailwind knows about {ticker}, in one place
          </h2>
          <ul className="mt-4 grid gap-2 text-sm text-fg2 sm:grid-cols-2">
            <li>The full AI analysis, re-scored as news and prices move</li>
            <li>Ask Claude anything about {ticker}, grounded in the same data</li>
            {!data.crypto && <li>Fundamentals, ten years of financials, a DCF valuation and earnings history</li>}
            <li>Technical indicators, 70 drawing tools and backtests in plain words</li>
            <li>Deep research reports with numbered sources</li>
            <li>A daily brief on the stocks you follow</li>
          </ul>
          <div className="mt-6">
            <SignUpButtons ticker={ticker} mode={mode} label="Start free" />
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section aria-labelledby="related">
          <h2 id="related" className="eyebrow mb-3">
            More stocks on Tailwind
          </h2>
          <ul className="flex flex-wrap gap-2">
            {related.map((r) => (
              <li key={r.ticker}>
                <Link href={`/stock/${encodeURIComponent(r.ticker)}`} className="pill hover:text-fg" title={r.name}>
                  <span className="num font-semibold">{r.ticker}</span>
                  <span className="ml-1.5 text-fg2">{r.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
