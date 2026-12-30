// Stock screener: the fields a screen can filter on, the screen itself, and the code that runs it.
// Pure: shared by the server, the AI screen builder and client components. No server imports.
//
// Every figure is in the unit a person would type: percentages as percent (12.5 means 12.5%),
// market cap in billions of dollars, average volume in millions of shares, multiples as plain
// numbers (a P/E of 18 is 18). A missing figure is null, and a stock with a null in a filtered
// field does not pass that filter.
import { z } from "zod";

export interface ScreenerRow {
  ticker: string;
  name: string;
  sector: string;
  industry: string;
  /** Figures by field key. */
  v: Partial<Record<FieldKey, number | null>>;
  /** When each part was last fetched (ISO), or null when never. */
  quoteAt: string | null;
  detailAt: string | null;
}

export type Unit = "usd" | "billions" | "millions" | "pct" | "x" | "num" | "rating";
export type FieldGroup = "Overview" | "Valuation" | "Growth and profit" | "Balance sheet" | "Analysts" | "Technical";

export interface FieldDef {
  key: string;
  label: string;
  /** Short column header. */
  short: string;
  group: FieldGroup;
  unit: Unit;
  help: string;
  /** Needs the per-stock detail fetch (fundamentals or candles), so it fills in more slowly. */
  detail?: boolean;
}

