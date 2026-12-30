"use client";
// Hosts the Lightweight Charts instance: builds the price series and study panes, attaches the
// drawing layer, and turns pointer input into drawings (place, select, move, reshape).
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  type IChartApi,
  type ISeriesApi,
  type Logical,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import type { MarketStructure } from "@/lib/chart/structure";
import { newId, placementOf, type StudyOutput } from "@/lib/chart/studies";
import { anchorFromPos, anchorPos, heikinAshi, indexOfDate } from "@/lib/chart/timeframe";
import { POINTS_NEEDED, type Anchor, type Candle, type Drawing, type DrawingType } from "@/lib/chart/types";
import { DrawingLayer, type Hit } from "./drawingLayer";
import { ForecastOverlay, type Forecast } from "./ForecastOverlay";
import { VolumeCandleSeries } from "./volumeCandles";
import { useTheme } from "@/components/ThemeToggle";

export const CHART_TYPES = ["candles", "hollow", "volume", "bars", "heikin", "line", "area"] as const;
export type ChartType = (typeof CHART_TYPES)[number];
export const CHART_TYPE_LABEL: Record<ChartType, string> = { candles: "Candles", hollow: "Hollow candles", volume: "Volume candles", bars: "Bars", heikin: "Heikin Ashi", line: "Line", area: "Area" };
export type ScaleMode = "normal" | "log" | "percent";

export interface ChartPaneHandle {
  /** Show the last `bars` bars, or everything when omitted. */
  show: (bars?: number) => void;
  screenshot: () => HTMLCanvasElement | null;
  visibleDates: () => { from: string; to: string } | null;
  /** Scroll and zoom so the bars from `from` to `to` sit in the middle with some room around them. */
  focusDates: (from: string, to: string) => void;
}

interface Props {
  candles: Candle[];
  /** Changes when the ticker or timeframe changes; the view resets to the latest bars. */
  seriesKey: string;
  chartType: ChartType;
  scale: ScaleMode;
  outputs: StudyOutput[];
  structure: MarketStructure | null;
  profileRows: number | null;
  earningsDates: string[];
  drawings: Drawing[];
  hideDrawings: boolean;
  tool: DrawingType | null;
  magnet: boolean;
  drawColor: string;
  /** The emoji the emoji tool stamps. */
  drawEmoji?: string;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Called once before a change that should be undoable. */
  onBeginEdit: () => void;
  onDrawingsChange: (next: Drawing[]) => void;
  onToolDone: () => void;
  onHover: (index: number | null) => void;
  /** Top offset in pixels of each pane, for placing the legends. */
  onLayout: (tops: number[]) => void;
  /** Time Machine replays to draw right of the last bar, or null. */
  forecast?: Forecast | null;
  /** Backtest trades to mark on the price bars, by date. */
  tradeMarkers?: { date: string; position: "above" | "below"; color: string; text: string; shape: "arrowUp" | "arrowDown" }[] | null;
}

const css = (v: string, fallback: string) => (typeof window === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(v).trim() || fallback);
/**
 * A bar's date as chart time. Daily bars use the business day; intraday bars ("YYYY-MM-DD HH:MM" on the
 * exchange's clock) become a timestamp that reads as that clock time, since the chart shows times in UTC.
 */
const t = (d: string): Time => (d.length > 10 ? ((Date.parse(`${d.replace(" ", "T")}:00Z`) / 1000) as Time) : (d as Time));

interface Drag {
  hit: Hit;
  /** Position on the bar axis where the drag began. */
  startPos: number;
  startPrice: number;
  original: Drawing;
  moved: boolean;
}

