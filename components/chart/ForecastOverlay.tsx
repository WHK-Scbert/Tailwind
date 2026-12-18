"use client";
// Draws the Time Machine replays on the main chart, in the empty space to the right of the last
// bar: the 5–95 % and 25–75 % bands, sample paths and the median. Prices use the chart's own
// price axis; the horizontal axis is the rest of one trading session, squeezed into that space.
import { useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, Logical, SeriesType } from "lightweight-charts";

export interface Forecast {
  entry: number;
  stop: number;
  target: number;
  fan: { p5: number; p25: number; p50: number; p75: number; p95: number }[];
  paths: number[][];
  fromLabel: string;
  toLabel: string;
}

interface Shape {
  w: number;
  h: number;
  x0: number;
  outer: string;
  inner: string;
  median: string;
  paths: string[];
  endY: number;
}

/** Share of the view left empty right of the last bar for the replays. */
const SPACE_SHARE = 0.4;
/** How many recent bars stay in view while the replays are shown. */
const RECENT_BARS = 20;

export function ForecastOverlay({ chart, series, lastIndex, forecast }: { chart: IChartApi | null; series: ISeriesApi<SeriesType> | null; lastIndex: number; forecast: Forecast | null }) {
  const [shape, setShape] = useState<Shape | null>(null);
  const sig = useRef("");

  // While the replays are shown: zoom to the last few bars so a day's range is visible, keep
  // empty space on the right for the fan, and widen the price axis to fit it. All undone after.
  useEffect(() => {
    if (!chart || !series || !forecast || forecast.fan.length === 0) return;
    const ts = chart.timeScale();
    const savedRange = ts.getVisibleLogicalRange();
    const savedOffset = ts.options().rightOffset;
    const n = lastIndex + 1;
    const bars = Math.max(1, Math.min(n, RECENT_BARS));
    const offset = Math.max(8, Math.round((bars * SPACE_SHARE) / (1 - SPACE_SHARE)));
    ts.applyOptions({ rightOffset: offset });
    ts.setVisibleLogicalRange({ from: (n - bars - 0.5) as Logical, to: (n - 1 + offset) as Logical });
    // The price axis frames the plan and the replays (a day's range is small next to months of
    // daily bars), so the fan is readable. Older bars outside that range run off the edge.
    const lo = Math.min(forecast.stop, forecast.target, ...forecast.fan.map((f) => f.p5));
    const hi = Math.max(forecast.stop, forecast.target, ...forecast.fan.map((f) => f.p95));
    const pad = (hi - lo) * 0.25 || forecast.entry * 0.01;
    // Set the main price axis directly: autoscale would also fit every overlay study (moving
    // averages and so on), which can sit far from today's price.
    const scale = series.priceScale();
    const frameIt = () => scale.setVisibleRange({ from: lo - pad, to: hi + pad });
    frameIt();
    // The range set before the new view has settled can be overwritten; set it again next frame.
    const raf = requestAnimationFrame(frameIt);
    return () => {
      cancelAnimationFrame(raf);
      try {
        scale.setAutoScale(true);
      } catch {
        // The series was replaced (new timeframe or chart type); nothing to undo on it.
      }
      ts.applyOptions({ rightOffset: savedOffset });
      if (savedRange) ts.setVisibleLogicalRange(savedRange);
    };
  }, [chart, series, lastIndex, forecast]);

  // Follow the chart: redraw whenever scrolling, zooming or resizing moves the coordinates.
  useEffect(() => {
    if (!chart || !series || !forecast || forecast.fan.length === 0) {
      setShape(null);
      sig.current = "";
      return;
    }
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const ts = chart.timeScale();
      const x0 = ts.logicalToCoordinate(lastIndex as Logical);
      const w = ts.width();
      const h = chart.panes()[0]?.getHeight() ?? 0;
      const yEntry = series.priceToCoordinate(forecast.entry);
      const yRef = series.priceToCoordinate(forecast.entry * 1.01);
      const key = `${x0}|${w}|${h}|${yEntry}|${yRef}`;
      if (key === sig.current) return;
      sig.current = key;
      if (x0 === null || yEntry === null || w - x0 < 40 || h <= 0) return setShape(null);
      const n = forecast.fan.length;
      const x = (i: number) => x0 + ((w - x0 - 6) * (i + 1)) / n;
      const y = (v: number) => series.priceToCoordinate(v) ?? yEntry;
      const start = `M${x0.toFixed(1)},${yEntry.toFixed(1)}`;
      const line = (vals: number[]) => start + vals.map((v, i) => ` L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
      const band = (lo: "p5" | "p25", hi: "p95" | "p75") =>
        line(forecast.fan.map((f) => f[hi])) +
        forecast.fan
          .map((f, i) => ({ f, i }))
          .reverse()
          .map(({ f, i }) => ` L${x(i).toFixed(1)},${y(f[lo]).toFixed(1)}`)
          .join("") +
        " Z";
      setShape({
        w,
        h,
        x0,
        outer: band("p5", "p95"),
        inner: band("p25", "p75"),
        median: line(forecast.fan.map((f) => f.p50)),
        paths: forecast.paths.slice(0, 24).map(line),
        endY: y(forecast.fan[n - 1].p50),
      });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [chart, series, lastIndex, forecast]);

  if (!shape || !forecast) return null;
  return (
    <svg className="pointer-events-none absolute left-0 top-0 z-[2]" width={shape.w} height={shape.h} aria-label={`Time Machine replays from ${forecast.fromLabel} to ${forecast.toLabel}`} role="img">
      <line x1={shape.x0} x2={shape.x0} y1={0} y2={shape.h} stroke="var(--text-3)" strokeDasharray="3 4" opacity="0.6" />
      <path d={shape.outer} fill="var(--accent)" opacity="0.12" />
      <path d={shape.inner} fill="var(--accent)" opacity="0.2" />
      {shape.paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--text-2)" strokeWidth="0.7" opacity="0.35" />
      ))}
      <path d={shape.median} fill="none" stroke="var(--accent)" strokeWidth="1.8" />
      <circle cx={shape.w - 6} cy={shape.endY} r="2.5" fill="var(--accent)" />
      <text x={shape.x0 + 6} y={shape.h - 8} fill="var(--text-2)" fontSize="10" fontFamily="var(--font-mono, ui-monospace)">
        Time Machine · {forecast.fromLabel} → {forecast.toLabel}
      </text>
    </svg>
  );
}
