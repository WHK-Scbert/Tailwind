"use client";

import { useState } from "react";
import { useJson, useWatchlist } from "@/lib/client";
import { fmtCompact, fmtNum, fmtPct, fmtPrice, timeAgo } from "@/lib/format";
import type { StockSnapshot, TechnicalSignal } from "@/lib/types";
import { AiReport } from "./AiReport";
import { Chat } from "./Chat";
import { PriceChart } from "./PriceChart";
import { Card, Change, DemoBadge, Skeleton, Stat, tone } from "./ui";

export function StockView({ symbol }: { symbol: string }) {
  const { data, error } = useJson<StockSnapshot>(`/api/stock/${encodeURIComponent(symbol)}`);
  const [report, setReport] = useState("");
  const watchlist = useWatchlist();

  if (error) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-line bg-panel p-6 text-center">
        <h1 className="text-lg font-semibold">Couldn&apos;t load {symbol}</h1>
        <p className="mt-2 text-sm text-muted">{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-20" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-[440px] lg:col-span-2" />
          <Skeleton className="h-[440px]" />
        </div>
      </div>
    );
  }

  const { quote: q, fundamentals: f, analyst: a, profile: p, technicals: t } = data;
  const cur = q.currency;
  const watched = watchlist.symbols.includes(symbol);
  const hasFundamentals = Object.values(f).some((v) => v != null);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="font-mono font-semibold text-fg">{q.symbol}</span>
            {q.exchange && <span>· {q.exchange}</span>}
            {p.sector && <span>· {p.sector}</span>}
            {data.source === "demo" && <DemoBadge />}
          </div>
          <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight">{q.name}</h1>
          <div className="mt-2 flex flex-wrap items-baseline gap-3">
            <span className="tnum text-4xl font-semibold tracking-tight">{fmtPrice(q.price, cur)}</span>
            <Change change={q.change} pct={q.changePct} className="text-lg font-medium" />
            {q.marketState && q.marketState !== "REGULAR" && <span className="text-xs text-muted">Market {q.marketState.toLowerCase().replace("_", "-")}</span>}
          </div>
        </div>
        <button
          onClick={() => watchlist.toggle(symbol)}
          aria-pressed={watched}
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${watched ? "border-warn/50 bg-warn/10 text-warn" : "border-line text-muted hover:text-fg"}`}
        >
          {watched ? "★ In watchlist" : "☆ Add to watchlist"}
        </button>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <PriceChart symbol={symbol} />
          <AiReport symbol={symbol} onReport={setReport} />

          <Card title="Key statistics">
            <dl className="grid gap-x-8 px-4 py-2 sm:grid-cols-2 lg:grid-cols-3">
              <Stat label="Open" value={fmtPrice(q.open)} />
              <Stat label="Previous close" value={fmtPrice(q.previousClose)} />
              <Stat label="Day range" value={`${fmtPrice(q.dayLow)} – ${fmtPrice(q.dayHigh)}`} />
              <Stat label="52-week range" value={`${fmtPrice(q.fiftyTwoWeekLow)} – ${fmtPrice(q.fiftyTwoWeekHigh)}`} />
              <Stat label="Volume" value={fmtCompact(q.volume)} />
              <Stat label="Avg volume (3M)" value={fmtCompact(q.avgVolume)} />
              <Stat label="Market cap" value={fmtCompact(q.marketCap)} />
              <Stat label="Beta" value={fmtNum(f.beta)} />
              <Stat label="Dividend yield" value={fmtPct(f.dividendYield)} />
            </dl>
          </Card>

          {hasFundamentals && (
            <Card title="Fundamentals">
              <div className="grid gap-x-8 gap-y-4 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
                <Group title="Valuation">
                  <Stat label="P/E (trailing)" value={fmtNum(f.trailingPE)} />
                  <Stat label="P/E (forward)" value={fmtNum(f.forwardPE)} />
                  <Stat label="PEG" value={fmtNum(f.pegRatio)} />
                  <Stat label="Price / sales" value={fmtNum(f.priceToSales)} />
                  <Stat label="Price / book" value={fmtNum(f.priceToBook)} />
                  <Stat label="EV / EBITDA" value={fmtNum(f.evToEbitda)} />
                </Group>
                <Group title="Growth & profitability">
                  <Stat label="Revenue (TTM)" value={fmtCompact(f.revenue)} />
                  <Stat label="Revenue growth" value={fmtPct(f.revenueGrowth, 1, true)} valueClass={tone(f.revenueGrowth)} />
                  <Stat label="Earnings growth" value={fmtPct(f.earningsGrowth, 1, true)} valueClass={tone(f.earningsGrowth)} />
                  <Stat label="Gross margin" value={fmtPct(f.grossMargin, 1)} />
                  <Stat label="Operating margin" value={fmtPct(f.operatingMargin, 1)} />
                  <Stat label="Net margin" value={fmtPct(f.profitMargin, 1)} />
                </Group>
                <Group title="Balance sheet & returns">
                  <Stat label="Cash" value={fmtCompact(f.totalCash)} />
                  <Stat label="Debt" value={fmtCompact(f.totalDebt)} />
                  <Stat label="Debt / equity" value={f.debtToEquity != null ? `${fmtNum(f.debtToEquity / 100)}x` : "—"} />
                  <Stat label="Free cash flow" value={fmtCompact(f.freeCashflow)} />
                  <Stat label="Return on equity" value={fmtPct(f.returnOnEquity, 1)} />
                  <Stat label="EPS (TTM)" value={fmtNum(f.eps)} />
                </Group>
              </div>
            </Card>
          )}

          {p.summary && (
            <Card title="About">
              <div className="px-4 py-3 text-sm leading-relaxed text-muted">
                <p className="line-clamp-6">{p.summary}</p>
                <p className="mt-2 flex flex-wrap gap-x-4 text-xs">
                  {p.industry && <span>{p.industry}</span>}
                  {p.country && <span>{p.country}</span>}
                  {p.employees != null && <span>{p.employees.toLocaleString("en-US")} employees</span>}
                  {p.website && (
                    <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                      {p.website.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                  )}
                </p>
              </div>
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Chat symbol={symbol} report={report} />

          {t && (
            <Card title="Technicals" action={<Gauge signals={t.signals} />}>
              <ul className="divide-y divide-line">
                {t.signals.map((s) => (
                  <li key={s.label} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                    <StanceDot stance={s.stance} />
                    <div className="min-w-0">
                      <div className="font-medium">{s.label}</div>
                      <div className="text-xs text-muted">{s.detail}</div>
                    </div>
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-2 gap-x-6 border-t border-line px-4 py-2">
                <Stat label="SMA 50" value={fmtPrice(t.sma50)} />
                <Stat label="SMA 200" value={fmtPrice(t.sma200)} />
                <Stat label="ATR (14)" value={fmtNum(t.atr14)} />
                <Stat label="Volatility (30d)" value={fmtPct(t.volatility30d, 1)} />
                <Stat label="1M return" value={fmtPct(t.return1m, 1, true)} valueClass={tone(t.return1m)} />
                <Stat label="3M return" value={fmtPct(t.return3m, 1, true)} valueClass={tone(t.return3m)} />
                <Stat label="1Y return" value={fmtPct(t.return1y, 1, true)} valueClass={tone(t.return1y)} />
                <Stat label="From 52w high" value={fmtPct(t.drawdownFromHigh, 1)} valueClass={tone(t.drawdownFromHigh)} />
              </dl>
            </Card>
          )}

          {a.targetMean != null && (
            <Card title="Analyst consensus">
              <div className="px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-semibold capitalize">{a.recommendation?.replace("_", " ") ?? "—"}</span>
                  <span className="text-xs text-muted">{a.analystCount ?? "—"} analysts</span>
                </div>
                {a.breakdown && <Breakdown b={a.breakdown} />}
                <dl className="mt-2">
                  <Stat
                    label="Mean target"
                    value={
                      <>
                        {fmtPrice(a.targetMean, cur)}{" "}
                        {q.price ? <span className={tone(a.targetMean / q.price - 1)}>({fmtPct(a.targetMean / q.price - 1, 1, true)})</span> : null}
                      </>
                    }
                  />
                  <Stat label="Target range" value={`${fmtPrice(a.targetLow)} – ${fmtPrice(a.targetHigh)}`} />
                </dl>
              </div>
            </Card>
          )}

          {data.earnings.quarters.length > 0 && (
            <Card title="Earnings (EPS)" action={data.earnings.nextDate && <span className="text-xs text-muted">Next: {new Date(data.earnings.nextDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>}>
              <table className="tnum w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="px-4 py-2 font-medium">Quarter</th>
                    <th className="py-2 text-right font-medium">Estimate</th>
                    <th className="py-2 text-right font-medium">Actual</th>
                    <th className="px-4 py-2 text-right font-medium">Surprise</th>
                  </tr>
                </thead>
                <tbody>
                  {data.earnings.quarters.map((e) => {
                    const surprise = e.actual != null && e.estimate ? e.actual / e.estimate - 1 : null;
                    return (
                      <tr key={e.period} className="border-t border-line">
                        <td className="px-4 py-2">{e.period}</td>
                        <td className="py-2 text-right">{fmtNum(e.estimate)}</td>
                        <td className="py-2 text-right">{fmtNum(e.actual)}</td>
                        <td className={`px-4 py-2 text-right ${tone(surprise)}`}>{fmtPct(surprise, 1, true)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}

          {data.news.length > 0 && (
            <Card title="News">
              <ul className="divide-y divide-line">
                {data.news.map((n) => (
                  <li key={n.link + n.title}>
                    <a href={n.link} target="_blank" rel="noopener noreferrer" className="block px-4 py-2.5 hover:bg-panel-2">
                      <div className="text-sm leading-snug">{n.title}</div>
                      <div className="mt-1 text-xs text-muted">
                        {[n.publisher, timeAgo(n.publishedAt)].filter(Boolean).join(" · ")}
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</h3>
      <dl>{children}</dl>
    </div>
  );
}

const STANCE_COLOR = { bullish: "bg-up", bearish: "bg-down", neutral: "bg-muted" } as const;

function StanceDot({ stance }: { stance: TechnicalSignal["stance"] }) {
  return <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${STANCE_COLOR[stance]}`} title={stance} />;
}