export const FIELDS = [
  // Overview (batched quote)
  { key: "price", label: "Price", short: "Price", group: "Overview", unit: "usd", help: "Last price in US dollars." },
  { key: "changePct", label: "Change today", short: "Today", group: "Overview", unit: "pct", help: "Percent change since the previous close." },
  { key: "marketCapB", label: "Market cap", short: "Mkt cap", group: "Overview", unit: "billions", help: "Market value of all shares, in billions of dollars. Large cap is above 10, mega cap above 200." },
  { key: "avgVolumeM", label: "Average volume", short: "Avg vol", group: "Overview", unit: "millions", help: "Average shares traded a day over 3 months, in millions." },
  { key: "relVolume", label: "Relative volume", short: "Rel vol", group: "Overview", unit: "x", help: "Today's volume divided by the 3-month average. 2 means twice the usual." },
  { key: "dividendYield", label: "Dividend yield", short: "Yield", group: "Overview", unit: "pct", help: "Dividends paid over the last 12 months as a percent of the price." },
  { key: "beta", label: "Beta", short: "Beta", group: "Overview", unit: "num", help: "How much the stock moves with the market. 1 moves with it; above 1 swings more.", detail: true },
  // Valuation
  { key: "pe", label: "P/E (trailing)", short: "P/E", group: "Valuation", unit: "x", help: "Price over the last 12 months' earnings per share. Missing when earnings are negative." },
  { key: "forwardPe", label: "P/E (forward)", short: "Fwd P/E", group: "Valuation", unit: "x", help: "Price over analysts' estimate of next year's earnings per share." },
  { key: "peg", label: "PEG ratio", short: "PEG", group: "Valuation", unit: "x", help: "P/E divided by expected earnings growth. Under 1 is often read as cheap for its growth.", detail: true },
  { key: "ps", label: "Price to sales", short: "P/S", group: "Valuation", unit: "x", help: "Market cap over the last 12 months' revenue.", detail: true },
  { key: "pb", label: "Price to book", short: "P/B", group: "Valuation", unit: "x", help: "Price over book value per share." },
  { key: "evEbitda", label: "EV / EBITDA", short: "EV/EBITDA", group: "Valuation", unit: "x", help: "Enterprise value over EBITDA.", detail: true },
  { key: "fcfYield", label: "Free cash flow yield", short: "FCF yld", group: "Valuation", unit: "pct", help: "Free cash flow over the last 12 months as a percent of market cap.", detail: true },
  // Growth and profitability
  { key: "revenueGrowth", label: "Revenue growth", short: "Rev gr", group: "Growth and profit", unit: "pct", help: "Revenue growth of the latest quarter against the same quarter a year earlier.", detail: true },
  { key: "earningsGrowth", label: "Earnings growth", short: "EPS gr", group: "Growth and profit", unit: "pct", help: "Earnings growth of the latest quarter against the same quarter a year earlier.", detail: true },
  { key: "grossMargin", label: "Gross margin", short: "Gross m", group: "Growth and profit", unit: "pct", help: "Gross profit as a percent of revenue.", detail: true },
  { key: "operatingMargin", label: "Operating margin", short: "Op m", group: "Growth and profit", unit: "pct", help: "Operating income as a percent of revenue.", detail: true },
  { key: "profitMargin", label: "Net margin", short: "Net m", group: "Growth and profit", unit: "pct", help: "Net income as a percent of revenue.", detail: true },
  { key: "roe", label: "Return on equity", short: "ROE", group: "Growth and profit", unit: "pct", help: "Net income as a percent of shareholders' equity.", detail: true },
  // Balance sheet
  { key: "debtToEquity", label: "Debt to equity", short: "D/E", group: "Balance sheet", unit: "x", help: "Total debt over shareholders' equity. 1 means as much debt as equity.", detail: true },
  { key: "currentRatio", label: "Current ratio", short: "Current", group: "Balance sheet", unit: "x", help: "Current assets over current liabilities. Under 1 can mean tight short-term cash.", detail: true },
  { key: "payoutRatio", label: "Payout ratio", short: "Payout", group: "Balance sheet", unit: "pct", help: "Dividends as a percent of earnings.", detail: true },
  { key: "shortFloat", label: "Short interest", short: "Short", group: "Balance sheet", unit: "pct", help: "Shares sold short as a percent of the float.", detail: true },
  // Analysts
  { key: "analystRating", label: "Analyst rating", short: "Rating", group: "Analysts", unit: "rating", help: "Average analyst rating from 1 (strong buy) to 5 (strong sell).", detail: true },
  { key: "upsidePct", label: "Upside to target", short: "Upside", group: "Analysts", unit: "pct", help: "Percent from the price to the analysts' mean price target.", detail: true },
  { key: "analystCount", label: "Number of analysts", short: "Analysts", group: "Analysts", unit: "num", help: "Analysts with an opinion on the stock.", detail: true },
  // Technical
  { key: "rsi14", label: "RSI (14)", short: "RSI", group: "Technical", unit: "num", help: "Relative Strength Index over 14 days, 0 to 100. Under 30 is often called oversold, over 70 overbought.", detail: true },
  { key: "vsSma50", label: "Price vs 50-day average", short: "vs 50d", group: "Technical", unit: "pct", help: "Percent the price is above (positive) or below (negative) its 50-day moving average." },
  { key: "vsSma200", label: "Price vs 200-day average", short: "vs 200d", group: "Technical", unit: "pct", help: "Percent the price is above (positive) or below (negative) its 200-day moving average." },
  { key: "sma50vs200", label: "50-day vs 200-day average", short: "50/200", group: "Technical", unit: "pct", help: "Percent the 50-day average is above the 200-day. Positive is the 'golden cross' side, negative the 'death cross' side." },
  { key: "fromHigh", label: "From 52-week high", short: "From high", group: "Technical", unit: "pct", help: "Percent below the 52-week high (0 is at the high, -20 is 20% below it)." },
  { key: "fromLow", label: "From 52-week low", short: "From low", group: "Technical", unit: "pct", help: "Percent above the 52-week low." },
  { key: "perf1w", label: "Performance 1 week", short: "1W", group: "Technical", unit: "pct", help: "Price change over 5 trading days.", detail: true },
  { key: "perf1m", label: "Performance 1 month", short: "1M", group: "Technical", unit: "pct", help: "Price change over 21 trading days.", detail: true },
  { key: "perf3m", label: "Performance 3 months", short: "3M", group: "Technical", unit: "pct", help: "Price change over 63 trading days.", detail: true },
  { key: "perf6m", label: "Performance 6 months", short: "6M", group: "Technical", unit: "pct", help: "Price change over 126 trading days.", detail: true },
  { key: "perfYtd", label: "Performance year to date", short: "YTD", group: "Technical", unit: "pct", help: "Price change since the last close of last year.", detail: true },
  { key: "perf1y", label: "Performance 1 year", short: "1Y", group: "Technical", unit: "pct", help: "Price change over 52 weeks (252 trading days).", detail: true },
  { key: "volatility", label: "Volatility (30 days)", short: "Vol", group: "Technical", unit: "pct", help: "Standard deviation of daily returns over 30 days, annualized.", detail: true },
  { key: "atrPct", label: "ATR % of price", short: "ATR %", group: "Technical", unit: "pct", help: "Average true range over 14 days as a percent of the price: a typical day's move.", detail: true },
] as const satisfies readonly FieldDef[];

export type FieldKey = (typeof FIELDS)[number]["key"];
export const FIELD_KEYS = FIELDS.map((f) => f.key) as [FieldKey, ...FieldKey[]];
export const FIELD_BY_KEY: Record<FieldKey, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<FieldKey, FieldDef>;
export const FIELD_GROUPS: FieldGroup[] = ["Overview", "Valuation", "Growth and profit", "Balance sheet", "Analysts", "Technical"];

