"use client";
// Candlestick chart with volume, SMA/Bollinger overlays, RSI and MACD panes, earnings markers (spec 3.2).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import { api, ErrorState, Skeleton, EmptyState, type ApiErr } from "./States";

const RANGES = ["1M", "3M", "6M", "1Y", "5Y"] as const;
type Range = (typeof RANGES)[number];

interface CandleData {
  candles: { date: string; open: number; high: number; low: number; close: number; volume: number }[];
  indicators: Record<"sma20" | "sma50" | "sma200" | "bbUpper" | "bbLower" | "rsi" | "macd" | "signal" | "hist", (number | null)[]>;
  earningsDates: string[];
}

const css = (v: string) => (typeof window === "undefined" ? "#888" : getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888");

export function PriceChart({ ticker }: { ticker: string }) {
  const [range, setRange] = useState<Range>("6M");
  const [overlays, setOverlays] = useState({ sma20: true, sma50: true, sma200: false, bb: false });
  const [data, setData] = useState<CandleData | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [loading, setLoading] = useState(true);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    const r = await api<CandleData>(`/api/stocks/${encodeURIComponent(ticker)}/candles?range=${range}`);
    setLoading(false);
    if (r.ok) setData(r.data);
    else setErr(r.err);
  }, [ticker, range]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!box.current || !data || data.candles.length === 0) return;
    const chart: IChartApi = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: css("--text-2"), fontFamily: "JetBrains Mono Variable, monospace", panes: { separatorColor: css("--border") } },
      grid: { vertLines: { color: css("--border") + "99" }, horzLines: { color: css("--border") + "99" } },
      rightPriceScale: { borderColor: css("--border") },
      timeScale: { borderColor: css("--border") },
    });
    const t = (d: string) => d as Time;
    const up = css("--pos-mid");
    const down = css("--neg-mid");
    const candles = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
    candles.setData(data.candles.map((c) => ({ time: t(c.date), open: c.open, high: c.high, low: c.low, close: c.close })));
    const vol = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    vol.setData(data.candles.map((c) => ({ time: t(c.date), value: c.volume, color: (c.close >= c.open ? up : down) + "66" })));

    const line = (vals: (number | null)[], color: string, pane = 0, width: 1 | 2 = 1) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      s.setData(data.candles.flatMap((c, i) => (vals[i] === null || vals[i] === undefined ? [] : [{ time: t(c.date), value: vals[i] as number }])));
      return s;
    };
    if (overlays.sma20) line(data.indicators.sma20, "#8EA2FF");
    if (overlays.sma50) line(data.indicators.sma50, "#FBBF24");
    if (overlays.sma200) line(data.indicators.sma200, "#5EEAD4");
    if (overlays.bb) {
      line(data.indicators.bbUpper, "#64748B");
      line(data.indicators.bbLower, "#64748B");
    }
    // RSI pane
    const rsi = line(data.indicators.rsi, "#EEF2F7", 1);
    rsi.createPriceLine({ price: 70, color: down, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" });
    rsi.createPriceLine({ price: 30, color: up, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "" });
    // MACD pane
    const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, 2);
    hist.setData(
      data.candles.flatMap((c, i) => {
        const v = data.indicators.hist[i];
        return v === null || v === undefined ? [] : [{ time: t(c.date), value: v, color: v >= 0 ? up + "99" : down + "99" }];
      }),
    );
    line(data.indicators.macd, "#8EA2FF", 2);
    line(data.indicators.signal, "#FBBF24", 2);
    const panes = chart.panes();
    panes[0]?.setStretchFactor(3);
    panes[1]?.setStretchFactor(1);
    panes[2]?.setStretchFactor(1);
    // Earnings dates on the time axis
    const first = data.candles[0].date;
    const last = data.candles[data.candles.length - 1].date;
    const dates = new Set(data.candles.map((c) => c.date));
    const marks = data.earningsDates
      .filter((d) => d >= first && d <= last)
      .map((d) => {
        // Snap to the next trading day present in the data.
        const hit = dates.has(d) ? d : data.candles.find((c) => c.date >= d)?.date;
        return hit ? { time: t(hit), position: "belowBar" as const, shape: "square" as const, color: "#8EA2FF", text: "E" } : null;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);
    createSeriesMarkers(candles, marks);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, overlays]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Range" className="seg">
          {RANGES.map((r) => (
            <button key={r} className="num" aria-pressed={range === r} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
        <fieldset className="flex flex-wrap gap-2 text-xs">
          <legend className="sr-only">Overlays</legend>
          {(
            [
              ["sma20", "SMA 20", "#8EA2FF"],
              ["sma50", "SMA 50", "#FBBF24"],
              ["sma200", "SMA 200", "#5EEAD4"],
              ["bb", "Bollinger", "#64748B"],
            ] as const
          ).map(([k, label, color]) => (
            <label
              key={k}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
              style={{ borderColor: overlays[k] ? "var(--hairline-strong)" : "var(--hairline)", background: overlays[k] ? "rgba(255,255,255,0.08)" : "transparent", color: overlays[k] ? "var(--text)" : "var(--text-2)" }}
            >
              <input type="checkbox" className="sr-only" checked={overlays[k]} onChange={(e) => setOverlays((o) => ({ ...o, [k]: e.target.checked }))} />
              <span className="inline-block h-0.5 w-3.5 rounded-full" style={{ background: color, opacity: overlays[k] ? 1 : 0.4 }} aria-hidden />
              {label}
            </label>
          ))}
        </fieldset>
      </div>
      {err ? (
        <ErrorState err={err} onRetry={load} />
      ) : loading && !data ? (
        <Skeleton lines={6} />
      ) : data && data.candles.length === 0 ? (
        <EmptyState title="No price history stored yet">Candles load when the stock is added and after each market close.</EmptyState>
      ) : (
        <>
          <div className="card overflow-hidden p-2">
            <div ref={box} className="h-[600px] w-full" role="img" aria-label={`${ticker} candlestick chart, ${range}, with volume, RSI and MACD panes`} />
          </div>
          <p className="mt-2 text-xs text-fg3">Panes: price and volume, RSI (14) with 30 and 70 lines, MACD (12, 26, 9). E marks an earnings report date.</p>
        </>
      )}
    </div>
  );
}