function Gauge({ signals }: { signals: TechnicalSignal[] }) {
  const bull = signals.filter((s) => s.stance === "bullish").length;
  const bear = signals.filter((s) => s.stance === "bearish").length;
  const label = bull > bear ? "Leaning bullish" : bear > bull ? "Leaning bearish" : "Mixed";
  const color = bull > bear ? "text-up" : bear > bull ? "text-down" : "text-muted";
  return (
    <span className={`text-xs font-medium ${color}`}>
      {label} · {bull}↑ {bear}↓
    </span>
  );
}

function Breakdown({ b }: { b: NonNullable<StockSnapshot["analyst"]["breakdown"]> }) {
  const parts = [
    { n: b.strongBuy + b.buy, label: "Buy", color: "bg-up" },
    { n: b.hold, label: "Hold", color: "bg-muted" },
    { n: b.sell + b.strongSell, label: "Sell", color: "bg-down" },
  ];
  const total = parts.reduce((a, x) => a + x.n, 0);
  if (!total) return null;
  return (
    <div className="mt-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {parts.map((x) => x.n > 0 && <div key={x.label} className={x.color} style={{ width: `${(x.n / total) * 100}%` }} />)}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted">
        {parts.map((x) => (
          <span key={x.label}>
            {x.label} {x.n}
          </span>
        ))}
      </div>
    </div>
  );
}
