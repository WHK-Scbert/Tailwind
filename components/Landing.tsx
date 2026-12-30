// The public front page, shown to visitors who are not signed in. The chart and the headlines come from
// the database (lib/landing.ts): no provider or Claude calls. Every product specimen further down is a
// drawing with invented companies and numbers, and says so.
import Link from "next/link";
import { isCrypto } from "@/lib/asset";
import type { LandingData, LandingFeatured, LandingMover, LandingNews } from "@/lib/landing";
import { PUBLIC_PLANS } from "@/lib/plans";
import { formatSigned, scoreLabel, timeAgo } from "@/lib/ui";
import { HeroSearch } from "./HeroSearch";
import { LandingChart } from "./LandingChart";

function ago(iso: string, now: number): string {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (!Number.isFinite(min)) return "";
  if (min < 60) return `${Math.max(1, min)} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function News({ items, now }: { items: LandingNews[]; now: number }) {
  return (
    <section id="news" aria-labelledby="news-h" className="lp-section">
      <h2 id="news-h" className="lp-h2">
        Stock news
      </h2>
      <div className="news-grid">
        {items.map((n) => {
          const body = (
            <>
            <p className="num flex flex-wrap items-center gap-x-2 text-[11px] text-fg3">
              {n.ticker && (
                <span className="font-semibold" style={{ color: "var(--accent)" }}>
                  {n.ticker}
                </span>
              )}
              {n.source && <span>{n.source}</span>}
              <span>{ago(n.publishedAt, now)}</span>
            </p>
            <h3 className="news-head mt-1.5 text-[15px] font-semibold leading-snug">{n.headline}</h3>
            {n.summary && <p className="mt-1.5 line-clamp-2 text-sm text-fg2">{n.summary}</p>}
            </>
          );
          return n.url ? (
            <a key={n.id} href={n.url} target="_blank" rel="noopener noreferrer nofollow" className="news-item news-link" style={{ color: "var(--text)" }}>
              {body}
            </a>
          ) : (
            <div key={n.id} className="news-item">
              {body}
            </div>
          );
        })}
      </div>
      <Link href="/signup" className="lp-more">
        Keep reading
      </Link>
    </section>
  );
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;
const BADGES = ["#4353d0", "#0d9488", "#b45309", "#be123c", "#7c3aed", "#0369a1", "#4d7c0f", "#a21caf"];

/** A round badge with the ticker's first letter, coloured by the ticker. */
function Badge({ ticker }: { ticker: string }) {
  let h = 0;
  for (const c of ticker) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span className="lp-badge" style={{ background: BADGES[h % BADGES.length] }} aria-hidden>
      {ticker[0]}
    </span>
  );
}

function Spark({ closes }: { closes: number[] }) {
  if (closes.length < 2) return null;
  const min = Math.min(...closes);
  const span = Math.max(...closes) - min || 1;
  const points = closes.map((c, i) => `${((i / (closes.length - 1)) * 120).toFixed(1)},${(34 - ((c - min) / span) * 30).toFixed(1)}`).join(" ");
  const up = closes[closes.length - 1] >= closes[0];
  return (
    <svg viewBox="0 0 120 36" preserveAspectRatio="none" className="lp-spark mt-3 h-9 w-full" aria-hidden>
      <polyline points={points} fill="none" stroke={up ? "var(--pos-mid)" : "var(--neg-mid)"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Trending({ id, title, items }: { id: string; title: string; items: LandingMover[] }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="lp-section">
      <h2 id={`${id}-h`} className="lp-h2">
        {title}
      </h2>
      <div className="lp-rail">
        {items.map((m) => (
          <Link key={m.ticker} href="/signup" className="lp-card" style={{ color: "var(--text)" }} title={`Sign up to open the ${m.ticker} chart`}>
            <span className="flex items-center gap-2.5">
              <Badge ticker={m.ticker} />
              <span className="min-w-0">
                <span className="num block text-sm font-semibold">{m.ticker}</span>
                <span className="block truncate text-xs text-fg2">{m.name}</span>
              </span>
            </span>
            <Spark closes={m.closes} />
            <span className="num mt-2 block text-[15px] font-semibold">{money(m.last)}</span>
            <span className="num block text-sm" style={{ color: m.pct >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
              {pct(m.pct)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function MoverList({ title, items, up }: { title: string; items: LandingMover[]; up: boolean }) {
  return (
    <div>
      <h3 className="lp-h3">{title}</h3>
      {items.length === 0 ? (
        <p className="py-6 text-sm text-fg2">{up ? "Nothing closed higher on the last trading day." : "Nothing closed lower on the last trading day."}</p>
      ) : (
        <ul>
          {items.map((m) => (
            <li key={m.ticker} className="lp-row">
              <Badge ticker={m.ticker} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{m.name}</span>
                <span className="lp-chip num">{m.ticker}</span>
              </span>
              <span className="num text-sm font-medium">
                {money(m.last)} <span className="text-[10px] text-fg3">USD</span>
              </span>
              <span className="lp-pct num" style={{ background: up ? "var(--pos-strong)" : "var(--neg-strong)" }}>
                {pct(m.pct)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const SECTIONS: [string, string][] = [
  ["#summary", "Summary"],
  ["#trending", "Stocks"],
  ["#crypto", "Crypto"],
  ["#movers", "Movers"],
  ["#news", "News"],
  ["#research", "Research"],
  ["#plans", "Plans"],
];

/** One stock's reading, the way the product shows it: each force scored from −5 (headwind) to +5 (tailwind). */
const FACTORS: { name: string; score: number; why: string }[] = [
  { name: "AI data-centre demand", score: 5, why: "Orders booked four quarters out" },
  { name: "Gross margin", score: 3, why: "Mix moving to higher-priced parts" },
  { name: "Earnings revisions", score: 2, why: "Estimates raised after the last report" },
  { name: "Interest rates", score: -1, why: "Long yields edging up" },
  { name: "Customer concentration", score: -2, why: "Three buyers are half of revenue" },
  { name: "Export controls", score: -4, why: "New licence rules under review" },
];

const SCALE = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];

function Gauge() {
  return (
    <figure className="gauge" aria-label="Sample reading for an invented company">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 pb-5">
        <p className="text-sm">
          <span className="num font-semibold">ALFA</span> <span className="text-fg2">Sample Semiconductor Co.</span>
        </p>
        <p className="text-xs text-fg3">Invented company and scores, to show the layout</p>
      </figcaption>

      <div className="gauge-grid" role="presentation">
        <span />
        <div className="gauge-scale num" aria-hidden>
          {SCALE.map((n) => (
            <span key={n} style={{ left: `${(n + 5) * 10}%` }}>
              {n > 0 ? `+${n}` : n === 0 ? "0" : `−${-n}`}
            </span>
          ))}
        </div>
      </div>

      <ul>
        {FACTORS.map((f, i) => {
          const pos = f.score > 0;
          return (
            <li key={f.name} className="gauge-grid gauge-row">
              <div className="min-w-0 py-2.5 pr-4">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="hidden truncate text-xs text-fg3 sm:block">{f.why}</p>
              </div>
              <div className="gauge-track">
                <span
                  className="gauge-bar"
                  style={{
                    left: pos ? "50%" : `${50 - Math.abs(f.score) * 10}%`,
                    width: `${Math.abs(f.score) * 10}%`,
                    background: pos ? "var(--pos-mid)" : "var(--neg-mid)",
                    transformOrigin: pos ? "left" : "right",
                    animationDelay: `${120 + i * 70}ms`,
                  }}
                />
                <span className="gauge-value num" style={{ left: `${(f.score + 5) * 10}%`, transform: pos ? "translateX(8px)" : "translateX(calc(-100% - 8px))" }}>
                  {pos ? `+${f.score}` : `−${-f.score}`}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="gauge-grid mt-4 items-center border-t pt-4" style={{ borderColor: "var(--border)" }}>
        <p className="text-sm text-fg2">Net outlook</p>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="display text-4xl" style={{ color: "var(--pos-mid)" }}>
            +2
          </span>
          <span className="text-sm text-fg2">Mild tailwind. Demand outweighs the export risk, for now.</span>
        </p>
      </div>
    </figure>
  );
}

function Specimen({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="specimen">
      {children}
      <p className="mt-4 text-xs text-fg3">{label}</p>
    </div>
  );
}

function Tool({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="tool grid gap-6 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
      <div>
        <h3 className="display text-2xl sm:text-3xl">{title}</h3>
        <p className="mt-3 max-w-md text-fg2">{body}</p>
      </div>
      {children}
    </div>
  );
}

/** Up to four stored tickers to offer under the search box, the featured one first. */
function heroExamples(data: LandingData): string[] {
  const list = [data.featured?.ticker, ...data.movers.filter((m) => !isCrypto(m.ticker)).map((m) => m.ticker), ...data.tickers.map((t) => t.ticker)];
  return [...new Set(list.filter((t): t is string => Boolean(t)))].slice(0, 4);
}

/** A bar from the centre line: right for a tailwind, left for a headwind. Paired with the number as text. */
function HeroBar({ score }: { score: number }) {
  const w = (Math.min(5, Math.abs(score)) / 5) * 50;
  return (
    <span className="hsc-track" aria-hidden>
      {score !== 0 && <span className="hsc-bar" style={{ width: `${w}%`, background: score > 0 ? "var(--pos-mid)" : "var(--neg-mid)", ...(score > 0 ? { left: "50%" } : { right: "50%" }) }} />}
    </span>
  );
}

const tone = (n: number) => (n > 0 ? "var(--pos-mid)" : n < 0 ? "var(--neg-mid)" : "var(--text-2)");
const signed = (n: number) => formatSigned(n).replace("-", "−");

/** The sample reading used before anything has been scored. Invented company and numbers, and labelled so. */
const SAMPLE_FEATURED: LandingFeatured = {
  ticker: "ALFA",
  name: "Sample Semiconductor Co.",
  last: null,
  pct: null,
  outlook: 2,
  parts: [
    { label: "Market forces", score: 1 },
    { label: "News", score: 3 },
    { label: "Earnings", score: 2 },
    { label: "Technicals", score: 1 },
  ],
  forces: FACTORS.slice(0, 4).map((f) => ({ factor: f.name, score: f.score, weight: 0 })),
  reason: "Demand outweighs the export risk, for now.",
  confidence: "medium",
  runAt: "",
  sample: true,
};

/** The hero's product shot: a real stored score for one stock, broken into the parts and forces behind it. */
function HeroScore({ featured, now }: { featured: LandingFeatured | null; now: number }) {
  const f = featured ?? SAMPLE_FEATURED;
  const invented = !featured;
  return (
    <figure className="hsc" aria-labelledby="hsc-cap">
      <figcaption id="hsc-cap" className="hsc-head">
        <span className="min-w-0">
          <span className="num block text-lg font-semibold leading-tight">{f.ticker}</span>
          <span className="block truncate text-xs text-fg2">{f.name}</span>
        </span>
        {f.last !== null && (
          <span className="num shrink-0 text-right">
            <span className="block text-base font-semibold">${money(f.last)}</span>
            {f.pct !== null && (
              <span className="block text-xs" style={{ color: tone(f.pct) }}>
                {pct(f.pct)}
              </span>
            )}
          </span>
        )}
      </figcaption>

      <div className="hsc-outlook">
        <span className="hsc-big num" style={{ color: tone(f.outlook) }} aria-label={`Outlook ${signed(f.outlook)} out of 5`}>
          {signed(f.outlook)}
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-fg3">Outlook · {scoreLabel(f.outlook)}</span>
          <span className="mt-1 block text-sm leading-snug">&ldquo;{f.reason}&rdquo;</span>
        </span>
      </div>

      <ul className="hsc-parts">
        {f.parts.map((p) => (
          <li key={p.label}>
            <span className="truncate text-fg2">{p.label}</span>
            <HeroBar score={p.score} />
            <span className="num text-right font-semibold" style={{ color: tone(p.score) }}>
              {signed(p.score)}
            </span>
          </li>
        ))}
      </ul>

      {f.forces.length > 0 && (
        <div className="hsc-forces">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg3">Forces on {f.ticker} today</p>
          <ul>
            {f.forces.map((x) => (
              <li key={x.factor} className="pill" style={x.score === 0 ? undefined : ({ "--tone": tone(x.score) } as React.CSSProperties)}>
                {x.factor}
                <span className="num">{signed(x.score)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="hsc-foot">
        <span className="text-xs text-fg3">
          {invented
            ? "Invented company and scores, to show the layout"
            : `${f.sample ? "Sample data, not written by Claude" : "Scored by Claude"}${f.runAt ? ` · ${timeAgo(f.runAt, now)}` : ""} · ${f.confidence} confidence`}
        </span>
        {!invented && (
          <Link href={`/stock/${encodeURIComponent(f.ticker)}`} className="hsc-link">
            Open {f.ticker} →
          </Link>
        )}
      </div>
    </figure>
  );
}

const yes = (v: boolean) => (v ? "Included" : "Not included");

export function Landing({ data, now }: { data: LandingData; now: number }) {
  const rows: { label: string; cells: string[] }[] = [
    { label: "Price", cells: PUBLIC_PLANS.map((p) => (p.priceUsd ? `$${p.priceUsd} a month` : "Free")) },
    { label: "Stocks you can follow", cells: PUBLIC_PLANS.map((p) => String(p.stocks)) },
    { label: "AI requests a day", cells: PUBLIC_PLANS.map((p) => String(p.aiPerDay)) },
    { label: "Scores, financials, charts for any stock", cells: PUBLIC_PLANS.map(() => "Included") },
    { label: "Indicators on a chart", cells: PUBLIC_PLANS.map((p) => (p.chartTools ? "All of them" : `${p.chartIndicators} at a time`)) },
    { label: "AI chart analysis, backtests, custom indicators", cells: PUBLIC_PLANS.map((p) => yes(p.chartTools)) },
    { label: "Deep research reports", cells: PUBLIC_PLANS.map((p) => yes(p.deepResearch)) },
    { label: "Agent research team", cells: PUBLIC_PLANS.map((p) => yes(p.agentTeam)) },
  ];

  const coins = data.movers.filter((m) => isCrypto(m.ticker));
  const shares = data.movers.filter((m) => !isCrypto(m.ticker));
  const gainers = data.movers.filter((m) => m.pct > 0).sort((x, y) => y.pct - x.pct).slice(0, 6);
  const losers = data.movers.filter((m) => m.pct < 0).sort((x, y) => x.pct - y.pct).slice(0, 6);
  const sample = data.symbols.some((x) => x.sample);

  return (
    <div className="landing">
      <section className="lp-hero" aria-labelledby="hero-h">
        <div className="lp-hero-in">
          <div className="lp-hero-copy">
            <p className="lp-kicker">AI stock research, written by Claude</p>
            <h1 id="hero-h" className="display">
              Know what&apos;s <span className="lp-hl">pushing</span> every stock.
            </h1>
            <p className="lp-lede">
              Tailwind reads the news, earnings, chart and market forces behind a stock, scores each one from −5 to +5, and shows the sources. One number, and every
              reason behind it.
            </p>
            <HeroSearch tickers={data.tickers} examples={heroExamples(data)} />
            <div className="lp-hero-actions">
              <Link href="/signup" className="lp-cta">
                Get started for free
              </Link>
              <span className="lp-hero-note">Free plan, no card needed</span>
            </div>
          </div>
          <HeroScore featured={data.featured} now={now} />
        </div>
      </section>

      <div className="lp-sheet">
        <nav className="lp-tabs" aria-label="On this page">
          {SECTIONS.filter(([href]) => href !== "#crypto" || (!sample && coins.length > 0)).map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>

        <section id="summary" aria-labelledby="sum-h" className="lp-section !pt-2">
          <h2 id="sum-h" className="lp-h2">
            Market summary
          </h2>
          <LandingChart symbols={data.symbols} />
        </section>

        {!sample && shares.length > 0 && <Trending id="trending" title="Stocks on Tailwind" items={shares.slice(0, 12)} />}
        {!sample && coins.length > 0 && <Trending id="crypto" title="Crypto" items={coins.slice(0, 12)} />}

        {!sample && data.movers.length > 1 && (
          <section id="movers" aria-label="Gainers and losers" className="lp-section grid gap-x-12 gap-y-10 md:grid-cols-2">
            <MoverList title="Gainers" items={gainers} up />
            <MoverList title="Losers" items={losers} up={false} />
          </section>
        )}

        {data.news.length > 0 && <News items={data.news} now={now} />}
      </div>

      <section id="research" aria-labelledby="why-h" className="lp-anchor pb-10 pt-24">
        <h2 id="why-h" className="display max-w-4xl text-3xl leading-[1.05] sm:text-5xl">
          Every stock has something <span className="hl">pushing it</span> and something in its way.
        </h2>
        <p className="mt-5 max-w-xl text-lg text-fg2">
          Tailwind names those forces for each stock you follow, scores every one from −5 to +5, and shows the reasoning. You see why the outlook is what it is, and what would
          change it.
        </p>
      </section>

      <Gauge />

      <section aria-labelledby="tools-h" className="pt-24">
        <h2 id="tools-h" className="eyebrow">
          After the score, the work
        </h2>
        <div className="mt-2">
          <Tool
            title="Test a rule before you trust it"
            body="Write a trading rule the way you would say it. Tailwind asks about the cases you left out, turns it into a formula, and runs it on price history. Change a number in the formula and run it again."
          >
            <Specimen label="Sample rule and result. Not a real backtest.">
              <dl className="num space-y-2 text-[13px] sm:text-sm">
                <div className="flex gap-4">
                  <dt className="w-10 shrink-0" style={{ color: "var(--pos-mid)" }}>
                    BUY
                  </dt>
                  <dd>
                    MACD cross up <b>+</b> RSI &lt; <mark>60</mark> <b>+</b> volume &gt; average by <mark>10%</mark>
                  </dd>
                </div>
                <div className="flex gap-4">
                  <dt className="w-10 shrink-0" style={{ color: "var(--neg-mid)" }}>
                    SELL
                  </dt>
                  <dd>
                    trailing stop <mark>20%</mark>
                  </dd>
                </div>
              </dl>
              <table className="num mt-5 w-full text-left text-[13px]">
                <thead className="text-fg3">
                  <tr>
                    <th className="pb-1 font-normal">Trades</th>
                    <th className="pb-1 font-normal">Won</th>
                    <th className="pb-1 font-normal">Rule</th>
                    <th className="pb-1 font-normal">Buy and hold</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>14</td>
                    <td>9</td>
                    <td>+38%</td>
                    <td>+51%</td>
                  </tr>
                </tbody>
              </table>
            </Specimen>
          </Tool>

          <Tool
            title="Deep research, with sources"
            body="For any stock you follow, Claude splits the company into research angles, sends a researcher to the web for each, and writes one report. Every claim carries a numbered source you can open."
          >
            <Specimen label="Sample excerpt. The company and figures are invented.">
              <p className="eyebrow">Competitive position</p>
              <p className="mt-2 text-sm leading-relaxed">
                ALFA supplies an estimated 40% of the accelerator boards its three largest customers buy <sup className="num text-fg3">[3]</sup>. Two of them have said they are
                designing parts of their own <sup className="num text-fg3">[5]</sup>
                <sup className="num text-fg3">[8]</sup>, which the company lists as a risk in its annual filing <sup className="num text-fg3">[1]</sup>.
              </p>
              <ol className="num mt-4 space-y-1 text-xs text-fg2">
                <li>[1] Annual report, risk factors · investor relations</li>
                <li>[3] Industry shipment tracker, third quarter</li>
                <li>[5] Customer earnings call transcript</li>
              </ol>
            </Specimen>
          </Tool>

          <Tool
            title="A brief before the bell"
            body="One short read each morning on what moved overnight and which of your stocks it touches, with the headlines it is based on."
          >
            <Specimen label="Sample brief.">
              <p className="text-sm leading-relaxed">
                Long yields rose after a firm jobs report, which weighs on the two high-multiple names on your list. Chip stocks are steadier: a large buyer raised its spending
                plan for next year.
              </p>
              <ul className="num mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                <li>
                  Interest rates <span style={{ color: "var(--neg-mid)" }}>−2</span>
                </li>
                <li>
                  AI demand <span style={{ color: "var(--pos-mid)" }}>+4</span>
                </li>
                <li>
                  Consumer spending <span className="text-fg2">0</span>
                </li>
              </ul>
            </Specimen>
          </Tool>
        </div>

        <dl className="grid gap-x-14 gap-y-8 border-t pt-12 sm:grid-cols-3" style={{ borderColor: "var(--border)" }}>
          <div>
            <dt className="font-semibold">Charts</dt>
            <dd className="mt-1.5 text-sm text-fg2">Any stock, with 70 drawing tools and 30 indicators. Describe an indicator in words, Python or R and it is written for you.</dd>
          </div>
          <div>
            <dt className="font-semibold">Financials and valuation</dt>
            <dd className="mt-1.5 text-sm text-fg2">Ten years of figures from company filings, a cash-flow model you can adjust, and earnings call summaries.</dd>
          </div>
          <div>
            <dt className="font-semibold">Agent team</dt>
            <dd className="mt-1.5 text-sm text-fg2">Give a goal to several AI agents. A lead agent assigns the work, reads each report and sends back what is thin.</dd>
          </div>
        </dl>
      </section>

      <section id="plans" aria-labelledby="plans-h" className="lp-anchor pt-24">
        <h2 id="plans-h" className="display text-3xl sm:text-4xl">
          Free to start. Pay when you follow more.
        </h2>
        <div className="mt-8 overflow-x-auto">
          <table className="plans-table w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">What you get</span>
                </th>
                {PUBLIC_PLANS.map((p) => (
                  <th key={p.id} scope="col" className="display text-lg">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="font-normal text-fg2">
                    {r.label}
                  </th>
                  {r.cells.map((c, i) => (
                    <td key={i} className={c === "Not included" ? "text-fg3" : undefined}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link href="/signup" className="btn btn-primary !px-5 !py-2.5">
            Create a free account
          </Link>
          <p className="text-sm text-fg2">No card needed for Free. Change or cancel a paid plan at any time.</p>
        </div>
      </section>

    </div>
  );
}
