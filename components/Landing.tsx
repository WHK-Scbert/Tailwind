// The public front page, shown to visitors who are not signed in. The chart and the headlines come from
// the database (lib/landing.ts): no provider or Claude calls. Every product specimen further down is a
// drawing with invented companies and numbers, and says so.
import Link from "next/link";
import type { LandingData, LandingNews } from "@/lib/landing";
import { PUBLIC_PLANS } from "@/lib/plans";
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
    <section aria-labelledby="news-h" className="pt-20">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 pb-5">
        <h2 id="news-h" className="display text-2xl sm:text-3xl">
          Latest headlines
        </h2>
        <p className="text-sm text-fg2">On the stocks charted above, from the publishers named.</p>
      </div>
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
    </section>
  );
}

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

  return (
    <div className="landing">
      <section className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5 pb-6 pt-2 sm:pt-6">
        <div>
          <h1 className="display max-w-3xl text-[2rem] leading-[1.05] sm:text-5xl">Chart any stock. Then see what is moving it.</h1>
          <p className="mt-3 max-w-2xl text-fg2 sm:text-lg">A full charting workspace, free to use, with research that explains the move.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/signup" className="btn btn-primary !px-5 !py-2.5">
            Create a free account
          </Link>
          <Link href="/login" className="btn !px-5 !py-2.5" style={{ color: "var(--text)" }}>
            Sign in
          </Link>
        </div>
      </section>

      <LandingChart symbols={data.symbols} />

      {data.news.length > 0 && <News items={data.news} now={now} />}

      <section aria-labelledby="why-h" className="pb-10 pt-24">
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

      <section aria-labelledby="plans-h" className="pt-24">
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
