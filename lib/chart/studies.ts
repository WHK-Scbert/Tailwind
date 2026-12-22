// Chart studies: the indicators a user can add to the chart, their settings and how each one is computed.
// Pure (no server imports): the chart renders these and the AI analysis route summarises the same numbers.
import { atr, bollinger, ema, macd, rsi, sma, stdDev, type Series } from "../indicators";
import { CDC_ZONE_COLOR, cdcActionZone } from "./cdc";
import { ichimoku, parabolicSar, rollingVwap, stochastic, supertrend, tsi, waveTrend } from "./moreIndicators";
import type { Candle } from "./types";
import type { CustomIndicator } from "./customIndicator";

export const STUDY_KINDS = ["sma", "ema", "bb", "volume", "rsi", "macd", "stddev", "atr", "structure", "vrvp", "cdc", "supertrend", "ichimoku", "vwap", "psar", "stoch", "wavetrend", "tsi", "custom"] as const;
export type StudyKind = (typeof STUDY_KINDS)[number];

export interface Study {
  id: string;
  kind: StudyKind;
  params: Record<string, number>;
  color: string;
  hidden?: boolean;
  /** kind "custom": the indicator the user made. Its code runs in a Web Worker, not in computeStudy. */
  custom?: CustomIndicator;
}

export interface ParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  default: number;
}

export interface StudyDef {
  kind: StudyKind;
  name: string;
  short: string;
  description: string;
  /** overlay: drawn on the price pane. pane: gets its own pane under the price. */
  placement: "overlay" | "pane";
  params: ParamDef[];
  /** More than one copy makes sense (several moving averages), or only one (volume). */
  multiple: boolean;
}

const length = (def: number, label = "Length"): ParamDef => ({ key: "length", label, min: 2, max: 500, default: def });

