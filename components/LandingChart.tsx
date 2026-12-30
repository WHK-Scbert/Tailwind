"use client";
// The front page's chart: a live, zoomable price chart of a few stocks, with a market list beside it.
// It draws only what the server handed over. The full workspace (drawing tools, every indicator,
// backtests) is behind sign-in, and the buttons here say so.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AreaSeries, CandlestickSeries, ColorType, createChart, CrosshairMode, HistogramSeries, LineSeries, type IChartApi, type Time } from "lightweight-charts";
import type { LandingBar, LandingSymbol } from "@/lib/landing";
import { useTheme } from "./ThemeToggle";

const RANGES = [
  ["1M", 22],
  ["3M", 64],
  ["6M", 127],
  ["1Y", 253],
  ["All", 0],
] as const;
type RangeLabel = (typeof RANGES)[number][0];
type Kind = "area" | "candles";

const css = (name: string, fallback: string) => (typeof window === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;
const compact = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
const tone = (n: number) => (n > 0 ? "var(--pos-mid)" : n < 0 ? "var(--neg-mid)" : "var(--text-2)");

function sma(bars: LandingBar[], length: number) {
  const out: { time: Time; value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i][4];
    if (i >= length) sum -= bars[i - length][4];
    if (i >= length - 1) out.push({ time: bars[i][0] as Time, value: sum / length });
  }
  return out;
}

/** Last close against the one before it. */
function change(bars: LandingBar[]) {
  const last = bars[bars.length - 1]?.[4] ?? 0;
  const prev = bars[bars.length - 2]?.[4] ?? last;
  return { last, diff: last - prev, pct: prev ? ((last - prev) / prev) * 100 : 0 };
}

