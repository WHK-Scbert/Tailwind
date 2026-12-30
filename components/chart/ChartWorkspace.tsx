"use client";
// The chart workspace: a full charting surface for one stock. Top bar (timeframe, chart type,
// indicators, scale, AI), drawing toolbar on the left, the chart with its legends in the middle,
// the AI analysis panel on the right and range shortcuts underneath.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AiLevel, ChartContext } from "@/lib/chart/context";
import { marketStructure } from "@/lib/chart/structure";
import { computeStudy, countsAsIndicator, customOutput, DEFAULT_STUDIES, fitStudies, makeStudy, newId, placementOf, sanitizeStudy, STUDY_COLORS, STUDY_DEFS, STUDY_KINDS, studyTitle, type Study, type StudyKind, type StudyOutput } from "@/lib/chart/studies";
import { aggregateCandles, barsInLastDays, fourHourBars, regularSession } from "@/lib/chart/timeframe";
import { atr } from "@/lib/indicators";
import { CHART_TIMEFRAME_LABEL, CHART_TIMEFRAMES, DRAWING_TYPES, EMOJI, intervalFor, isIntraday, POINTS_NEEDED, TEXT_TOOLS, TIMEFRAME_LABEL, TOOL_GROUPS, TOOLS, type Candle, type ChartTimeframe, type Drawing, type DrawingType, type ExtendedQuote, type Timeframe, type ToolGroupId } from "@/lib/chart/types";
import { CustomIndicator } from "@/lib/chart/customIndicator";
import { IndicatorBuilder } from "./IndicatorBuilder";
import { runIndicator } from "./runIndicator";
import { api, EmptyState, ErrorState, Skeleton, type ApiErr } from "../States";
import { AiPanel } from "./AiPanel";
import { UpgradeDialog } from "./UpgradeDialog";
import type { TimeMachineResult } from "@/lib/chart/timemachine";
import type { Forecast } from "./ForecastOverlay";
import { TimeMachinePanel, type PlanPrices } from "./TimeMachinePanel";
import { BacktestPanel, type TradeMarker } from "./BacktestPanel";
import { HoverName } from "./HoverName";

/** "14:05" to "2:05 PM". */
const clock12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
import { CHART_TYPE_LABEL, CHART_TYPES, ChartPane, type ChartPaneHandle, type ChartType, type ScaleMode } from "./ChartPane";
import { BAR_BTN, Icon, ICON_BTN, type IconName } from "./icons";

interface CandleData {
  candles: Candle[];
  earningsDates: string[];
}

const GROUP_ICON: Record<ToolGroupId, IconName> = { lines: "trend", pitchfork: "pitchfork", fib: "fib", patterns: "pattern", predict: "predict", shapes: "brush", notes: "text" };
const LIBRARY_KEY = "mp.chart.indicators.v1";

/** Range shortcuts, in daily bars. 0 shows everything. */
const RANGES: [string, number][] = [
  ["1M", 21],
  ["3M", 63],
  ["6M", 126],
  ["YTD", -1],
  ["1Y", 252],
  ["5Y", 1260],
  ["All", 0],
];
/** Range shortcuts on intraday timeframes, in trading days. 0 shows everything loaded. */
const INTRADAY_RANGES: [string, number][] = [
  ["1D", 1],
  ["5D", 5],
  ["1M", 21],
  ["3M", 63],
  ["All", 0],
];
const BARS_PER: Record<Timeframe, number> = { D: 1, W: 5, M: 21 };
/** How often an open intraday chart and the extended-hours price refresh. */
const LIVE_REFRESH_MS = 60_000;

interface IntradayData {
  /** "TICKER:interval" the bars belong to. */
  key: string;
  candles: Candle[];
  regular: { open: number; close: number } | null;
  source: string;
}
const DRAW_COLORS = ["#8ea2ff", "#eef2f7", "#34d399", "#fb7185", "#fbbf24", "#a78bfa", "#2dd4bf", "#f472b6"];
const LEVEL_COLOR: Record<AiLevel["kind"], string> = { support: "#34d399", resistance: "#fb7185", target: "#8ea2ff", stop: "#fbbf24", pivot: "#8f9bad" };

const SETTINGS_KEY = "mp.chart.settings.v1";
const drawingsKey = (ticker: string) => `mp.chart.drawings.v1.${ticker}`;

interface Settings {
  timeframe: ChartTimeframe;
  /** Show pre-market and after-hours bars on intraday timeframes. */
  extendedHours: boolean;
  chartType: ChartType;
  scale: ScaleMode;
  magnet: boolean;
  studies: Study[];
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked; the chart still works for this visit.
  }
}

/** Keep only well-formed drawings from storage. */
function cleanDrawings(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (d): d is Drawing =>
      d && typeof d.id === "string" && DRAWING_TYPES.includes(d.type) && Array.isArray(d.points) && d.points.length >= 1 && d.points.every((p: unknown) => p && typeof (p as Drawing["points"][0]).date === "string" && Number.isFinite((p as Drawing["points"][0]).price)),
  );
}

const fmtPrice = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "–" : n.toFixed(2));
const fmtVol = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : `${Math.round(n)}`);

/** How to place a tool, for the hint under the chart. */
function placeHint(tool: DrawingType): string {
  const need = POINTS_NEEDED[tool];
  if (need === -1) return "press and drag to draw.";
  if (need === 0) return "click each point; double-click or press Enter to finish.";
  if (need === 1) return tool === "long" || tool === "short" ? "click the entry price; then drag the target and stop." : "click on the chart to place.";
  if (need === 2) return "click the first point, then the second.";
  if (tool === "barspattern") return "click the first and last bar to copy, then where the copy starts.";
  return `click ${need} points in order.`;
}

/** What the account's plan allows on the chart. */
export interface ChartAccess {
  /** AI analysis, Time Machine, backtests and custom indicators. */
  tools: boolean;
  /** Most indicators at once, not counting volume. */
  indicators: number;
}

const FULL_ACCESS: ChartAccess = { tools: true, indicators: 100 };

interface WorkspaceProps {
  access?: ChartAccess;
  ticker: string;
  /**
   * embedded: a card inside the stock page's Chart tab, with a link to the full page.
   * page: fills its parent on the dedicated chart page.
   */
  variant?: "embedded" | "page";
  /** Page variant: open the symbol switcher when the ticker is clicked or a letter is typed. */
  onSymbolSearch?: (initial?: string) => void;
  /** Page variant: extra buttons at the right of the top bar (watchlist toggle). */
  topBarExtra?: React.ReactNode;
}