export const STUDY_DEFS: Record<StudyKind, StudyDef> = {
  sma: { kind: "sma", name: "Simple Moving Average", short: "SMA", description: "Average close over the last N bars.", placement: "overlay", params: [length(20)], multiple: true },
  ema: { kind: "ema", name: "Exponential Moving Average", short: "EMA", description: "Moving average that weights recent bars more.", placement: "overlay", params: [length(21)], multiple: true },
  bb: {
    kind: "bb",
    name: "Bollinger Bands",
    short: "BB",
    description: "A moving average with bands a set number of standard deviations away.",
    placement: "overlay",
    params: [length(20), { key: "mult", label: "Std dev", min: 0.5, max: 5, step: 0.1, default: 2 }],
    multiple: true,
  },
  volume: {
    kind: "volume",
    name: "Volume",
    short: "Vol",
    description: "Shares traded per bar, with an optional moving average.",
    placement: "overlay",
    params: [{ key: "ma", label: "MA length (0 = off)", min: 0, max: 200, default: 20 }],
    multiple: false,
  },
  rsi: { kind: "rsi", name: "Relative Strength Index", short: "RSI", description: "Momentum from 0 to 100. Above 70 is overbought, below 30 oversold.", placement: "pane", params: [length(14)], multiple: true },
  macd: {
    kind: "macd",
    name: "MACD",
    short: "MACD",
    description: "Difference between a fast and a slow EMA, with a signal line and histogram.",
    placement: "pane",
    params: [
      { key: "fast", label: "Fast", min: 2, max: 200, default: 12 },
      { key: "slow", label: "Slow", min: 3, max: 400, default: 26 },
      { key: "signal", label: "Signal", min: 2, max: 100, default: 9 },
    ],
    multiple: true,
  },
  stddev: { kind: "stddev", name: "Standard Deviation", short: "StdDev", description: "How far closes have strayed from their average: a measure of volatility.", placement: "pane", params: [length(20)], multiple: true },
  atr: { kind: "atr", name: "Average True Range", short: "ATR", description: "Average size of a bar's range, including gaps.", placement: "pane", params: [length(14)], multiple: true },
  structure: {
    kind: "structure",
    name: "Market Structure (BOS / CHoCH)",
    short: "Structure",
    description: "Swing highs and lows, with each Break of Structure and Change of Character marked.",
    placement: "overlay",
    params: [{ key: "length", label: "Swing length", min: 2, max: 50, default: 5 }],
    multiple: false,
  },
  cdc: {
    kind: "cdc",
    name: "CDC Action Zone",
    short: "CDC",
    description: "Fast and slow EMAs of the OHLC4 price colour each bar: green buy zone, red sell zone, blue and yellow for the turns in between. Marks Buy on the first green bar after a sell, and Sell on the first red bar after a buy.",
    placement: "overlay",
    params: [
      { key: "fast", label: "Fast EMA", min: 2, max: 200, default: 12 },
      { key: "slow", label: "Slow EMA", min: 3, max: 400, default: 26 },
      { key: "smooth", label: "Smoothing", min: 1, max: 20, default: 1 },
    ],
    multiple: false,
  },
  vrvp: {
    kind: "vrvp",
    name: "Volume Profile (visible range)",
    short: "VPVR",
    description: "Volume traded at each price for the bars on screen, with the point of control and value area.",
    placement: "overlay",
    params: [{ key: "rows", label: "Rows", min: 8, max: 120, default: 40 }],
    multiple: false,
  },
  supertrend: {
    kind: "supertrend",
    name: "Supertrend",
    short: "Supertrend",
    description: "A trailing line a multiple of the average true range from price. Green under price in an uptrend, red above it in a downtrend.",
    placement: "overlay",
    params: [
      { key: "length", label: "ATR length", min: 2, max: 100, default: 10 },
      { key: "mult", label: "Multiplier", min: 0.5, max: 10, step: 0.1, default: 3 },
    ],
    multiple: true,
  },
  ichimoku: {
    kind: "ichimoku",
    name: "Ichimoku Cloud",
    short: "Ichimoku",
    description: "Conversion and base lines, the two leading spans that form the cloud, and the lagging line. The cloud is drawn up to the last bar, not ahead of it.",
    placement: "overlay",
    params: [
      { key: "conversion", label: "Conversion", min: 2, max: 100, default: 9 },
      { key: "base", label: "Base", min: 2, max: 200, default: 26 },
      { key: "span", label: "Leading span B", min: 2, max: 400, default: 52 },
      { key: "shift", label: "Displacement", min: 1, max: 100, default: 26 },
    ],
    multiple: false,
  },
  vwap: {
    kind: "vwap",
    name: "VWAP (rolling)",
    short: "VWAP",
    description: "Volume-weighted average price over the last N bars: the average price paid, counting busy bars more.",
    placement: "overlay",
    params: [length(20)],
    multiple: true,
  },
  psar: {
    kind: "psar",
    name: "Parabolic SAR",
    short: "SAR",
    description: "Dots that trail price and speed up as the trend runs. Dots under price: uptrend. Dots above: downtrend.",
    placement: "overlay",
    params: [
      { key: "step", label: "Step", min: 0.01, max: 0.2, step: 0.01, default: 0.02 },
      { key: "max", label: "Maximum", min: 0.05, max: 1, step: 0.01, default: 0.2 },
    ],
    multiple: false,
  },
  stoch: {
    kind: "stoch",
    name: "Stochastic",
    short: "Stoch",
    description: "Where the close sits in the recent high-low range, 0 to 100. Above 80 is overbought, below 20 oversold.",
    placement: "pane",
    params: [length(14), { key: "k", label: "%K smoothing", min: 1, max: 20, default: 3 }, { key: "d", label: "%D smoothing", min: 1, max: 20, default: 3 }],
    multiple: true,
  },
  wavetrend: {
    kind: "wavetrend",
    name: "WaveTrend",
    short: "WT",
    description: "Momentum oscillator built from the distance between price and its average. Above 60 is stretched up, below -60 stretched down; watch the two lines cross.",
    placement: "pane",
    params: [
      { key: "channel", label: "Channel length", min: 2, max: 100, default: 10 },
      { key: "average", label: "Average length", min: 2, max: 100, default: 21 },
    ],
    multiple: false,
  },
  tsi: {
    kind: "tsi",
    name: "True Strength Index",
    short: "TSI",
    description: "Twice-smoothed momentum from -100 to 100, with a signal line. Above zero the trend is up.",
    placement: "pane",
    params: [
      { key: "long", label: "Long length", min: 2, max: 100, default: 25 },
      { key: "short", label: "Short length", min: 2, max: 100, default: 13 },
      { key: "signal", label: "Signal", min: 2, max: 100, default: 13 },
    ],
    multiple: false,
  },
  custom: { kind: "custom", name: "Custom indicator", short: "Custom", description: "An indicator you wrote with Claude.", placement: "pane", params: [], multiple: true },
};