export function isFieldKey(k: unknown): k is FieldKey {
  return typeof k === "string" && k in FIELD_BY_KEY;
}

/** GICS sectors, as the universe names them. */
export const SECTORS = [
  "Communication Services",
  "Consumer Discretionary",
  "Consumer Staples",
  "Energy",
  "Financials",
  "Health Care",
  "Industrials",
  "Information Technology",
  "Materials",
  "Real Estate",
  "Utilities",
] as const;

// ---- The screen -------------------------------------------------------------------------

export const Filter = z.object({
  field: z.enum(FIELD_KEYS),
  min: z.number().nullable().describe("Lowest value allowed, inclusive, in the field's unit. Null for no lower limit."),
  max: z.number().nullable().describe("Highest value allowed, inclusive, in the field's unit. Null for no upper limit."),
});
export type Filter = z.infer<typeof Filter>;

export const Screen = z.object({
  sectors: z.array(z.enum(SECTORS)).describe("Keep only these sectors. Empty for every sector."),
  filters: z.array(Filter).describe("Every filter must pass (AND)."),
  sort: z.object({ field: z.enum(FIELD_KEYS), dir: z.enum(["asc", "desc"]) }),
});
export type Screen = z.infer<typeof Screen>;

export const MAX_FILTERS = 20;

export const EMPTY_SCREEN: Screen = { sectors: [], filters: [], sort: { field: "marketCapB", dir: "desc" } };

/** Problems with a screen, in words. Empty when it can run. */
export function checkScreen(s: Screen): string[] {
  const errors: string[] = [];
  if (s.filters.length > MAX_FILTERS) errors.push(`Use at most ${MAX_FILTERS} filters.`);
  s.filters.forEach((f, i) => {
    const name = FIELD_BY_KEY[f.field]?.label ?? f.field;
    if (f.min === null && f.max === null) errors.push(`filters[${i}] (${name}): set min, max or both.`);
    if (f.min !== null && f.max !== null && f.min > f.max) errors.push(`filters[${i}] (${name}): min ${f.min} is above max ${f.max}.`);
    for (const v of [f.min, f.max]) if (v !== null && !Number.isFinite(v)) errors.push(`filters[${i}] (${name}): not a number.`);
  });
  return errors;
}

export function parseScreen(v: unknown): Screen | null {
  const p = Screen.safeParse(v);
  return p.success && !checkScreen(p.data).length ? p.data : null;
}

export function passes(row: ScreenerRow, s: Screen): boolean {
  if (s.sectors.length && !(s.sectors as string[]).includes(row.sector)) return false;
  for (const f of s.filters) {
    const v = row.v[f.field];
    if (v === null || v === undefined || !Number.isFinite(v)) return false;
    if (f.min !== null && v < f.min) return false;
    if (f.max !== null && v > f.max) return false;
  }
  return true;
}

/** Rows that pass, sorted. Missing values sort last in either direction. */
export function runScreen(rows: ScreenerRow[], s: Screen): ScreenerRow[] {
  const out = rows.filter((r) => passes(r, s));
  const k = s.sort.field;
  const sign = s.sort.dir === "asc" ? 1 : -1;
  return out.sort((a, b) => {
    const x = a.v[k];
    const y = b.v[k];
    const xm = x === null || x === undefined;
    const ym = y === null || y === undefined;
    if (xm || ym) return xm === ym ? a.ticker.localeCompare(b.ticker) : xm ? 1 : -1;
    return x === y ? a.ticker.localeCompare(b.ticker) : (x - y) * sign;
  });
}

/** The filter in words: "P/E (trailing) 5 to 20", "RSI (14) under 30". */
export function describeFilter(f: Filter): string {
  const d = FIELD_BY_KEY[f.field];
  const fmt = (n: number) => formatValue(n, d.unit);
  if (f.min !== null && f.max !== null) return `${d.label} ${fmt(f.min)} to ${fmt(f.max)}`;
  if (f.min !== null) return `${d.label} at least ${fmt(f.min)}`;
  return `${d.label} at most ${fmt(f.max as number)}`;
}

