"use client";

import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { useJson } from "@/lib/client";
import { fmtPct } from "@/lib/format";
import { sma } from "@/lib/indicators";
import { CHART_RANGES, type Candle, type ChartRange } from "@/lib/types";
import { Card, tone } from "./ui";

const UP = "#2ebd85";
const DOWN = "#f6465d";

export function PriceChart({ symbol }: { symbol: string }) {
  const [range, setRange] = useState<ChartRange>("1Y");
  const { data, error, loading } = useJson<{ candles: Candle[] }>(
    `/api/stock/${encodeURIComponent(symbol)}/chart?range=${range}`,
  );
  const candles = data?.candles;
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current || !candles?.length) return;
    const intraday = range === "1D" || range === "5D";
    const chart = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8a93a6",
        fontFamily: "inherit",
        attributionLogo: true,
      },
      grid: { vertLines: { color: "#1a212d" }, horzLines: { color: "#1a212d" } },
      rightPriceScale: { borderColor: "#222a38" },
      timeScale: { borderColor: "#222a38", timeVisible: intraday, secondsVisible: false },
      crosshair: { mode: 0 },
    });
    const t = (c: Candle) => c.time as UTCTimestamp;
    const rising = candles[candles.length - 1].close >= candles[0].close;

    if (intraday) {
      const color = rising ? UP : DOWN;
      chart
        .addSeries(AreaSeries, { lineColor: color, topColor: `${color}55`, bottomColor: `${color}05`, lineWidth: 2 })
        .setData(candles.map((c) => ({ time: t(c), value: c.close })));
    } else {
      chart
        .addSeries(CandlestickSeries, {
          upColor: UP,
          downColor: DOWN,
          borderUpColor: UP,
          borderDownColor: DOWN,
          wickUpColor: UP,
          wickDownColor: DOWN,
        })
        .setData(candles.map((c) => ({ time: t(c), open: c.open, high: c.high, low: c.low, close: c.close })));
      const closes = candles.map((c) => c.close);
      for (const [period, color] of [
        [20, "#6ea8fe"],
        [50, "#e8b34b"],
      ] as const) {
        const values = sma(closes, period);
        const points = candles.flatMap((c, i) => (values[i] == null ? [] : [{ time: t(c), value: values[i]! }]));
        if (points.length > 1) {
          chart
            .addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
            .setData(points);
        }
      }
    }

    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(candles.map((c) => ({ time: t(c), value: c.volume, color: c.close >= c.open ? `${UP}55` : `${DOWN}55` })));

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles, range]);

  const periodReturn = candles?.length ? candles[candles.length - 1].close / candles[0].open - 1 : null;

  return (
    <Card
      title={
        <span className="flex items-center gap-3">
          Price
          {periodReturn != null && <span className={`tnum text-xs font-medium ${tone(periodReturn)}`}>{fmtPct(periodReturn, 2, true)} over {range}</span>}
        </span>
      }
      action={
        <div className="flex gap-0.5" role="tablist" aria-label="Chart range">
          {CHART_RANGES.map((r) => (
            <button
              key={r}
              role="tab"
              aria-selected={r === range}
              onClick={() => setRange(r)}
              className={`rounded px-2 py-1 text-xs font-medium ${r === range ? "bg-accent/15 text-accent" : "text-muted hover:text-fg"}`}
            >
              {r}
            </button>
          ))}
        </div>
      }
    >
      <div className="relative h-[380px] p-2">
        <div ref={el} className="h-full w-full" />
        {(loading || error || candles?.length === 0) && (
          <div className="absolute inset-0 flex items-center justify-center bg-panel text-sm text-muted">
            {error ?? (loading ? "Loading chart…" : "No price history for this range.")}
          </div>
        )}
      </div>
      {range !== "1D" && range !== "5D" && (
        <div className="flex gap-4 border-t border-line px-4 py-2 text-xs text-muted">
          <span><span className="mr-1.5 inline-block h-0.5 w-3 bg-accent align-middle" />SMA 20</span>
          <span><span className="mr-1.5 inline-block h-0.5 w-3 bg-warn align-middle" />SMA 50</span>
        </div>
      )}
    </Card>
  );
}