/** Colours handed out to new studies, in order. */
export const STUDY_COLORS = ["#8ea2ff", "#fbbf24", "#a78bfa", "#2dd4bf", "#f472b6", "#fb923c", "#a3e635", "#e879f9"];

let seq = 0;
export function newId(prefix: string) {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function makeStudy(kind: StudyKind, existing: Study[], params: Record<string, number> = {}): Study {
  const def = STUDY_DEFS[kind];
  const used = new Set(existing.map((s) => s.color));
  const color = STUDY_COLORS.find((c) => !used.has(c)) ?? STUDY_COLORS[existing.length % STUDY_COLORS.length];
  return { id: newId(kind), kind, params: { ...Object.fromEntries(def.params.map((p) => [p.key, p.default])), ...params }, color };
}

export const DEFAULT_STUDIES = (): Study[] => {
  const out: Study[] = [];
  out.push(makeStudy("volume", out));
  out.push(makeStudy("sma", out, { length: 20 }));
  out.push(makeStudy("sma", out, { length: 50 }));
  out.push(makeStudy("rsi", out));
  out.push(makeStudy("macd", out));
  return out;
};

/** Volume is part of the plain chart, so it does not count against a plan's indicator limit. */
export const countsAsIndicator = (s: Pick<Study, "kind">) => s.kind !== "volume";

/** Cut a set of studies down to what a plan allows: the first `limit` indicators, and custom ones only with the paid tools. */
export function fitStudies(studies: Study[], limit: number, customAllowed: boolean): Study[] {
  let n = 0;
  return studies.filter((s) => {
    if (!countsAsIndicator(s)) return true;
    if (s.kind === "custom" && !customAllowed) return false;
    return ++n <= limit;
  });
}

/** Clamp stored or user-typed settings to each parameter's allowed range. */
export function sanitizeStudy(s: Study): Study {
  const def = STUDY_DEFS[s.kind];
  const params: Record<string, number> = {};
  for (const p of def.params) {
    const raw = Number(s.params?.[p.key]);
    const v = Number.isFinite(raw) ? raw : p.default;
    const clamped = Math.min(p.max, Math.max(p.min, v));
    params[p.key] = p.step && p.step < 1 ? Math.round(clamped * 100) / 100 : Math.round(clamped);
  }
  return { ...s, params };
}

export function studyTitle(s: Study): string {
  const def = STUDY_DEFS[s.kind];
  if (s.kind === "custom") return s.custom?.name ?? "Custom";
  if (s.kind === "volume") return "Vol";
  if (s.kind === "structure") return `Structure ${s.params.length}`;
  if (s.kind === "vrvp") return `VPVR ${s.params.rows}`;
  if (s.kind === "ichimoku") return `Ichimoku ${s.params.conversion}, ${s.params.base}, ${s.params.span}`;
  if (s.kind === "cdc") return `CDC ${s.params.fast}, ${s.params.slow}`;
  return `${def.short} ${def.params.map((p) => s.params[p.key]).join(", ")}`;
}

export interface Plot {
  key: string;
  label: string;
  color: string;
  style: "line" | "histogram" | "dashed" | "dots";
  values: Series;
  /** Per-bar colours for histograms, or per-point colours for lines. */
  colors?: (string | null)[];
}

export interface StudyMarker {
  index: number;
  position: "above" | "below";
  color: string;
  text: string;
  shape: "arrowUp" | "arrowDown";
}

export interface StudyOutput {
  study: Study;
  plots: Plot[];
  /** Fixed guide lines (RSI 30 and 70, MACD zero). */
  guides?: number[];
  /** Colours for the price bars themselves (CDC Action Zone), one per bar. */
  barColors?: (string | null)[];
  /** Signals marked on the price bars. */
  markers?: StudyMarker[];
  /** Where to draw it, when that is not fixed by the kind (custom indicators). */
  placement?: "overlay" | "pane";
}

/** Overlay on the price bars, or a pane of its own. */
export function placementOf(o: StudyOutput): "overlay" | "pane" {
  return o.placement ?? STUDY_DEFS[o.study.kind].placement;
}

/** The plots of a custom indicator from the series its code returned. */
export function customOutput(study: Study, series: (number | null)[][] | null): StudyOutput {
  const ind = study.custom;
  if (!ind) return { study, plots: [] };
  const plots: Plot[] = (series ?? []).slice(0, ind.plots.length).map((values, i) => ({ key: `p${i}`, label: ind.plots[i].name, color: i === 0 ? study.color : ind.plots[i].color, style: ind.plots[i].style, values }));
  return { study, plots, guides: ind.pane === "pane" ? ind.guides : undefined, placement: ind.pane };
}

export const UP = "#34d399";
export const DOWN = "#fb7185";

/** Compute the series a study plots. Studies drawn by the canvas layer (structure, vrvp) return no plots. */
export function computeStudy(study: Study, candles: Candle[]): StudyOutput {
  const closes = candles.map((c) => c.close);
  const p = study.params;
  const c = study.color;
  switch (study.kind) {
    case "custom":
      return customOutput(study, null);
    case "sma":
      return { study, plots: [{ key: "v", label: "SMA", color: c, style: "line", values: sma(closes, p.length) }] };
    case "ema":
      return { study, plots: [{ key: "v", label: "EMA", color: c, style: "line", values: ema(closes, p.length) }] };
    case "bb": {
      const b = bollinger(closes, p.length, p.mult);
      return {
        study,
        plots: [
          { key: "upper", label: "Upper", color: c, style: "line", values: b.upper },
          { key: "middle", label: "Basis", color: c, style: "dashed", values: b.middle },
          { key: "lower", label: "Lower", color: c, style: "line", values: b.lower },
        ],
      };
    }
    case "volume": {
      const vols = candles.map((x) => x.volume);
      const plots: Plot[] = [{ key: "v", label: "Vol", color: c, style: "histogram", values: vols, colors: candles.map((x) => (x.close >= x.open ? UP : DOWN) + "66") }];
      if (p.ma >= 2) plots.push({ key: "ma", label: `MA ${p.ma}`, color: c, style: "line", values: sma(vols, p.ma) });
      return { study, plots };
    }
    case "rsi":
      return { study, plots: [{ key: "v", label: "RSI", color: c, style: "line", values: rsi(closes, p.length) }], guides: [70, 30] };
    case "macd": {
      const m = macd(closes, p.fast, Math.max(p.slow, p.fast + 1), p.signal);
      return {
        study,
        plots: [
          { key: "hist", label: "Hist", color: c, style: "histogram", values: m.histogram, colors: m.histogram.map((v) => (v === null ? null : (v >= 0 ? UP : DOWN) + "99")) },
          { key: "macd", label: "MACD", color: c, style: "line", values: m.macd },
          { key: "signal", label: "Signal", color: "#fbbf24", style: "line", values: m.signal },
        ],
        guides: [0],
      };
    }
    case "stddev":
      return { study, plots: [{ key: "v", label: "StdDev", color: c, style: "line", values: stdDev(closes, p.length) }] };
    case "atr":
      return { study, plots: [{ key: "v", label: "ATR", color: c, style: "line", values: atr(candles, p.length) }] };
    case "cdc": {
      const r = cdcActionZone(candles, p.fast, p.slow, p.smooth);
      const trend = r.fast.map((f, i) => (f === null || r.slow[i] === null ? null : f > r.slow[i]! ? UP : DOWN));
      return {
        study,
        plots: [
          { key: "fast", label: "Fast", color: UP, style: "line", values: r.fast, colors: trend },
          { key: "slow", label: "Slow", color: c, style: "line", values: r.slow },
        ],
        barColors: r.zone.map((z) => (z ? CDC_ZONE_COLOR[z] : null)),
        markers: r.signals.map((sg) =>
          sg.side === "buy"
            ? { index: sg.index, position: "below" as const, color: CDC_ZONE_COLOR.green, text: "Buy", shape: "arrowUp" as const }
            : { index: sg.index, position: "above" as const, color: CDC_ZONE_COLOR.red, text: "Sell", shape: "arrowDown" as const },
        ),
      };
    }
    case "supertrend": {
      const r = supertrend(candles, p.length, p.mult);
      return { study, plots: [{ key: "v", label: "Supertrend", color: c, style: "line", values: r.line, colors: r.up.map((u) => (u === null ? null : u ? UP : DOWN)) }] };
    }
    case "ichimoku": {
      const r = ichimoku(candles, p.conversion, p.base, p.span, p.shift);
      return {
        study,
        plots: [
          { key: "tenkan", label: "Conversion", color: "#38bdf8", style: "line", values: r.tenkan },
          { key: "kijun", label: "Base", color: "#f472b6", style: "line", values: r.kijun },
          { key: "spanA", label: "Span A", color: UP, style: "line", values: r.spanA },
          { key: "spanB", label: "Span B", color: DOWN, style: "line", values: r.spanB },
          { key: "chikou", label: "Lagging", color: c, style: "dashed", values: r.chikou },
        ],
      };
    }
    case "vwap":
      return { study, plots: [{ key: "v", label: "VWAP", color: c, style: "line", values: rollingVwap(candles, p.length) }] };
    case "psar": {
      const r = parabolicSar(candles, p.step, Math.max(p.max, p.step));
      return { study, plots: [{ key: "v", label: "SAR", color: c, style: "dots", values: r.sar, colors: r.up.map((u) => (u === null ? null : u ? UP : DOWN)) }] };
    }
    case "stoch": {
      const r = stochastic(candles, p.length, p.k, p.d);
      return { study, plots: [{ key: "k", label: "%K", color: c, style: "line", values: r.k }, { key: "d", label: "%D", color: "#fbbf24", style: "line", values: r.d }], guides: [80, 20] };
    }
    case "wavetrend": {
      const r = waveTrend(candles, p.channel, p.average);
      return { study, plots: [{ key: "wt1", label: "WT1", color: c, style: "line", values: r.wt1 }, { key: "wt2", label: "WT2", color: "#fbbf24", style: "dashed", values: r.wt2 }], guides: [60, 0, -60] };
    }
    case "tsi": {
      const r = tsi(closes, p.long, p.short, p.signal);
      return { study, plots: [{ key: "tsi", label: "TSI", color: c, style: "line", values: r.tsi }, { key: "signal", label: "Signal", color: "#fbbf24", style: "line", values: r.signal }], guides: [0] };
    }
    default:
      return { study, plots: [] };
  }
}