export function ChartWorkspace({ ticker, variant = "embedded", onSymbolSearch, topBarExtra, access = FULL_ACCESS }: WorkspaceProps) {
  const [data, setData] = useState<CandleData | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [loading, setLoading] = useState(true);

  const [timeframe, setTimeframe] = useState<ChartTimeframe>("D");
  const [extendedHours, setExtendedHours] = useState(true);
  const [intraday, setIntraday] = useState<IntradayData | null>(null);
  const [intradayErr, setIntradayErr] = useState<ApiErr | null>(null);
  const [extQuote, setExtQuote] = useState<ExtendedQuote | null>(null);
  const [chartType, setChartType] = useState<ChartType>("candles");
  const [scale, setScale] = useState<ScaleMode>("normal");
  const [magnet, setMagnet] = useState(false);
  const [studies, setStudies] = useState<Study[]>(DEFAULT_STUDIES);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [restored, setRestored] = useState(false);

  const [tool, setTool] = useState<DrawingType | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hideDrawings, setHideDrawings] = useState(false);
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0]);
  const [hover, setHover] = useState<number | null>(null);
  const [paneTops, setPaneTops] = useState<number[]>([0]);
  const [menu, setMenu] = useState<"indicators" | "type" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<ToolGroupId | null>(null);
  const [drawEmoji, setDrawEmoji] = useState(EMOJI[0]);
  /** Indicators the user has made, kept in this browser. */
  const [library, setLibrary] = useState<CustomIndicator[]>([]);
  /** The indicator builder: closed, making a new one, or changing one. */
  const [builder, setBuilder] = useState<{ initial: CustomIndicator | null } | null>(null);
  /** Series each custom indicator on the chart returned, by study id. */
  const [customSeries, setCustomSeries] = useState<Record<string, { key: string; series: (number | null)[][] | null }>>({});
  const [fullscreen, setFullscreen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [tmOpen, setTmOpen] = useState(false);
  const [btOpen, setBtOpen] = useState(false);
  /** A paid tool the Free plan clicked: its name, for the plans dialog. */
  const [upsell, setUpsell] = useState<string | null>(null);
  /** AI analysis and the Time Machine read stored data, so the stock must be on the watchlist. */
  const [watched, setWatched] = useState(true);
  const [needWatch, setNeedWatch] = useState<string | null>(null);
  const [tradeMarkers, setTradeMarkers] = useState<TradeMarker[] | null>(null);
  const [plan, setPlan] = useState<PlanPrices | null>(null);
  const [tmResult, setTmResult] = useState<TimeMachineResult | null>(null);
  const [tmOnChart, setTmOnChart] = useState(true);
  const [history, setHistory] = useState<{ past: Drawing[][]; future: Drawing[][] }>({ past: [], future: [] });

  const pane = useRef<ChartPaneHandle>(null);
  const root = useRef<HTMLElement>(null);
  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;

  // ----- data -----
  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    const r = await api<CandleData & { watched: boolean }>(`/api/chart/candles?ticker=${encodeURIComponent(ticker)}`);
    setLoading(false);
    if (r.ok) {
      setData({ candles: r.data.candles, earningsDates: r.data.earningsDates });
      setWatched(r.data.watched);
    }
    else setErr(r.err);
  }, [ticker]);
  useEffect(() => {
    load();
  }, [load]);

  // Intraday bars load when an intraday timeframe is picked and refresh every minute while the tab is visible.
  const interval = isIntraday(timeframe) ? intervalFor(timeframe) : null;
  const intradayKey = interval ? `${ticker}:${interval}` : null;
  const loadIntraday = useCallback(async () => {
    if (!interval || !intradayKey) return;
    const r = await api<{ candles: Candle[]; regular: IntradayData["regular"]; source: string; extended: ExtendedQuote | null }>(`/api/chart/intraday?ticker=${encodeURIComponent(ticker)}&interval=${interval}`);
    if (r.ok) {
      setIntraday({ key: intradayKey, candles: r.data.candles, regular: r.data.regular, source: r.data.source });
      setIntradayErr(null);
      setExtQuote(r.data.extended);
    } else setIntradayErr(r.err);
  }, [ticker, interval, intradayKey]);
  useEffect(() => {
    if (!intradayKey) return;
    setIntradayErr(null);
    void loadIntraday();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void loadIntraday();
    }, LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [intradayKey, loadIntraday]);

  // Pre-market and after-hours price, shown on every timeframe. Intraday loads above bring it too.
  useEffect(() => {
    if (intradayKey) return;
    let live = true;
    const get = async () => {
      const r = await api<{ extended: ExtendedQuote | null }>(`/api/chart/extended?ticker=${encodeURIComponent(ticker)}`);
      if (live && r.ok) setExtQuote(r.data.extended);
    };
    void get();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void get();
    }, LIVE_REFRESH_MS * 2);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [ticker, intradayKey]);
  useEffect(() => setExtQuote(null), [ticker]);

  // ----- saved layout (this browser) -----
  useEffect(() => {
    const s = readJson<Partial<Settings>>(SETTINGS_KEY);
    if (s) {
      if (s.timeframe && CHART_TIMEFRAMES.includes(s.timeframe)) setTimeframe(s.timeframe);
      if (typeof s.extendedHours === "boolean") setExtendedHours(s.extendedHours);
      if (s.chartType && CHART_TYPES.includes(s.chartType)) setChartType(s.chartType);
      if (s.scale === "normal" || s.scale === "log" || s.scale === "percent") setScale(s.scale);
      if (typeof s.magnet === "boolean") setMagnet(s.magnet);
      if (Array.isArray(s.studies)) setStudies(s.studies.filter((x) => x && STUDY_KINDS.includes(x.kind) && typeof x.id === "string" && (x.kind !== "custom" || CustomIndicator.safeParse(x.custom).success)).map(sanitizeStudy));
    }
    // A plan with a limit keeps the first indicators that fit, from the saved layout or the defaults.
    setStudies((ss) => fitStudies(ss, access.indicators, access.tools));
    const lib = readJson<unknown[]>(LIBRARY_KEY);
    if (Array.isArray(lib)) setLibrary(lib.flatMap((x) => { const p = CustomIndicator.safeParse(x); return p.success ? [p.data] : []; }));
    setDrawings(cleanDrawings(readJson(drawingsKey(ticker))));
    setHistory({ past: [], future: [] });
    setRestored(true);
  }, [ticker, access.indicators, access.tools]);
  useEffect(() => {
    if (restored) writeJson(SETTINGS_KEY, { timeframe, extendedHours, chartType, scale, magnet, studies } satisfies Settings);
  }, [restored, timeframe, extendedHours, chartType, scale, magnet, studies]);
  useEffect(() => {
    if (restored) writeJson(drawingsKey(ticker), drawings);
  }, [restored, ticker, drawings]);

  // ----- derived series -----
  const intradayBars = intraday && intraday.key === intradayKey ? intraday.candles : null;
  const bars = useMemo(() => {
    if (!isIntraday(timeframe)) return aggregateCandles(data?.candles ?? [], timeframe);
    if (!intradayBars) return [];
    const shown = extendedHours ? intradayBars : regularSession(intradayBars);
    return timeframe === "4h" ? fourHourBars(shown, intraday?.regular?.open ?? 0) : shown;
  }, [data, timeframe, intradayBars, extendedHours, intraday?.regular?.open]);
  /** Daily-based timeframe for tools that work on daily bars (backtests, AI analysis). */
  const dailyTimeframe: Timeframe = isIntraday(timeframe) ? "D" : timeframe;
  // Custom indicators run in a Web Worker, so their series arrive a moment after the bars.
  const barsKey = `${ticker}:${timeframe}:${extendedHours}:${bars.length}:${bars[bars.length - 1]?.date ?? ""}:${bars[bars.length - 1]?.close ?? ""}`;
  useEffect(() => {
    let live = true;
    for (const s of studies) {
      if (s.kind !== "custom" || !s.custom || bars.length === 0) continue;
      const key = `${barsKey}:${s.custom.code}`;
      if (customSeries[s.id]?.key === key) continue;
      void runIndicator(s.custom.code, bars).then((r) => {
        if (live) setCustomSeries((m) => ({ ...m, [s.id]: { key, series: r.ok ? r.series : null } }));
      });
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studies, barsKey]);
  const outputs: StudyOutput[] = useMemo(
    () => studies.map((s) => (s.kind === "custom" ? customOutput(s, customSeries[s.id]?.key.startsWith(`${barsKey}:`) ? customSeries[s.id].series : null) : computeStudy(s, bars))),
    [studies, bars, customSeries, barsKey],
  );
  const structureStudy = studies.find((s) => s.kind === "structure" && !s.hidden);
  const structureLength = structureStudy?.params.length ?? null;
  const structure = useMemo(() => (structureLength ? marketStructure(bars, structureLength) : null), [bars, structureLength]);
  const profileStudy = studies.find((s) => s.kind === "vrvp" && !s.hidden);
  const earningsDates = useMemo(() => data?.earningsDates ?? [], [data]);

  // ----- drawings and undo -----
  const beginEdit = useCallback(() => {
    setHistory((h) => ({ past: [...h.past.slice(-49), drawingsRef.current], future: [] }));
  }, []);
  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const prev = h.past[h.past.length - 1];
      const current = drawingsRef.current;
      setDrawings(prev);
      return { past: h.past.slice(0, -1), future: [current, ...h.future] };
    });
    setSelectedId(null);
  }, []);
  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      const current = drawingsRef.current;
      setDrawings(next);
      return { past: [...h.past, current], future: h.future.slice(1) };
    });
    setSelectedId(null);
  }, []);
  const updateDrawing = (id: string, patch: Partial<Drawing>) => {
    beginEdit();
    setDrawings((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };
  const removeDrawing = useCallback(
    (id: string) => {
      beginEdit();
      setDrawings((ds) => ds.filter((d) => d.id !== id));
      setSelectedId(null);
    },
    [beginEdit],
  );
  const clearDrawings = () => {
    if (drawings.length === 0) return;
    beginEdit();
    setDrawings([]);
    setSelectedId(null);
  };
  const toolDone = useCallback(() => setTool(null), []);
  const pickTool = (t: DrawingType | null) => {
    setTool(t);
    setOpenGroup(null);
    if (t) {
      setSelectedId(null);
      setHideDrawings(false);
    }
  };

  const plotLevels = useCallback(
    (levels: AiLevel[]) => {
      const date = bars[bars.length - 1]?.date;
      if (!date) return;
      beginEdit();
      setHideDrawings(false);
      setDrawings((ds) => [
        ...ds.filter((d) => d.source !== "ai"),
        ...levels.map((l): Drawing => ({ id: newId("ai"), type: "hline", points: [{ date, price: l.price }], color: LEVEL_COLOR[l.kind], width: 1, dashed: true, text: l.label, source: "ai" })),
      ]);
    },
    [bars, beginEdit],
  );

  /** True when the tool may open. Otherwise it shows why not: the plans, or that the stock is not followed. */
  const allowed = (what: string, needsWatchlist = false): boolean => {
    if (!access.tools) {
      setMenu(null);
      setUpsell(what);
      return false;
    }
    if (needsWatchlist && !watched) {
      setNeedWatch(what);
      return false;
    }
    return true;
  };

  // ----- Time Machine plan, drawn as three draggable lines -----
  const openTimeMachine = () => {
    if (tmOpen) return setTmOpen(false);
    if (!allowed("the Time Machine", true)) return;
    setAiOpen(false);
    setBtOpen(false);
    setTool(null);
    setHideDrawings(false);
    if (!plan) {
      const daily = data?.candles ?? [];
      const close = daily[daily.length - 1]?.close;
      if (close) {
        const a = atr(daily, 14);
        const dailyAtr = a[a.length - 1] ?? close * 0.02;
        const risk = Math.max(Math.round(dailyAtr * 0.3 * 100) / 100, Math.round(close * 0.004 * 100) / 100, 0.01);
        setPlan({ entry: close, stop: Math.round((close - risk) * 100) / 100, target: Math.round((close + risk) * 100) / 100 });
      }
    }
    setTmOpen(true);
  };
  const planLines = useMemo((): Drawing[] => {
    const date = bars[bars.length - 1]?.date;
    if (!tmOpen || !plan || !date) return [];
    const line = (id: string, price: number, color: string, text: string): Drawing => ({ id, type: "hline", points: [{ date, price }], color, width: 2, text, source: "tm" });
    return [line("tm-target", plan.target, "#34d399", "Target"), line("tm-entry", plan.entry, "#8ea2ff", "Entry"), line("tm-stop", plan.stop, "#fb7185", "Stop")];
  }, [tmOpen, plan, bars]);
  const forecast = useMemo((): Forecast | null => {
    if (!tmOpen || !tmOnChart || !tmResult) return null;
    const last = tmResult.fan[tmResult.fan.length - 1]?.time ?? tmResult.plan.until;
    return { entry: tmResult.plan.entry, stop: tmResult.plan.stop, target: tmResult.plan.target, fan: tmResult.fan, paths: tmResult.samplePaths, fromLabel: clock12(tmResult.plan.entryTime), toLabel: clock12(last) };
  }, [tmOpen, tmOnChart, tmResult]);
  const shownDrawings = useMemo(() => (planLines.length ? [...drawings, ...planLines] : drawings), [drawings, planLines]);
  const onDrawingsChange = useCallback((next: Drawing[]) => {
    const lines = next.filter((d) => d.source === "tm");
    if (lines.length) {
      const price = (id: string) => lines.find((d) => d.id === id)?.points[0]?.price;
      setPlan((p) => {
        if (!p) return p;
        const r = (v: number | undefined, fallback: number) => (v === undefined ? fallback : Math.round(v * 100) / 100);
        return { entry: r(price("tm-entry"), p.entry), stop: r(price("tm-stop"), p.stop), target: r(price("tm-target"), p.target) };
      });
    }
    setDrawings(next.filter((d) => d.source !== "tm"));
  }, []);

  const getContext = useCallback((): ChartContext => {
    // AI analysis reads stored daily bars, so intraday anchors and the visible range go by their day.
    const day = (d: string) => d.slice(0, 10);
    const visible = pane.current?.visibleDates() ?? null;
    return {
      timeframe: dailyTimeframe,
      studies: studies.filter((s) => !s.hidden).map((s) => ({ kind: s.kind, params: s.params })),
      drawings: (hideDrawings ? [] : drawings).slice(-40).map((d) => ({ type: d.type, points: d.points.slice(0, 2).map((p) => ({ date: day(p.date), price: p.price })), text: d.text?.slice(0, 80) || undefined, source: d.source === "ai" ? ("ai" as const) : undefined })),
      visible: visible ? { from: day(visible.from), to: day(visible.to) } : null,
    };
  }, [dailyTimeframe, studies, drawings, hideDrawings]);

  // ----- studies -----
  const indicatorCount = studies.filter(countsAsIndicator).length;
  const addStudy = (kind: StudyKind) => {
    if (countsAsIndicator({ kind }) && indicatorCount >= access.indicators) {
      setMenu(null);
      return setUpsell(`more than ${access.indicators} indicators`);
    }
    setStudies((ss) => [...ss, makeStudy(kind, ss)]);
    setMenu(null);
  };
  const patchStudy = (id: string, patch: Partial<Study>) => setStudies((ss) => ss.map((s) => (s.id === id ? sanitizeStudy({ ...s, ...patch }) : s)));
  const removeStudy = (id: string) => setStudies((ss) => ss.filter((s) => s.id !== id));
  const addCustom = (ind: CustomIndicator) => {
    if (!allowed("your own indicators")) return;
    setStudies((ss) => [...ss, { ...makeStudy("custom", ss), color: ind.plots[0].color, custom: ind }]);
    setMenu(null);
  };
  /** Save an indicator from the builder: keep it in the library, refresh copies on the chart, and add a new one to the chart. */
  const saveCustom = (ind: CustomIndicator) => {
    const isNew = !library.some((x) => x.id === ind.id);
    const next = isNew ? [...library, ind] : library.map((x) => (x.id === ind.id ? ind : x));
    setLibrary(next);
    writeJson(LIBRARY_KEY, next);
    setStudies((ss) => {
      const updated = ss.map((s) => (s.kind === "custom" && s.custom?.id === ind.id ? { ...s, color: ind.plots[0].color, custom: ind } : s));
      return isNew || !ss.some((s) => s.custom?.id === ind.id) ? [...updated, { ...makeStudy("custom", updated), color: ind.plots[0].color, custom: ind }] : updated;
    });
    setBuilder(null);
    setMenu(null);
  };
  const deleteCustom = (ind: CustomIndicator) => {
    if (!window.confirm(`Delete the indicator "${ind.name}"? It is also removed from the chart. This cannot be undone.`)) return;
    const next = library.filter((x) => x.id !== ind.id);
    setLibrary(next);
    writeJson(LIBRARY_KEY, next);
    setStudies((ss) => ss.filter((s) => s.custom?.id !== ind.id));
  };

  // ----- view -----
  const showRange = (label: string, dailyBars: number) => {
    if (dailyBars === 0) return pane.current?.show();
    if (isIntraday(timeframe)) return pane.current?.show(Math.max(5, barsInLastDays(bars, dailyBars)));
    if (dailyBars < 0) {
      const year = bars[bars.length - 1]?.date.slice(0, 4);
      const n = bars.filter((b) => b.date.slice(0, 4) === year).length;
      return pane.current?.show(Math.max(n, 5));
    }
    pane.current?.show(Math.max(5, Math.round(dailyBars / BARS_PER[dailyTimeframe])));
  };
  const screenshot = () => {
    const canvas = pane.current?.screenshot();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${ticker}-${timeframe}-${(bars[bars.length - 1]?.date ?? "chart").replace(/[ :]/g, "")}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  };

  // Full screen uses the browser's own full-screen mode, so it works whatever the page layout around the chart does.
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.().catch(() => undefined);
  };

  // ----- keyboard -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "Escape") {
        if (builder) setBuilder(null);
        else if (menu || editing || openGroup) {
          setMenu(null);
          setEditing(null);
          setOpenGroup(null);
        } else if (tool) setTool(null);
        else if (selectedId) setSelectedId(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId && !selectedId.startsWith("tm-")) {
        e.preventDefault();
        removeDrawing(selectedId);
      } else if (onSymbolSearch && !mod && !e.altKey && /^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        onSymbolSearch(e.key.toUpperCase());
      } else if (e.altKey && !mod) {
        const t = TOOLS.find((x) => x.key && `Key${x.key}` === e.code);
        if (t) {
          e.preventDefault();
          setTool(t.type);
          setSelectedId(null);
          setHideDrawings(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, removeDrawing, menu, editing, tool, selectedId, onSymbolSearch]);

  // ----- render -----
  if (err) return <ErrorState err={err} onRetry={load} />;
  if (loading && !data) return <Skeleton lines={8} />;
  if (!data || data.candles.length === 0) return <EmptyState title="No price history stored yet">Candles load when the stock is added and after each market close.</EmptyState>;

  const idx = hover !== null && hover < bars.length ? hover : bars.length - 1;
  // While intraday bars load, the legend shows the last daily bar.
  const bar = bars[idx] ?? data.candles[data.candles.length - 1];
  const prev = bars[idx - 1];
  const change = prev ? bar.close - prev.close : 0;
  const changePct = prev && prev.close ? (change / prev.close) * 100 : 0;
  const tone = change >= 0 ? "var(--pos-mid)" : "var(--neg-mid)";
  const selected = drawings.find((d) => d.id === selectedId) ?? null;
  const editingStudy = studies.find((s) => s.id === editing) ?? null;

  const overlayStudies = outputs.filter((o) => placementOf(o) === "overlay");
  const paneStudies = outputs.filter((o) => placementOf(o) === "pane");
  let shownPane = 0;
  const paneRows = paneStudies.map((o) => ({ out: o, pane: o.study.hidden ? null : ++shownPane }));

  const legendRow = (o: StudyOutput) => {
    const s = o.study;
    let values: React.ReactNode = null;
    if (s.kind === "structure" && structure) {
      values = <span style={{ color: structure.trend === "bullish" ? "var(--pos-mid)" : structure.trend === "bearish" ? "var(--neg-mid)" : undefined }}>{structure.trend ?? "no trend yet"}</span>;
    } else if (!s.hidden) {
      values = o.plots.map((p) => {
        const v = p.values[idx];
        return (
          <span key={p.key} style={{ color: p.style === "histogram" && p.colors ? undefined : p.color }}>
            {v === null || v === undefined ? "–" : s.kind === "volume" ? fmtVol(v) : v.toFixed(2)}
          </span>
        );
      });
    }
    return (
      <div key={s.id} className="group pointer-events-auto flex w-fit items-center gap-1.5 rounded px-1 hover:bg-raised/90" style={{ opacity: s.hidden ? 0.5 : 1 }}>
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />
        <span className="text-fg2">{studyTitle(s)}</span>
        <span className="num flex gap-1.5">{values}</span>
        <span className="hidden items-center group-focus-within:flex group-hover:flex">
          <button className="inline-flex h-5 w-5 items-center justify-center rounded text-fg2 hover:text-fg" onClick={() => patchStudy(s.id, { hidden: !s.hidden })} aria-label={`${s.hidden ? "Show" : "Hide"} ${studyTitle(s)}`} title={s.hidden ? "Show" : "Hide"}>
            <Icon name={s.hidden ? "eyeOff" : "eye"} size={14} />
          </button>
          <button className="inline-flex h-5 w-5 items-center justify-center rounded text-fg2 hover:text-fg" onClick={() => (s.kind === "custom" ? setBuilder({ initial: s.custom ?? null }) : setEditing(s.id))} aria-label={`Settings for ${studyTitle(s)}`} title="Settings">
            <Icon name="gear" size={14} />
          </button>
          <button className="inline-flex h-5 w-5 items-center justify-center rounded text-fg2 hover:text-fg" onClick={() => removeStudy(s.id)} aria-label={`Remove ${studyTitle(s)}`} title="Remove">
            <Icon name="close" size={14} />
          </button>
        </span>
      </div>
    );
  };

  return (
    <section
      ref={root}
      className={
        fullscreen
          ? "flex h-screen w-screen flex-col bg-surface"
          : variant === "page"
            ? "flex h-full min-h-0 flex-col bg-surface"
            : "card flex h-[720px] max-h-[88vh] min-h-[460px] flex-col overflow-hidden"
      }
      aria-label={`${ticker} chart workspace`}
    >
      <HoverName root={root} />
      {/* Top bar */}
      <div className="relative z-30 flex items-center gap-1 border-b border-line px-2 py-1">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {onSymbolSearch ? (
            <button className={`${BAR_BTN} num font-semibold text-fg`} onClick={() => onSymbolSearch()} aria-label={`Symbol ${ticker}, change symbol`} title="Change symbol (or just start typing a ticker)">
              <Icon name="search" size={15} />
              {ticker}
            </button>
          ) : (
            <span className="num px-1.5 text-sm font-semibold">{ticker}</span>
          )}
          <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
          <div role="group" aria-label="Timeframe" className="flex">
            {CHART_TIMEFRAMES.map((tf) => (
              <button key={tf} className={`${BAR_BTN} num`} aria-pressed={timeframe === tf} title={CHART_TIMEFRAME_LABEL[tf]} onClick={() => setTimeframe(tf)}>
                {tf}
              </button>
            ))}
          </div>
          {isIntraday(timeframe) && intraday?.regular !== null && (
            <button
              className={`${BAR_BTN} num`}
              aria-pressed={extendedHours}
              title={extendedHours ? "Hide pre-market and after-hours bars" : "Show pre-market and after-hours bars"}
              onClick={() => setExtendedHours((v) => !v)}
            >
              Ext
            </button>
          )}
          <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
          <button className={BAR_BTN} aria-haspopup="menu" aria-expanded={menu === "type"} onClick={() => setMenu(menu === "type" ? null : "type")}>
            {CHART_TYPE_LABEL[chartType]} <Icon name="chevron" size={14} />
          </button>
          <button className={BAR_BTN} aria-haspopup="menu" aria-expanded={menu === "indicators"} onClick={() => setMenu(menu === "indicators" ? null : "indicators")}>
            <Icon name="indicators" /> Indicators
          </button>
          <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
          <div role="group" aria-label="Price scale" className="flex">
            {(
              [
                ["normal", "Lin", "Linear scale"],
                ["log", "Log", "Logarithmic scale"],
                ["percent", "%", "Percent change scale"],
              ] as const
            ).map(([m, label, title]) => (
              <button key={m} className={BAR_BTN} aria-pressed={scale === m} title={title} onClick={() => setScale(m)}>
                {label}
              </button>
            ))}
          </div>
          <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
          <button className={ICON_BTN} onClick={undo} disabled={history.past.length === 0} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Icon name="undo" />
          </button>
          <button className={ICON_BTN} onClick={redo} disabled={history.future.length === 0} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
            <Icon name="redo" />
          </button>
        </div>
        {variant === "embedded" && (
          <Link href={`/chart/${encodeURIComponent(ticker)}`} className={`${BAR_BTN} whitespace-nowrap`} style={{ color: "var(--text-2)" }} title="Open the full chart page">
            <Icon name="open" size={15} /> Full chart
          </Link>
        )}
        <button className={ICON_BTN} onClick={screenshot} aria-label="Download chart image" title="Download chart image">
          <Icon name="camera" />
        </button>
        <button className={ICON_BTN} onClick={toggleFullscreen} aria-pressed={fullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} title={fullscreen ? "Exit full screen (Esc)" : "Full screen"}>
          <Icon name={fullscreen ? "collapse" : "expand"} />
        </button>
        {topBarExtra}
        <button
          className="btn ml-1 h-8 shrink-0 whitespace-nowrap py-0"
          aria-pressed={btOpen}
          onClick={() => {
            if (!btOpen && !allowed("backtesting")) return;
            setTmOpen(false);
            setAiOpen(false);
            setBtOpen((o) => !o);
          }}
          title="Backtest: test your own trading rules on this stock's history"
          style={btOpen ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}
        >
          <Icon name="backtest" /> <span className="hidden md:inline">Backtest</span>
        </button>
        <button className="btn ml-1 h-8 shrink-0 whitespace-nowrap py-0" aria-pressed={tmOpen} onClick={openTimeMachine} title="Time Machine: replay a trade plan 10,000 times from recent 5-minute bars" style={tmOpen ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}>
          <Icon name="clock" /> <span className="hidden md:inline">Time Machine</span>
        </button>
        <button className="btn btn-primary ml-1 h-8 shrink-0 whitespace-nowrap py-0" aria-pressed={aiOpen}
          onClick={() => {
            if (!aiOpen && !allowed("AI chart analysis", true)) return;
            setTmOpen(false);
            setBtOpen(false);
            setAiOpen((o) => !o);
          }}
        >
          <Icon name="spark" /> <span className="hidden sm:inline">Analyze with AI</span>
          <span className="sm:hidden">AI</span>
        </button>

        {menu && <div className="fixed inset-0 z-30" onClick={() => setMenu(null)} aria-hidden />}
        {menu === "type" && (
          <div role="menu" className="absolute left-28 top-full z-40 mt-1 w-48 rounded-lg border border-line bg-raised p-1 shadow-xl">
            {CHART_TYPES.map((ct) => (
              <button
                key={ct}
                role="menuitemradio"
                aria-checked={chartType === ct}
                className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-sm hover:bg-surface"
                style={chartType === ct ? { color: "var(--accent)" } : undefined}
                onClick={() => {
                  setChartType(ct);
                  setMenu(null);
                }}
              >
                {CHART_TYPE_LABEL[ct]}
              </button>
            ))}
          </div>
        )}
        {menu === "indicators" && (
          <div role="menu" className="absolute left-2 top-full z-40 mt-1 max-h-[70vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-line bg-raised p-1 shadow-xl sm:left-40">
            <p className="px-2.5 py-1.5 text-xs uppercase tracking-wide text-fg2">Add an indicator</p>
            {!access.tools && (
              <p className="mx-1 rounded bg-surface px-2 py-1.5 text-xs text-fg2">
                Free plan: {access.indicators} indicators at a time, {Math.min(indicatorCount, access.indicators)} on the chart now. Remove one to swap, or{" "}
                <button className="underline" style={{ color: "var(--accent)" }} onClick={() => { setMenu(null); setUpsell("every indicator at once"); }}>
                  see the plans
                </button>
                .
              </p>
            )}
            <p className="mt-1 border-t border-line px-2.5 pb-1 pt-2 text-xs uppercase tracking-wide text-fg2">Your indicators</p>
            <button role="menuitem" className="flex w-full flex-col rounded px-2.5 py-1.5 text-left hover:bg-surface" onClick={() => { setMenu(null); if (allowed("your own indicators")) setBuilder({ initial: null }); }}>
              <span className="flex items-center gap-1.5 text-sm text-accent"><Icon name="code" size={15} /> Make your own</span>
              <span className="text-xs text-fg2">Describe it in plain words, or paste Python or R. Claude writes the code.</span>
            </button>
            {library.map((ind) => (
              <div key={ind.id} className="flex items-center gap-1 rounded px-2.5 py-1 hover:bg-surface">
                <button role="menuitem" className="flex min-w-0 flex-1 flex-col text-left" onClick={() => addCustom(ind)}>
                  <span className="truncate text-sm">{ind.name}</span>
                  <span className="truncate text-xs text-fg2">{ind.summary}</span>
                </button>
                <button className={ICON_BTN} aria-label={`Change ${ind.name}`} title="Change" onClick={() => { setMenu(null); if (allowed("your own indicators")) setBuilder({ initial: ind }); }}>
                  <Icon name="gear" size={15} />
                </button>
                <button className={ICON_BTN} aria-label={`Delete ${ind.name}`} title="Delete" onClick={() => deleteCustom(ind)}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
            <p className="mt-1 border-t border-line px-2.5 pb-1 pt-2 text-xs uppercase tracking-wide text-fg2">Built in</p>
            {STUDY_KINDS.filter((kind) => kind !== "custom").map((kind) => {
              const def = STUDY_DEFS[kind];
              const taken = !def.multiple && studies.some((s) => s.kind === kind);
              return (
                <button key={kind} role="menuitem" disabled={taken} className="flex w-full flex-col rounded px-2.5 py-1.5 text-left hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50" onClick={() => addStudy(kind)}>
                  <span className="text-sm">
                    {def.name}
                    {taken && <span className="ml-2 text-xs text-fg2">on chart</span>}
                  </span>
                  <span className="text-xs text-fg2">{def.description}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* Drawing toolbar */}
        <div role="toolbar" aria-label="Drawing tools" aria-orientation="vertical" className="flex w-10 shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-line py-1">
          <button className={ICON_BTN} aria-pressed={tool === null} onClick={() => pickTool(null)} aria-label="Cursor" title="Cursor: select and move drawings (Esc)">
            <Icon name="cursor" />
          </button>
          {TOOL_GROUPS.map((g) => {
            const active = g.tools.find((t) => t.type === tool);
            return (
              <button key={g.id} className={ICON_BTN} aria-pressed={Boolean(active)} aria-haspopup="menu" aria-expanded={openGroup === g.id} onClick={() => setOpenGroup(openGroup === g.id ? null : g.id)} aria-label={g.label} title={active ? `${g.label}: ${active.label}` : g.label}>
                <Icon name={GROUP_ICON[g.id]} />
              </button>
            );
          })}
          <span className="my-1 h-px w-6 shrink-0 bg-line" aria-hidden />
          <button className={ICON_BTN} aria-pressed={magnet} onClick={() => setMagnet((m) => !m)} aria-label="Magnet: snap to open, high, low or close" title="Magnet: snap to open, high, low or close">
            <Icon name="magnet" />
          </button>
          <button className={ICON_BTN} aria-pressed={hideDrawings} onClick={() => setHideDrawings((h) => !h)} aria-label={hideDrawings ? "Show drawings" : "Hide drawings"} title={hideDrawings ? "Show drawings" : "Hide drawings"}>
            <Icon name={hideDrawings ? "eyeOff" : "eye"} />
          </button>
          <button className={ICON_BTN} onClick={clearDrawings} disabled={drawings.length === 0} aria-label="Remove all drawings" title="Remove all drawings (undo with Ctrl+Z)">
            <Icon name="trash" />
          </button>
        </div>

        {/* Tools of the open group */}
        {openGroup && <div className="fixed inset-0 z-30" onClick={() => setOpenGroup(null)} aria-hidden />}
        {openGroup &&
          TOOL_GROUPS.filter((g) => g.id === openGroup).map((g) => (
            <div key={g.id} role="menu" aria-label={g.label} className="absolute left-11 top-1 z-40 max-h-[calc(100%-0.5rem)] w-64 overflow-y-auto rounded-lg border border-line bg-raised p-1 shadow-xl">
              <p className="px-2.5 py-1.5 text-xs uppercase tracking-wide text-fg2">{g.label}</p>
              {g.tools.map((t) => (
                <button key={t.type} role="menuitemradio" aria-checked={tool === t.type} className="flex w-full items-center justify-between gap-3 rounded px-2.5 py-1.5 text-left text-sm hover:bg-surface" style={tool === t.type ? { color: "var(--accent)" } : undefined} onClick={() => pickTool(tool === t.type ? null : t.type)}>
                  <span>{t.label}</span>
                  {"key" in t && <span className="num text-xs text-fg2">Alt+{t.key}</span>}
                </button>
              ))}
              {g.id === "notes" && (
                <div className="mt-1 grid grid-cols-8 gap-0.5 border-t border-line p-1.5" role="group" aria-label="Emoji to place">
                  {EMOJI.map((em) => (
                    <button key={em} className="rounded p-0.5 text-base hover:bg-surface aria-pressed:bg-surface" aria-pressed={tool === "emoji" && drawEmoji === em} aria-label={`Place ${em}`} onClick={() => { setDrawEmoji(em); pickTool("emoji"); }}>
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

        {/* Chart */}
        <div className="relative min-w-0 flex-1">
          <ChartPane
            ref={pane}
            forecast={forecast}
            tradeMarkers={btOpen ? tradeMarkers : null}
            candles={bars}
            seriesKey={`${ticker}:${timeframe}:${isIntraday(timeframe) && extendedHours}`}
            chartType={chartType}
            scale={scale}
            outputs={outputs}
            structure={structure}
            profileRows={profileStudy?.params.rows ?? null}
            earningsDates={earningsDates}
            drawings={shownDrawings}
            hideDrawings={hideDrawings}
            tool={tool}
            magnet={magnet}
            drawColor={drawColor}
            drawEmoji={drawEmoji}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onBeginEdit={beginEdit}
            onDrawingsChange={onDrawingsChange}
            onToolDone={toolDone}
            onHover={setHover}
            onLayout={setPaneTops}
          />

          {/* Legends */}
          <div className="pointer-events-none absolute left-2 top-1.5 z-10 flex max-w-[calc(100%-5rem)] flex-col gap-0.5 text-xs">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">
                {ticker} · {CHART_TIMEFRAME_LABEL[timeframe]}
              </span>
              {extQuote && (
                <span className="num rounded bg-raised/90 px-1" title={`Last ${extQuote.session === "pre" ? "pre-market" : "after-hours"} trade at ${new Date(extQuote.time).toLocaleString()}`}>
                  <span className="text-fg2">{extQuote.session === "pre" ? "Pre-market" : "After hours"}</span> {fmtPrice(extQuote.price)}{" "}
                  <span style={{ color: extQuote.change >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                    {extQuote.change >= 0 ? "+" : ""}
                    {extQuote.changePct.toFixed(2)}%
                  </span>
                </span>
              )}
              <span className="num flex flex-wrap gap-x-2" style={{ color: tone }}>
                <span>
                  <span className="text-fg2">O</span> {fmtPrice(bar.open)}
                </span>
                <span>
                  <span className="text-fg2">H</span> {fmtPrice(bar.high)}
                </span>
                <span>
                  <span className="text-fg2">L</span> {fmtPrice(bar.low)}
                </span>
                <span>
                  <span className="text-fg2">C</span> {fmtPrice(bar.close)}
                </span>
                <span>
                  {change >= 0 ? "+" : ""}
                  {change.toFixed(2)} ({changePct >= 0 ? "+" : ""}
                  {changePct.toFixed(2)}%)
                </span>
              </span>
              <span className="num text-fg2">
                {bar.date}
                {bar.session ? ` · ${bar.session === "pre" ? "pre-market" : "after hours"}` : ""}
              </span>
            </div>
            {overlayStudies.map(legendRow)}
            {paneRows.filter((r) => r.pane === null).map((r) => legendRow(r.out))}
          </div>
          {paneRows
            .filter((r) => r.pane !== null && paneTops[r.pane] !== undefined)
            .map((r) => (
              <div key={r.out.study.id} className="pointer-events-none absolute left-2 z-10 text-xs" style={{ top: paneTops[r.pane as number] + 4 }}>
                {legendRow(r.out)}
              </div>
            ))}

          {/* Intraday bars loading or failed */}
          {isIntraday(timeframe) && !intradayBars && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-surface/80 p-6">
              {intradayErr ? (
                <div className="max-w-md">
                  <ErrorState err={intradayErr} onRetry={loadIntraday} />
                </div>
              ) : (
                <p className="text-sm text-fg2">Loading {CHART_TIMEFRAME_LABEL[timeframe].toLowerCase()} bars…</p>
              )}
            </div>
          )}

          {/* Hint while placing a drawing */}
          {tool && (
            <div className="pointer-events-none absolute bottom-9 left-1/2 z-10 -translate-x-1/2 rounded-md border border-line bg-raised px-2.5 py-1 text-xs text-fg2">
              {TOOLS.find((t) => t.type === tool)?.label}: {placeHint(tool)} Esc cancels.
            </div>
          )}

          {/* Selected drawing */}
          {selected && !tool && (
            <div role="toolbar" aria-label="Selected drawing" className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-line bg-raised px-1.5 py-1 shadow-xl">
              {DRAW_COLORS.map((c) => (
                <button
                  key={c}
                  className="h-5 w-5 rounded-full border"
                  style={{ background: c, borderColor: selected.color === c ? "var(--text)" : "transparent" }}
                  aria-label={`Colour ${c}`}
                  aria-pressed={selected.color === c}
                  onClick={() => {
                    updateDrawing(selected.id, { color: c });
                    setDrawColor(c);
                  }}
                />
              ))}
              <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
              <button className={`${BAR_BTN} num`} onClick={() => updateDrawing(selected.id, { width: ((selected.width % 4) + 1) as Drawing["width"] })} title="Line width" aria-label={`Line width ${selected.width}, click to change`}>
                {selected.width}px
              </button>
              <button className={BAR_BTN} aria-pressed={Boolean(selected.dashed)} onClick={() => updateDrawing(selected.id, { dashed: !selected.dashed })} title="Dashed line">
                Dashed
              </button>
              {selected.type === "emoji" && (
                <select className="input h-7 w-14 py-0 text-sm" value={selected.text ?? EMOJI[0]} aria-label="Emoji" onChange={(e) => updateDrawing(selected.id, { text: e.target.value })}>
                  {EMOJI.map((em) => (
                    <option key={em} value={em}>
                      {em}
                    </option>
                  ))}
                </select>
              )}
              {TEXT_TOOLS.has(selected.type) && selected.type !== "emoji" && (
                <input
                  className="input h-7 w-32 py-0 text-xs"
                  value={selected.text ?? ""}
                  maxLength={120}
                  placeholder={selected.type === "text" ? "Note" : "Label"}
                  aria-label="Drawing text"
                  onChange={(e) => setDrawings((ds) => ds.map((d) => (d.id === selected.id ? { ...d, text: e.target.value } : d)))}
                />
              )}
              <button className={ICON_BTN} onClick={() => removeDrawing(selected.id)} aria-label="Delete drawing" title="Delete (Del)">
                <Icon name="trash" />
              </button>
            </div>
          )}

          {builder && <IndicatorBuilder bars={bars} initial={builder.initial} onSave={saveCustom} onClose={() => setBuilder(null)} />}

          {/* Indicator settings */}
          {editingStudy && (
            <div className="absolute inset-0 z-30 flex items-start justify-center bg-black/40 p-6" onClick={() => setEditing(null)}>
              <div role="dialog" aria-label={`${STUDY_DEFS[editingStudy.kind].name} settings`} className="w-72 rounded-lg border border-line bg-raised p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-sm font-semibold">{STUDY_DEFS[editingStudy.kind].name}</h3>
                <p className="mt-1 text-xs text-fg2">{STUDY_DEFS[editingStudy.kind].description}</p>
                <div className="mt-3 space-y-2.5">
                  {STUDY_DEFS[editingStudy.kind].params.map((p) => (
                    <label key={p.key} className="flex items-center justify-between gap-3 text-sm">
                      {p.label}
                      <input
                        type="number"
                        className="input num w-24 text-sm"
                        min={p.min}
                        max={p.max}
                        step={p.step ?? 1}
                        defaultValue={editingStudy.params[p.key]}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (e.target.value !== "" && Number.isFinite(v) && v >= p.min && v <= p.max) patchStudy(editingStudy.id, { params: { ...editingStudy.params, [p.key]: v } });
                        }}
                      />
                    </label>
                  ))}
                  <div className="flex items-center justify-between gap-3 text-sm">
                    Colour
                    <div className="flex flex-wrap justify-end gap-1">
                      {STUDY_COLORS.map((c) => (
                        <button key={c} className="h-5 w-5 rounded-full border" style={{ background: c, borderColor: editingStudy.color === c ? "var(--text)" : "transparent" }} aria-label={`Colour ${c}`} aria-pressed={editingStudy.color === c} onClick={() => patchStudy(editingStudy.id, { color: c })} />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex justify-between">
                  <button
                    className="btn text-xs"
                    onClick={() => {
                      removeStudy(editingStudy.id);
                      setEditing(null);
                    }}
                  >
                    Remove
                  </button>
                  <button className="btn btn-primary text-xs" onClick={() => setEditing(null)}>
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {tmOpen && plan && (
          <TimeMachinePanel
            ticker={ticker}
            plan={plan}
            onPlanChange={setPlan}
            onClose={() => {
              setTmOpen(false);
              setSelectedId(null);
            }}
            onResult={setTmResult}
            showOnChart={tmOnChart}
            onToggleChart={() => setTmOnChart((v) => !v)}
          />
        )}
        {btOpen && data && (
          <BacktestPanel ticker={ticker} daily={data.candles} timeframe={dailyTimeframe} onClose={() => setBtOpen(false)} onTrades={setTradeMarkers} onFocusTrade={(from, to) => pane.current?.focusDates(from, to)} />
        )}
        {aiOpen && <AiPanel ticker={ticker} timeframeLabel={TIMEFRAME_LABEL[dailyTimeframe]} getContext={getContext} onPlotLevels={plotLevels} onClose={() => setAiOpen(false)} />}
      </div>

      {upsell && <UpgradeDialog what={upsell} onClose={() => setUpsell(null)} />}
      {needWatch && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={() => setNeedWatch(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="need-watch-title" className="w-full max-w-sm rounded-xl border border-line bg-raised p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="need-watch-title" className="text-base font-semibold">
              Add {ticker} to your watchlist first
            </h2>
            <p className="mt-2 text-sm text-fg2">{needWatch.charAt(0).toUpperCase() + needWatch.slice(1)} works from data Tailwind stores for the stocks you follow. The chart, drawing tools, indicators and backtests work on any stock.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn" onClick={() => setNeedWatch(null)}>
                Not now
              </button>
              <Link href="/" className="btn btn-primary">
                Go to the portfolio
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Bottom bar */}
      <div className="flex items-center gap-1 border-t border-line px-2 py-0.5">
        <div role="group" aria-label="Range" className="flex overflow-x-auto">
          {(isIntraday(timeframe) ? INTRADAY_RANGES : RANGES).map(([label, n]) => (
            <button key={label} className={`${BAR_BTN} num h-7`} onClick={() => showRange(label, n)}>
              {label}
            </button>
          ))}
        </div>
        <p className="ml-auto hidden truncate text-[11px] text-fg2 md:block">
          {isIntraday(timeframe) && intraday?.source ? `${intraday.source}${intraday.regular && extendedHours ? " · shaded bars are pre-market and after hours" : ""} · ` : ""}
          Drawings and layout are saved in this browser · E marks an earnings date · Charts by{" "}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer" className="underline">
            TradingView Lightweight Charts™
          </a>
        </p>
      </div>
    </section>
  );
}