export const ChartPane = forwardRef<ChartPaneHandle, Props>(function ChartPane(props, ref) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const seriesList = useRef<ISeriesApi<SeriesType>[]>([]);
  const layerRef = useRef<DrawingLayer | null>(null);
  const lastKey = useRef<string>("");
  const latest = useRef(props);
  latest.current = props;
  /** The drawing being placed: `fixed` holds the anchors already clicked, the drawing adds the one under the pointer. */
  const pending = useRef<{ drawing: Drawing; fixed: Anchor[]; need: number; x: number; y: number; at: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const swallow = useRef(false);
  // The chart and main series as state too, so the replay overlay re-renders when they change.
  const [api, setApi] = useState<{ chart: IChartApi | null; main: ISeriesApi<SeriesType> | null }>({ chart: null, main: null });

  const reportLayout = () => {
    const chart = chartRef.current;
    if (!chart) return;
    const tops: number[] = [];
    let y = 0;
    for (const pane of chart.panes()) {
      tops.push(y);
      y += pane.getHeight() + 1;
    }
    latest.current.onLayout(tops);
  };

  useImperativeHandle(ref, () => ({
    show(bars) {
      const chart = chartRef.current;
      const n = latest.current.candles.length;
      if (!chart || n === 0) return;
      if (!bars || bars >= n) chart.timeScale().fitContent();
      else chart.timeScale().setVisibleLogicalRange({ from: (n - bars - 0.5) as Logical, to: (n + 4) as Logical });
    },
    screenshot: () => chartRef.current?.takeScreenshot(true) ?? null,
    visibleDates() {
      const r = chartRef.current?.timeScale().getVisibleLogicalRange();
      const c = latest.current.candles;
      if (!r || c.length === 0) return null;
      const clamp = (i: number) => Math.min(c.length - 1, Math.max(0, i));
      return { from: c[clamp(Math.ceil(r.from))].date, to: c[clamp(Math.floor(r.to))].date };
    },
    focusDates(from, to) {
      const chart = chartRef.current;
      const c = latest.current.candles;
      if (!chart || c.length === 0) return;
      const a = indexOfDate(c, from);
      const b = Math.max(a, indexOfDate(c, to));
      const pad = Math.max(12, Math.round((b - a) * 0.75));
      chart.timeScale().setVisibleLogicalRange({ from: (a - pad - 0.5) as Logical, to: (b + pad + 0.5) as Logical });
    },
  }));

  const theme = useTheme();

  // Create the chart once.
  useEffect(() => {
    if (!box.current) return;
    const border = css("--border", "#1f2733");
    const chart = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: css("--surface", "#0c1017") },
        textColor: css("--text-2", "#8f9bad"),
        fontFamily: "JetBrains Mono Variable, ui-monospace, monospace",
        fontSize: 11,
        panes: { separatorColor: border, separatorHoverColor: border + "aa", enableResize: true },
        // The attribution is shown as text under the chart instead of the logo.
        attributionLogo: false,
      },
      grid: { vertLines: { color: border + "40" }, horzLines: { color: border + "40" } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { labelBackgroundColor: "#334155" }, horzLine: { labelBackgroundColor: "#334155" } },
      rightPriceScale: { borderColor: border },
      timeScale: { borderColor: border, rightOffset: 6, minBarSpacing: 0.5 },
    });
    chartRef.current = chart;
    layerRef.current = new DrawingLayer();
    chart.subscribeCrosshairMove((param) => {
      const n = latest.current.candles.length;
      if (param.logical === undefined || param.point === undefined || n === 0) latest.current.onHover(null);
      else latest.current.onHover(Math.min(n - 1, Math.max(0, Math.round(param.logical))));
    });
    const ro = new ResizeObserver(() => requestAnimationFrame(reportLayout));
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      mainRef.current = null;
      seriesList.current = [];
      lastKey.current = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (Re)build every series when the data, chart type or studies change. The view is kept.
  const { candles, seriesKey, chartType, scale, outputs, earningsDates, tradeMarkers } = props;
  useEffect(() => {
    const chart = chartRef.current;
    const layer = layerRef.current;
    if (!chart || !layer) return;
    const keep = lastKey.current === seriesKey ? chart.timeScale().getVisibleLogicalRange() : null;
    if (mainRef.current) mainRef.current.detachPrimitive(layer);
    for (const s of seriesList.current) chart.removeSeries(s);
    seriesList.current = [];
    mainRef.current = null;
    if (candles.length === 0) return;

    const up = css("--pos-mid", "#34d399");
    const down = css("--neg-mid", "#fb7185");
    const accent = css("--accent", "#8ea2ff");
    const add = <T extends ISeriesApi<SeriesType>>(s: T) => {
      seriesList.current.push(s);
      return s;
    };
    const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
    const intraday = candles[0].date.length > 10;
    chart.applyOptions({ timeScale: { timeVisible: intraday, secondsVisible: false } });

    // Pre-market and after-hours bars sit on a shaded background. Added first, so it draws behind the price.
    if (candles.some((c) => c.session)) {
      const shade = add(chart.addSeries(HistogramSeries, { ...quiet, priceScaleId: "session", base: 0, priceFormat: { type: "price", precision: 0, minMove: 1 } }));
      const pre = css("--session-pre", "rgba(251, 191, 36, 0.08)");
      const post = css("--session-post", "rgba(142, 162, 255, 0.09)");
      shade.setData(candles.map((c) => (c.session ? { time: t(c.date), value: 1, color: c.session === "pre" ? pre : post } : { time: t(c.date) })));
      chart.priceScale("session").applyOptions({ visible: false, scaleMargins: { top: 0, bottom: 0 } });
    }

    let main: ISeriesApi<SeriesType>;
    const ohlc = (rows: Candle[]) => rows.map((c) => ({ time: t(c.date), open: c.open, high: c.high, low: c.low, close: c.close }));
    const closes = candles.map((c) => ({ time: t(c.date), value: c.close }));
    if (chartType === "line") {
      main = add(chart.addSeries(LineSeries, { color: accent, lineWidth: 2 }));
      main.setData(closes);
    } else if (chartType === "area") {
      main = add(chart.addSeries(AreaSeries, { lineColor: accent, topColor: accent + "55", bottomColor: accent + "05", lineWidth: 2 }));
      main.setData(closes);
    } else if (chartType === "volume") {
      main = add(chart.addCustomSeries(new VolumeCandleSeries(), { upColor: up, downColor: down }) as unknown as ISeriesApi<SeriesType>);
      main.setData(candles.map((c) => ({ time: t(c.date), open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })) as never);
    } else if (chartType === "bars") {
      main = add(chart.addSeries(BarSeries, { upColor: up, downColor: down }));
      main.setData(ohlc(candles));
    } else {
      const hollow = chartType === "hollow";
      main = add(chart.addSeries(CandlestickSeries, { upColor: hollow ? "rgba(0,0,0,0)" : up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: hollow, borderUpColor: up, borderDownColor: down }));
      main.setData(ohlc(chartType === "heikin" ? heikinAshi(candles) : candles));
    }
    mainRef.current = main;
    setApi({ chart, main });
    chart.priceScale("right").applyOptions({ mode: scale === "log" ? PriceScaleMode.Logarithmic : scale === "percent" ? PriceScaleMode.Percentage : PriceScaleMode.Normal });

    const points = (values: (number | null)[], colors?: (string | null)[]) =>
      candles.flatMap((c, i) => {
        const v = values[i];
        if (v === null || v === undefined || !Number.isFinite(v)) return [];
        const color = colors?.[i];
        return [color ? { time: t(c.date), value: v, color } : { time: t(c.date), value: v }];
      });

    let paneIndex = 0;
    for (const out of outputs) {
      if (out.study.hidden || out.plots.length === 0) continue;
      const isVolume = out.study.kind === "volume";
      const own = placementOf(out) === "pane";
      const pane = own ? ++paneIndex : 0;
      let first: ISeriesApi<SeriesType> | null = null;
      for (const plot of out.plots) {
        const scaleId = isVolume ? { priceScaleId: "vol" } : {};
        let s: ISeriesApi<SeriesType>;
        if (plot.style === "histogram") {
          s = add(chart.addSeries(HistogramSeries, { ...quiet, ...scaleId, color: plot.color, priceFormat: isVolume ? { type: "volume" } : { type: "price", precision: 2, minMove: 0.01 } }, pane));
        } else {
          s = add(chart.addSeries(LineSeries, { ...quiet, ...scaleId, color: plot.color, lineWidth: 1, lineStyle: plot.style === "dashed" ? LineStyle.Dashed : LineStyle.Solid, lastValueVisible: own, ...(plot.style === "dots" ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 } : {}) }, pane));
        }
        s.setData(points(plot.values, plot.colors));
        first ??= plot.style === "line" ? s : null;
        first ??= s;
      }
      if (isVolume) chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      for (const g of out.guides ?? []) first?.createPriceLine({ price: g, color: "#64748b", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
    }
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 4 : 1));

    // Studies that colour the price bars (CDC Action Zone) and mark signals on them.
    const shown = outputs.filter((o) => !o.study.hidden);
    const barColors = shown.find((o) => o.barColors)?.barColors;
    if (barColors && chartType !== "line" && chartType !== "area") {
      const rows = chartType === "heikin" ? heikinAshi(candles) : candles;
      const hollow = chartType === "hollow";
      main.setData(
        rows.map((c, i) => {
          const col = barColors[i];
          const base = { time: t(c.date), open: c.open, high: c.high, low: c.low, close: c.close };
          if (chartType === "volume") return { ...base, volume: c.volume, ...(col ? { fill: col } : {}) };
          if (!col) return base;
          if (chartType === "bars") return { ...base, color: col };
          return { ...base, color: hollow && c.close >= c.open ? "rgba(0,0,0,0)" : col, wickColor: col, borderColor: col };
        }),
      );
    }
    const studyMarks = shown
      .flatMap((o) => o.markers ?? [])
      .filter((m) => m.index >= 0 && m.index < candles.length)
      .map((m) => ({ time: t(candles[m.index].date), position: m.position === "above" ? ("aboveBar" as const) : ("belowBar" as const), shape: m.shape, color: m.color, text: m.text }));

    // Earnings report dates.
    const dates = new Set(candles.map((c) => c.date));
    const marks = earningsDates
      .filter((d) => d >= candles[0].date && d <= candles[candles.length - 1].date)
      .map((d) => (dates.has(d) ? d : candles[indexOfDate(candles, d)].date))
      .filter((d, i, a) => a.indexOf(d) === i)
      .sort()
      .map((d) => ({ time: t(d), position: "belowBar" as const, shape: "circle" as const, color: accent, text: "E" }));
    // Backtest trades: each date goes on the bar that contains it (weekly and monthly bars too).
    const tradeMarks = (tradeMarkers ?? [])
      .filter((m) => m.date >= candles[0].date)
      .map((m) => ({ time: t(candles[indexOfDate(candles, m.date)].date), position: m.position === "above" ? ("aboveBar" as const) : ("belowBar" as const), shape: m.shape, color: m.color, text: m.text }));
    createSeriesMarkers(main, [...marks, ...studyMarks, ...tradeMarks].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)));

    main.attachPrimitive(layer);
    layer.set({ candles });

    const n = candles.length;
    if (keep) chart.timeScale().setVisibleLogicalRange(keep);
    else chart.timeScale().setVisibleLogicalRange({ from: Math.max(-0.5, n - 160.5) as Logical, to: (n + 6) as Logical });
    lastKey.current = seriesKey;
    requestAnimationFrame(reportLayout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, seriesKey, chartType, scale, outputs, earningsDates, tradeMarkers, theme]);

  // Light or dark: repaint the chart's own background, text and grid. The series are redrawn by the effect above.
  useEffect(() => {
    const border = css("--border", "#1f2733");
    chartRef.current?.applyOptions({
      layout: { background: { type: ColorType.Solid, color: css("--surface", "#0c1017") }, textColor: css("--text-2", "#8f9bad"), panes: { separatorColor: border, separatorHoverColor: border + "aa" } },
      grid: { vertLines: { color: border + "40" }, horzLines: { color: border + "40" } },
      rightPriceScale: { borderColor: border },
      timeScale: { borderColor: border },
    });
  }, [theme]);

  // Keep the canvas layer in step with the props.
  const { drawings, hideDrawings, selectedId, structure, profileRows, tool } = props;
  useEffect(() => {
    layerRef.current?.set({ drawings, hidden: hideDrawings, selectedId, structure, profileRows });
  }, [drawings, hideDrawings, selectedId, structure, profileRows]);

  // Leaving a tool cancels a half-placed drawing.
  useEffect(() => {
    if (!tool && pending.current) {
      pending.current = null;
      layerRef.current?.set({ pending: null });
    }
  }, [tool]);

  // Pointer input.
  useEffect(() => {
    const el = box.current;
    if (!el) return;

    const local = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const inPricePane = (x: number, y: number) => {
      const size = chartRef.current?.paneSize(0);
      return Boolean(size && x >= 0 && y >= 0 && x <= size.width && y <= size.height);
    };
    /** Position on the bar axis (may lie past the last bar) and price under a point of the price pane. */
    const locate = (x: number, y: number): { pos: number; price: number } | null => {
      const chart = chartRef.current;
      const main = mainRef.current;
      const c = latest.current.candles;
      if (!chart || !main || c.length === 0) return null;
      const logical = chart.timeScale().coordinateToLogical(x);
      const price = main.coordinateToPrice(y);
      if (logical === null || price === null) return null;
      return { pos: Math.max(0, logical), price };
    };
    /** The anchor under a point. Freehand strokes keep the exact position; everything else snaps to a bar. */
    const anchorAt = (x: number, y: number, free = false): Anchor | null => {
      const at = locate(x, y);
      if (!at) return null;
      const c = latest.current.candles;
      if (free) return anchorFromPos(c, at.pos, at.price);
      const pos = Math.round(at.pos);
      let price = at.price;
      const bar = c[pos];
      if (bar && latest.current.magnet) price = [bar.open, bar.high, bar.low, bar.close].reduce((best, v) => (Math.abs(v - at.price) < Math.abs(best - at.price) ? v : best));
      return anchorFromPos(c, pos, price);
    };
    const commit = (d: Drawing) => {
      const p = latest.current;
      pending.current = null;
      layerRef.current?.set({ pending: null });
      p.onBeginEdit();
      p.onDrawingsChange([...p.drawings, d]);
      p.onSelect(d.id);
      p.onToolDone();
    };
    /** Finish a drawing with any number of points (polyline, path) on the points clicked so far. */
    const finishOpen = () => {
      const pend = pending.current;
      if (!pend || pend.need !== 0) return false;
      if (pend.fixed.length >= 2) commit({ ...pend.drawing, points: pend.fixed });
      else {
        pending.current = null;
        layerRef.current?.set({ pending: null });
      }
      return true;
    };
    const THICK = new Set<DrawingType>(["trend", "ray", "extended", "infoline", "arrow", "brush", "polyline", "path", "curve", "arc", "forecast"]);

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const { x, y } = local(e);
      if (!inPricePane(x, y)) return;
      const p = latest.current;
      const stop = () => {
        swallow.current = true;
        e.preventDefault();
        e.stopPropagation();
      };
      if (p.tool) {
        const need = POINTS_NEEDED[p.tool];
        const a = anchorAt(x, y, need === -1);
        if (!a) return;
        stop();
        const pend = pending.current;
        if (pend) {
          // A second click on the last point ends a polyline or path.
          if (pend.need === 0 && pend.fixed.length >= 2 && Math.hypot(x - pend.x, y - pend.y) < 6 && e.timeStamp - pend.at < 500) {
            finishOpen();
            return;
          }
          const fixed = [...pend.fixed, a];
          if (pend.need > 0 && fixed.length >= pend.need) {
            commit({ ...pend.drawing, points: fixed });
            return;
          }
          pending.current = { ...pend, fixed, drawing: { ...pend.drawing, points: [...fixed, a] }, x, y, at: e.timeStamp };
          layerRef.current?.set({ pending: pending.current.drawing });
          return;
        }
        const d: Drawing = { id: newId("d"), type: p.tool, points: [a], color: p.drawColor, width: THICK.has(p.tool) ? 2 : 1 };
        if (p.tool === "text") d.text = "Note";
        if (p.tool === "emoji") d.text = p.drawEmoji || "⭐";
        if (p.tool === "long" || p.tool === "short") {
          // One click places the trade: entry here, target and stop a fixed distance away on screen, 20 bars wide.
          const main = mainRef.current;
          const k = p.tool === "long" ? -1 : 1;
          const target = main?.coordinateToPrice(y + 70 * k) ?? a.price;
          const stopPrice = main?.coordinateToPrice(y - 35 * k) ?? a.price;
          const c = p.candles;
          const right = anchorPos(c, a) + 20;
          d.points = [a, anchorFromPos(c, right, target), anchorFromPos(c, right, stopPrice)];
          commit(d);
        } else if (need === 1) commit(d);
        else {
          if (need !== -1) d.points = [a, a];
          pending.current = { drawing: d, fixed: [a], need, x, y, at: e.timeStamp };
          layerRef.current?.set({ pending: d });
        }
        return;
      }
      const hit = p.hideDrawings ? null : (layerRef.current?.pick(x, y) ?? null);
      if (!hit) {
        if (p.selectedId) p.onSelect(null);
        return;
      }
      stop();
      p.onSelect(hit.id);
      const at = locate(x, y);
      const original = p.drawings.find((d) => d.id === hit.id);
      if (at && original) drag.current = { hit, startPos: at.pos, startPrice: at.price, original, moved: false };
    };

    const move = (e: PointerEvent) => {
      const { x, y } = local(e);
      const p = latest.current;
      const layer = layerRef.current;
      const pend = pending.current;
      if (pend) {
        const a = anchorAt(x, y, pend.need === -1);
        if (!a) return;
        if (pend.need === -1) {
          // Freehand: every few pixels of travel adds a point, up to a sane limit.
          if (Math.hypot(x - pend.x, y - pend.y) < 3 || pend.fixed.length >= 600) return;
          pend.fixed = [...pend.fixed, a];
          pend.x = x;
          pend.y = y;
          pend.drawing = { ...pend.drawing, points: pend.fixed };
        } else pend.drawing = { ...pend.drawing, points: [...pend.fixed, a] };
        layer?.set({ pending: pend.drawing });
        return;
      }
      const g = drag.current;
      if (g) {
        const at = locate(x, y);
        if (!at) return;
        const c = p.candles;
        const di = Math.round(at.pos - g.startPos);
        if (!g.moved) {
          if (di === 0 && Math.abs(at.price - g.startPrice) < 1e-9) return;
          g.moved = true;
          p.onBeginEdit();
        }
        let points: Anchor[];
        if (g.hit.handle !== null) {
          const a = anchorAt(x, y);
          if (!a) return;
          points = g.original.points.map((q, i) => (i === g.hit.handle ? a : q));
        } else {
          const dp = at.price - g.startPrice;
          // Keep the shape rigid: when its left edge would pass the first bar, the whole drawing stops there.
          const least = Math.min(...g.original.points.map((q) => anchorPos(c, q)));
          const shift = Math.max(di, -least);
          points = g.original.points.map((q) => anchorFromPos(c, anchorPos(c, q) + shift, q.price + dp));
        }
        p.onDrawingsChange(p.drawings.map((d) => (d.id === g.original.id ? { ...d, points } : d)));
        return;
      }
      if (!layer) return;
      const hover = !p.tool && !p.hideDrawings && inPricePane(x, y) ? (layer.pick(x, y)?.id ?? null) : null;
      if (hover !== layer.scene.hoverId) layer.set({ hoverId: hover });
    };

    const upHandler = (e: PointerEvent) => {
      const pend = pending.current;
      if (pend) {
        const { x, y } = local(e);
        if (pend.need === -1) commit({ ...pend.drawing, points: pend.fixed });
        // Press, drag, release places both anchors in one gesture; a plain click waits for a second click.
        else if (pend.need === 2 && pend.fixed.length === 1 && Math.hypot(x - pend.x, y - pend.y) > 8) commit(pend.drawing);
      }
      drag.current = null;
      setTimeout(() => (swallow.current = false), 0);
    };

    const key = (e: KeyboardEvent) => {
      if (e.key === "Enter" && finishOpen()) e.preventDefault();
    };
    const dbl = () => {
      finishOpen();
    };

    // Keep the chart from panning while a drawing is being placed or moved.
    const block = (e: Event) => {
      if (swallow.current) e.stopPropagation();
    };

    el.addEventListener("pointerdown", down, true);
    el.addEventListener("mousedown", block, true);
    el.addEventListener("touchstart", block, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", upHandler);
    window.addEventListener("pointercancel", upHandler);
    window.addEventListener("keydown", key);
    el.addEventListener("dblclick", dbl, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("mousedown", block, true);
      el.removeEventListener("touchstart", block, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", upHandler);
      window.removeEventListener("pointercancel", upHandler);
      window.removeEventListener("keydown", key);
      el.removeEventListener("dblclick", dbl, true);
    };
  }, []);

  return (
    <>
      <div ref={box} className="absolute inset-0" style={{ touchAction: "none", cursor: tool ? "crosshair" : undefined }} />
      <ForecastOverlay chart={api.chart} series={api.main} lastIndex={candles.length - 1} forecast={props.forecast ?? null} />
    </>
  );
});