function Spark({ bars }: { bars: LandingBar[] }) {
  const closes = bars.slice(-30).map((b) => b[4]);
  if (closes.length < 2) return null;
  const min = Math.min(...closes);
  const span = Math.max(...closes) - min || 1;
  const points = closes.map((c, i) => `${((i / (closes.length - 1)) * 56).toFixed(1)},${(18 - ((c - min) / span) * 16).toFixed(1)}`).join(" ");
  return (
    <svg width="56" height="20" viewBox="0 0 56 20" aria-hidden className="shrink-0">
      <polyline points={points} fill="none" stroke={tone(closes[closes.length - 1] - closes[0])} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * `list: false` draws one stock without the market list (the public stock page).
 * `cta` replaces the footer's sign-up button and line.
 */
export function LandingChart({ symbols, list = true, cta }: { symbols: LandingSymbol[]; list?: boolean; cta?: { href: string; label: string; note: string } }) {
  const [ticker, setTicker] = useState(symbols[0].ticker);
  const [range, setRange] = useState<RangeLabel>("6M");
  const [kind, setKind] = useState<Kind>("area");
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const theme = useTheme();

  const symbol = symbols.find((s) => s.ticker === ticker) ?? symbols[0];
  const bars = symbol.bars;
  const now = useMemo(() => change(bars), [bars]);
  const shown = bars[hover ?? bars.length - 1] ?? bars[bars.length - 1];
  const barsRef = useRef(bars);
  barsRef.current = bars;

  // Build the chart again when the symbol, the chart type or the theme changes: it is small and quick.
  useEffect(() => {
    if (!box.current) return;
    const border = css("--border", "#d3dae5");
    const up = css("--pos-mid", "#059669");
    const down = css("--neg-mid", "#e11d48");
    const chart = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: css("--surface", "#ffffff") },
        textColor: css("--text-2", "#4b5768"),
        fontFamily: "JetBrains Mono Variable, ui-monospace, monospace",
        fontSize: 11,
        // The attribution is shown as text under the chart instead of the logo.
        attributionLogo: false,
      },
      grid: { vertLines: { color: border + "55" }, horzLines: { color: border + "55" } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: border, scaleMargins: { top: 0.08, bottom: 0.24 } },
      timeScale: { borderColor: border, rightOffset: 4, minBarSpacing: 0.5 },
    });
    chartRef.current = chart;

    if (kind === "candles") {
      chart
        .addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false })
        .setData(bars.map((b) => ({ time: b[0] as Time, open: b[1], high: b[2], low: b[3], close: b[4] })));
    } else {
      const first = bars[Math.max(0, bars.length - 127)]?.[4] ?? 0;
      const line = (bars[bars.length - 1]?.[4] ?? 0) >= first ? up : down;
      chart.addSeries(AreaSeries, { lineColor: line, topColor: line + "55", bottomColor: line + "05", lineWidth: 2 }).setData(bars.map((b) => ({ time: b[0] as Time, value: b[4] })));
    }
    const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
    if (kind === "candles") {
      chart.addSeries(LineSeries, { ...quiet, color: "#d99a1c", lineWidth: 1 }).setData(sma(bars, 20));
      chart.addSeries(LineSeries, { ...quiet, color: "#8b6fe8", lineWidth: 1 }).setData(sma(bars, 50));
    }
    const volume = chart.addSeries(HistogramSeries, { ...quiet, priceScaleId: "volume", priceFormat: { type: "volume" } });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(bars.map((b) => ({ time: b[0] as Time, value: b[5], color: (b[4] >= b[1] ? up : down) + "66" })));

    chart.subscribeCrosshairMove((p) => {
      const n = barsRef.current.length;
      setHover(p.logical === undefined || p.point === undefined ? null : Math.min(n - 1, Math.max(0, Math.round(p.logical))));
    });
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, kind, theme]);

  // Show the chosen range, newest bar at the right.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const n = RANGES.find(([l]) => l === range)?.[1] ?? 0;
    if (n === 0 || n >= bars.length) chart.timeScale().fitContent();
    else chart.timeScale().setVisibleLogicalRange({ from: bars.length - n - 0.5, to: bars.length + 3 });
  }, [range, bars, kind, theme]);

  const pressed = (on: boolean) => (on ? { background: "var(--surface-raised)", color: "var(--text)" } : { color: "var(--text-2)" });

  return (
    <section className="term" aria-label="Price chart">
      <div className="term-bar">
        <p className="flex min-w-0 items-baseline gap-2">
          <span className="num text-base font-semibold">{symbol.ticker}</span>
          <span className="truncate text-sm text-fg2">{symbol.name}</span>
          {symbol.sample && <span className="term-tag">Sample data</span>}
        </p>
        <p className="num flex items-baseline gap-2 text-sm">
          <span className="text-lg font-semibold">{money(now.last)}</span>
          <span style={{ color: tone(now.diff) }}>
            {signed(now.diff)} ({pct(now.pct)})
          </span>
        </p>
        <div className="ml-auto flex items-center gap-1">
          <div role="group" aria-label="Range" className="flex">
            {RANGES.map(([label]) => (
              <button key={label} className="term-btn num" aria-pressed={range === label} style={pressed(range === label)} onClick={() => setRange(label)}>
                {label}
              </button>
            ))}
          </div>
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
          <div role="group" aria-label="Chart type" className="hidden sm:flex">
            {(["area", "candles"] as const).map((k) => (
              <button key={k} className="term-btn" aria-pressed={kind === k} style={pressed(kind === k)} onClick={() => setKind(k)}>
                {k === "candles" ? "Candles" : "Area"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="term-body" style={list ? undefined : { gridTemplateColumns: "minmax(0, 1fr)" }}>
        <div className="relative min-w-0">
          <p className="term-legend num" aria-hidden>
            <span>{shown[0]}</span>
            <span>
              O <b>{money(shown[1])}</b>
            </span>
            <span>
              H <b>{money(shown[2])}</b>
            </span>
            <span>
              L <b>{money(shown[3])}</b>
            </span>
            <span>
              C <b style={{ color: tone(shown[4] - shown[1]) }}>{money(shown[4])}</b>
            </span>
            <span className="hidden sm:inline">
              Vol <b>{compact(shown[5])}</b>
            </span>
            {kind === "candles" && (
              <>
                <span className="hidden md:inline" style={{ color: "#d99a1c" }}>
                  SMA 20
                </span>
                <span className="hidden md:inline" style={{ color: "#8b6fe8" }}>
                  SMA 50
                </span>
              </>
            )}
          </p>
          <div ref={box} className="term-chart" />
        </div>

        {list && (
        <aside className="term-list" aria-label="Markets">
          <p className="term-list-head">
            <span>Symbol</span>
            <span>Last</span>
            <span>Chg%</span>
          </p>
          <ul>
            {symbols.map((s) => {
              const c = change(s.bars);
              const on = s.ticker === symbol.ticker;
              return (
                <li key={s.ticker}>
                  <button className="term-row" aria-pressed={on} onClick={() => setTicker(s.ticker)} title={`Show ${s.ticker} on the chart`}>
                    <span className="min-w-0 text-left">
                      <span className="num block text-[13px] font-semibold">{s.ticker}</span>
                      <span className="block truncate text-[11px] text-fg2">{s.name}</span>
                    </span>
                    <Spark bars={s.bars} />
                    <span className="num text-right text-[13px]">{money(c.last)}</span>
                    <span className="num w-14 text-right text-[12px]" style={{ color: tone(c.pct) }}>
                      {pct(c.pct)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="term-list-foot">
            Daily bars, updated when the data refreshes.{" "}
            <Link href="/signup" className="underline">
              Sign up
            </Link>{" "}
            to chart any stock.
          </p>
        </aside>
        )}
      </div>

      <div className="term-foot">
        <p className="min-w-0 text-sm text-fg2">{cta?.note ?? "Drag to pan, scroll to zoom. The full chart adds 70 drawing tools, indicators, backtests and AI analysis."}</p>
        <Link href={cta?.href ?? "/signup"} className="btn btn-primary shrink-0 whitespace-nowrap">
          {cta?.label ?? "Open the full chart"}
        </Link>
      </div>
      <p className="term-credit">
        Charts by{" "}
        <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer" className="underline">
          TradingView Lightweight Charts™
        </a>
      </p>
    </section>
  );
}
