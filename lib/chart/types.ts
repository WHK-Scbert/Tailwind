// Shared chart types. Pure (no server imports): used by client components, the API route and tests.

export interface Candle {
  /**
   * Trading day, YYYY-MM-DD. For weekly and monthly bars, the first trading day of the period.
   * Intraday bars add the start time on the exchange's clock: "YYYY-MM-DD HH:MM". Both forms sort as
   * text, so a daily anchor and an intraday bar can be compared directly.
   */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Intraday bars outside the regular session: pre-market or after hours. Absent for regular bars. */
  session?: "pre" | "post";
}

/** Timeframes built from daily candles. Backtests and AI analysis work on these. */
export const TIMEFRAMES = ["D", "W", "M"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const TIMEFRAME_LABEL: Record<Timeframe, string> = { D: "Daily", W: "Weekly", M: "Monthly" };

/** Intraday timeframes, fetched on demand from the data provider. */
export const INTRADAY_TIMEFRAMES = ["1m", "5m", "15m", "30m", "1h", "4h"] as const;
export type IntradayTimeframe = (typeof INTRADAY_TIMEFRAMES)[number];
/** Every timeframe the chart offers, shortest first. */
export const CHART_TIMEFRAMES = [...INTRADAY_TIMEFRAMES, ...TIMEFRAMES] as const;
export type ChartTimeframe = (typeof CHART_TIMEFRAMES)[number];
export const CHART_TIMEFRAME_LABEL: Record<ChartTimeframe, string> = {
  "1m": "1 minute",
  "5m": "5 minutes",
  "15m": "15 minutes",
  "30m": "30 minutes",
  "1h": "1 hour",
  "4h": "4 hours",
  ...TIMEFRAME_LABEL,
};
export const isIntraday = (tf: ChartTimeframe): tf is IntradayTimeframe => (INTRADAY_TIMEFRAMES as readonly string[]).includes(tf);
/** Bar intervals the provider serves. 4-hour bars are built from 1-hour bars. */
export const INTRADAY_INTERVALS = ["1m", "5m", "15m", "30m", "1h"] as const;
export type IntradayInterval = (typeof INTRADAY_INTERVALS)[number];
export const intervalFor = (tf: IntradayTimeframe): IntradayInterval => (tf === "4h" ? "1h" : tf);
export const INTERVAL_MINUTES: Record<IntradayInterval, number> = { "1m": 1, "5m": 5, "15m": 15, "30m": 30, "1h": 60 };

/** Pre- or after-market price while the regular session is closed. */
export interface ExtendedQuote {
  session: "pre" | "post";
  price: number;
  change: number;
  changePct: number;
  /** ISO time of the last extended-hours trade. */
  time: string;
}

/** A point anchored to a bar and a price, so drawings survive zooming and timeframe changes. */
export interface Anchor {
  date: string;
  price: number;
  /** Bars to the right of `date`. Whole numbers reach past the last bar (forecasts, targets); fractions keep freehand strokes smooth. */
  shift?: number;
}

/**
 * Every drawing tool, grouped as on the toolbar. `points` is the number of anchors the tool needs:
 * 0 means any number (finish with a double click or Enter), -1 a freehand stroke (press, drag, release).
 * `long` and `short` are placed with one click and hold three anchors: entry, target, stop.
 */
export const TOOL_GROUPS = [
  {
    id: "lines",
    label: "Lines",
    tools: [
      { type: "trend", label: "Trend line", points: 2, key: "T" },
      { type: "ray", label: "Ray", points: 2 },
      { type: "extended", label: "Extended line", points: 2 },
      { type: "infoline", label: "Info line", points: 2 },
      { type: "angle", label: "Trend angle", points: 2 },
      { type: "hline", label: "Horizontal line", points: 1, key: "H" },
      { type: "hray", label: "Horizontal ray", points: 1 },
      { type: "vline", label: "Vertical line", points: 1, key: "V" },
      { type: "cross", label: "Cross line", points: 1 },
      { type: "channel", label: "Parallel channel", points: 3 },
      { type: "regression", label: "Regression trend", points: 2 },
      { type: "flattop", label: "Flat top / bottom", points: 3 },
    ],
  },
  {
    id: "pitchfork",
    label: "Pitchforks",
    tools: [
      { type: "pitchfork", label: "Pitchfork", points: 3 },
      { type: "schiff", label: "Schiff pitchfork", points: 3 },
      { type: "modschiff", label: "Modified Schiff pitchfork", points: 3 },
      { type: "pitchfan", label: "Pitchfan", points: 3 },
    ],
  },
  {
    id: "fib",
    label: "Fibonacci and Gann",
    tools: [
      { type: "fib", label: "Fibonacci retracement", points: 2, key: "F" },
      { type: "fibext", label: "Trend-based Fibonacci extension", points: 3 },
      { type: "fibchannel", label: "Fibonacci channel", points: 3 },
      { type: "fibtime", label: "Fibonacci time zones", points: 2 },
      { type: "fibfan", label: "Fibonacci speed resistance fan", points: 2 },
      { type: "fibcircle", label: "Fibonacci circles", points: 2 },
      { type: "fibarc", label: "Fibonacci speed resistance arcs", points: 2 },
      { type: "fibspiral", label: "Fibonacci spiral", points: 2 },
      { type: "fibwedge", label: "Fibonacci wedge", points: 3 },
      { type: "fibtrendtime", label: "Trend-based Fibonacci time", points: 3 },
      { type: "gannfan", label: "Gann fan", points: 2 },
      { type: "gannbox", label: "Gann box", points: 2 },
    ],
  },
  {
    id: "patterns",
    label: "Patterns",
    tools: [
      { type: "xabcd", label: "XABCD pattern", points: 5 },
      { type: "abcd", label: "ABCD pattern", points: 4 },
      { type: "cypher", label: "Cypher pattern", points: 5 },
      { type: "tripattern", label: "Triangle pattern", points: 4 },
      { type: "hs", label: "Head and shoulders", points: 7 },
      { type: "threedrives", label: "Three drives", points: 7 },
      { type: "elliott", label: "Elliott impulse wave (12345)", points: 6 },
      { type: "elliottabc", label: "Elliott correction wave (ABC)", points: 4 },
      { type: "cyclic", label: "Cyclic lines", points: 2 },
      { type: "timecycles", label: "Time cycles", points: 2 },
      { type: "sineline", label: "Sine line", points: 2 },
    ],
  },
  {
    id: "predict",
    label: "Prediction and measurement",
    tools: [
      { type: "long", label: "Long position", points: 1 },
      { type: "short", label: "Short position", points: 1 },
      { type: "forecast", label: "Forecast", points: 2 },
      { type: "barspattern", label: "Bars pattern", points: 3 },
      { type: "ghostfeed", label: "Ghost feed", points: 0 },
      { type: "measure", label: "Price range", points: 2, key: "M" },
      { type: "daterange", label: "Date range", points: 2 },
      { type: "dprange", label: "Date and price range", points: 2 },
      { type: "avwap", label: "Anchored VWAP", points: 1 },
      { type: "vprofile", label: "Fixed range volume profile", points: 2, key: "P" },
    ],
  },
  {
    id: "shapes",
    label: "Brushes and shapes",
    tools: [
      { type: "brush", label: "Brush", points: -1 },
      { type: "highlighter", label: "Highlighter", points: -1 },
      { type: "arrow", label: "Arrow", points: 2 },
      { type: "arrowup", label: "Arrow mark up", points: 1 },
      { type: "arrowdown", label: "Arrow mark down", points: 1 },
      { type: "rect", label: "Rectangle", points: 2, key: "R" },
      { type: "rotrect", label: "Rotated rectangle", points: 3 },
      { type: "ellipse", label: "Ellipse", points: 2 },
      { type: "circle", label: "Circle", points: 2 },
      { type: "triangle", label: "Triangle", points: 3 },
      { type: "polyline", label: "Polyline", points: 0 },
      { type: "path", label: "Path", points: 0 },
      { type: "arc", label: "Arc", points: 3 },
      { type: "curve", label: "Curve", points: 3 },
    ],
  },
  {
    id: "notes",
    label: "Text and notes",
    tools: [
      { type: "text", label: "Text", points: 1 },
      { type: "note", label: "Note", points: 1 },
      { type: "callout", label: "Callout", points: 2 },
      { type: "comment", label: "Comment", points: 1 },
      { type: "pricenote", label: "Price note", points: 2 },
      { type: "pricelabel", label: "Price label", points: 1 },
      { type: "signpost", label: "Signpost", points: 1 },
      { type: "flag", label: "Flag mark", points: 1 },
      { type: "emoji", label: "Emoji", points: 1 },
    ],
  },
] as const;

export type ToolGroupId = (typeof TOOL_GROUPS)[number]["id"];
export type DrawingType = (typeof TOOL_GROUPS)[number]["tools"][number]["type"];
export interface ToolDef {
  type: DrawingType;
  label: string;
  points: number;
  key?: string;
}
export const TOOLS: ToolDef[] = TOOL_GROUPS.flatMap((g) => g.tools as readonly ToolDef[]);
export const DRAWING_TYPES = TOOLS.map((t) => t.type) as [DrawingType, ...DrawingType[]];

export interface Drawing {
  id: string;
  type: DrawingType;
  points: Anchor[];
  color: string;
  width: 1 | 2 | 3 | 4;
  dashed?: boolean;
  text?: string;
  /** "ai": a level plotted from an AI analysis, replaced together. "tm": a Time Machine plan line, never saved. */
  source?: "ai" | "tm";
}

/** Anchors each drawing type needs before it is complete: see TOOL_GROUPS. */
export const POINTS_NEEDED = Object.fromEntries(TOOLS.map((t) => [t.type, t.points])) as Record<DrawingType, number>;

/** Tools that carry text the user can edit. */
export const TEXT_TOOLS: ReadonlySet<DrawingType> = new Set(["text", "hline", "note", "callout", "comment", "pricenote", "signpost", "emoji"]);
export const EMOJI = ["🚀", "🔥", "⭐", "✅", "❌", "⚠️", "💰", "🎯", "📈", "📉", "👍", "👎", "🐂", "🐻", "❓", "💎"];

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618] as const;

/** Price of a Fibonacci retracement level. Level 0 sits on the second anchor, level 1 on the first, as traders draw it. */
export function fibPrice(p1: number, p2: number, level: number) {
  return p2 + (p1 - p2) * level;
}