export function formatValue(n: number | null | undefined, unit: Unit): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  const abs = Math.abs(n);
  switch (unit) {
    case "usd":
      return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case "billions":
      return abs >= 1000 ? `$${(n / 1000).toFixed(2)}T` : abs >= 1 ? `$${n.toFixed(abs >= 100 ? 0 : 1)}B` : `$${(n * 1000).toFixed(0)}M`;
    case "millions":
      return abs >= 1 ? `${n.toFixed(abs >= 100 ? 0 : 1)}M` : `${(n * 1000).toFixed(0)}K`;
    case "pct":
      return `${n.toFixed(abs >= 100 ? 0 : 1)}%`;
    case "x":
      return `${n.toFixed(abs >= 100 ? 0 : abs >= 10 ? 1 : 2)}`;
    case "rating":
      return n.toFixed(1);
    default:
      if (Number.isInteger(n)) return String(n);
      return abs >= 100 ? n.toFixed(0) : n.toFixed(abs >= 10 ? 1 : 2);
  }
}

/** Ready-made screens. The first word of each explains it on hover. */
export const PRESETS: { id: string; name: string; hint: string; screen: Screen }[] = [
  {
    id: "value",
    name: "Cheap and profitable",
    hint: "Forward P/E under 15, net margin above 10%, debt under equity",
    screen: { sectors: [], filters: [{ field: "forwardPe", min: 0, max: 15 }, { field: "profitMargin", min: 10, max: null }, { field: "debtToEquity", min: null, max: 1 }], sort: { field: "forwardPe", dir: "asc" } },
  },
  {
    id: "growth",
    name: "Fast growers",
    hint: "Revenue up 20%+ a year, earnings up 20%+, above the 200-day average",
    screen: { sectors: [], filters: [{ field: "revenueGrowth", min: 20, max: null }, { field: "earningsGrowth", min: 20, max: null }, { field: "vsSma200", min: 0, max: null }], sort: { field: "revenueGrowth", dir: "desc" } },
  },
  {
    id: "oversold",
    name: "Oversold large caps",
    hint: "RSI under 30, market cap above $50B",
    screen: { sectors: [], filters: [{ field: "rsi14", min: null, max: 30 }, { field: "marketCapB", min: 50, max: null }], sort: { field: "rsi14", dir: "asc" } },
  },
  {
    id: "dividend",
    name: "Dividend payers",
    hint: "Yield above 3%, payout under 80% of earnings",
    screen: { sectors: [], filters: [{ field: "dividendYield", min: 3, max: null }, { field: "payoutRatio", min: 0, max: 80 }], sort: { field: "dividendYield", dir: "desc" } },
  },
  {
    id: "highs",
    name: "Near 52-week highs",
    hint: "Within 3% of the high, 50-day above 200-day",
    screen: { sectors: [], filters: [{ field: "fromHigh", min: -3, max: null }, { field: "sma50vs200", min: 0, max: null }], sort: { field: "perf3m", dir: "desc" } },
  },
  {
    id: "quality",
    name: "Quality compounders",
    hint: "ROE above 20%, operating margin above 25%, revenue growing",
    screen: { sectors: [], filters: [{ field: "roe", min: 20, max: null }, { field: "operatingMargin", min: 25, max: null }, { field: "revenueGrowth", min: 5, max: null }], sort: { field: "roe", dir: "desc" } },
  },
  {
    id: "upside",
    name: "Analyst favourites",
    hint: "Rating 2 or better, 20%+ upside to target, 10+ analysts",
    screen: { sectors: [], filters: [{ field: "analystRating", min: null, max: 2 }, { field: "upsidePct", min: 20, max: null }, { field: "analystCount", min: 10, max: null }], sort: { field: "upsidePct", dir: "desc" } },
  },
  {
    id: "movers",
    name: "Unusual volume",
    hint: "Volume at least twice the usual today",
    screen: { sectors: [], filters: [{ field: "relVolume", min: 2, max: null }], sort: { field: "relVolume", dir: "desc" } },
  },
];

/** Column sets for the results table. */
export const VIEWS: { id: string; name: string; columns: FieldKey[] }[] = [
  { id: "overview", name: "Overview", columns: ["price", "changePct", "marketCapB", "pe", "forwardPe", "dividendYield", "revenueGrowth", "rsi14", "perf1y"] },
  { id: "valuation", name: "Valuation", columns: ["price", "marketCapB", "pe", "forwardPe", "peg", "ps", "pb", "evEbitda", "fcfYield"] },
  { id: "growth", name: "Growth and profit", columns: ["revenueGrowth", "earningsGrowth", "grossMargin", "operatingMargin", "profitMargin", "roe", "debtToEquity", "currentRatio"] },
  { id: "technical", name: "Technical", columns: ["price", "changePct", "rsi14", "vsSma50", "vsSma200", "fromHigh", "perf1m", "perf3m", "perfYtd", "relVolume"] },
  { id: "analysts", name: "Analysts", columns: ["price", "analystRating", "upsidePct", "analystCount", "shortFloat", "beta", "dividendYield"] },
];
