// Strategy formulas for the backtester. A formula is data, never code: Claude turns the user's
// words into this JSON, the checks below reject anything the engine cannot run, and the engine
// evaluates it bar by bar. Pure (no server imports): shared by the API route, the panel and tests.
import { z } from "zod";

export const SOURCES = [
  "number",
  "close",
  "open",
  "high",
  "low",
  "volume",
  "sma",
  "ema",
  "rsi",
  "macd",
  "macd_signal",
  "macd_hist",
  "bb_upper",
  "bb_middle",
  "bb_lower",
  "atr",
  "highest_high",
  "lowest_low",
  "change_pct",
  "volume_sma",
  "cdc_fast",
  "cdc_slow",
] as const;
export type Source = (typeof SOURCES)[number];

export const CDC_ZONES = ["green", "blue", "lightblue", "red", "orange", "yellow"] as const;

/** What each source means, shown to Claude and in the panel. */
export const SOURCE_HELP: Record<Source, string> = {
  number: "A fixed number in `value` (for example RSI level 30).",
  close: "Bar close.",
  open: "Bar open.",
  high: "Bar high.",
  low: "Bar low.",
  volume: "Bar volume.",
  sma: "Simple moving average of close over `length` bars.",
  ema: "Exponential moving average of close over `length` bars.",
  rsi: "RSI of close over `length` bars (default 14), 0 to 100.",
  macd: "MACD line. `length` fast (12), `length2` slow (26), `length3` signal (9).",
  macd_signal: "MACD signal line, same lengths as macd.",
  macd_hist: "MACD histogram (MACD minus signal), same lengths as macd.",
  bb_upper: "Upper Bollinger band: `length` (20) and `mult` standard deviations (2).",
  bb_middle: "Middle Bollinger band (SMA of `length`).",
  bb_lower: "Lower Bollinger band: `length` (20) and `mult` (2).",
  atr: "Average true range over `length` bars (14).",
  highest_high: "Highest high of the `length` bars before this one (this bar excluded), for breakouts.",
  lowest_low: "Lowest low of the `length` bars before this one (this bar excluded).",
  change_pct: "Percent change of close over the last `length` bars.",
  volume_sma: "Average volume over `length` bars.",
  cdc_fast: "CDC Action Zone fast EMA of OHLC4: `length` (12).",
  cdc_slow: "CDC Action Zone slow EMA of OHLC4: `length2` (26).",
};

const num = z.number().nullable();

export const Operand = z.object({
  source: z.enum(SOURCES),
  length: num.describe("Main lookback in bars, when the source takes one; null for the default."),
  length2: num.describe("Second length (MACD slow, CDC slow); null for the default."),
  length3: num.describe("Third length (MACD signal); null for the default."),
  mult: num.describe("Bollinger band width in standard deviations; null for 2."),
  value: num.describe("The number, only when source is number."),
  offset: num.describe("Bars ago: 0 or null is the current bar, 1 the bar before."),
  pct: num.describe("Shift this value by a percent: 10 means 10% above it, -5 means 5% below. Null for no shift. Use it for rules like volume 10% above its average."),
});
export type Operand = z.infer<typeof Operand>;

export const RULE_TYPES = ["compare", "crosses_above", "crosses_below", "rising", "falling", "cdc_zone"] as const;

export const Rule = z.object({
  type: z.enum(RULE_TYPES).describe("compare: left op right. crosses_above/below: left crosses right on this bar. rising/falling: left is higher/lower than `bars` bars ago. cdc_zone: the CDC Action Zone colour is one of `zones`."),
  left: Operand.nullable(),
  op: z.enum([">", "<", ">=", "<="]).nullable().describe("Only for compare."),
  right: Operand.nullable(),
  bars: num.describe("Only for rising/falling."),
  zones: z.array(z.enum(CDC_ZONES)).nullable().describe("Only for cdc_zone."),
});
export type Rule = z.infer<typeof Rule>;

const RuleSet = z.object({
  match: z.enum(["all", "any"]).describe("all: every rule must hold. any: one is enough."),
  rules: z.array(Rule),
});
export type RuleSet = z.infer<typeof RuleSet>;

export const Strategy = z.object({
  name: z.string().describe("Short name, a few words."),
  summary: z.string().describe("One or two plain sentences restating the rules, so the user can check them."),
  direction: z.enum(["long", "short"]),
  entry: RuleSet,
  exit: RuleSet.describe("Rules that close the trade. May be empty when stops, targets or a time limit close it."),
  stop_loss_pct: num.describe("Close when price moves this many percent against the entry. Null for none."),
  take_profit_pct: num.describe("Close when price moves this many percent in favour. Null for none."),
  trailing_stop_pct: num.describe("Close when price falls this many percent from the best price since entry. Null for none."),
  max_bars_held: num.describe("Close after this many bars. Null for no limit."),
  assumptions: z.array(z.string()).describe("Choices you made where the user's words were open (default lengths and so on)."),
  unsupported: z.array(z.string()).describe("Parts of the request this format cannot express (news, fundamentals, other tickers). Empty if none."),
});
export type Strategy = z.infer<typeof Strategy>;

/** A strategy as the user keeps it: their own words plus the formula Claude made from them. */
export interface SavedStrategy {
  id: string;
  name: string;
  description: string;
  formula: Strategy;
  createdAt: string;
  updatedAt: string;
}

const DEFAULTS: Partial<Record<Source, { length?: number; length2?: number; length3?: number; mult?: number }>> = {
  rsi: { length: 14 },
  macd: { length: 12, length2: 26, length3: 9 },
  macd_signal: { length: 12, length2: 26, length3: 9 },
  macd_hist: { length: 12, length2: 26, length3: 9 },
  bb_upper: { length: 20, mult: 2 },
  bb_middle: { length: 20, mult: 2 },
  bb_lower: { length: 20, mult: 2 },
  atr: { length: 14 },
  cdc_fast: { length: 12, length2: 26 },
  cdc_slow: { length: 12, length2: 26 },
  volume_sma: { length: 20 },
};
const NEEDS_LENGTH: Source[] = ["sma", "ema", "highest_high", "lowest_low", "change_pct"];

/** Lengths with defaults filled in. */
export function resolved(o: Operand) {
  const d = DEFAULTS[o.source] ?? {};
  return {
    length: Math.round(o.length ?? d.length ?? 0),
    length2: Math.round(o.length2 ?? d.length2 ?? 0),
    length3: Math.round(o.length3 ?? d.length3 ?? 0),
    mult: o.mult ?? d.mult ?? 2,
    offset: Math.max(0, Math.round(o.offset ?? 0)),
    // Strategies saved before this field existed have no pct at all.
    pct: o.source === "number" ? 0 : (o.pct ?? 0),
  };
}

/** Strategies saved before a field was added lack it. Fill those in so they still parse. */
export function fillStrategy(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const s = raw as { entry?: { rules?: unknown }; exit?: { rules?: unknown } };
  const operand = (o: unknown) => (o && typeof o === "object" ? { pct: null, ...(o as object) } : o);
  const side = (set: { rules?: unknown } | undefined) =>
    set && Array.isArray(set.rules)
      ? { ...set, rules: set.rules.map((r) => (r && typeof r === "object" ? { ...(r as object), left: operand((r as Rule).left), right: operand((r as Rule).right) } : r)) }
      : set;
  return { ...s, entry: side(s.entry), exit: side(s.exit) };
}

export const parseStrategy = (raw: unknown) => Strategy.safeParse(fillStrategy(raw));

const MAX_LEN = 500;

function checkOperand(o: Operand | null, where: string, errors: string[]) {
  if (!o) return errors.push(`${where} is missing.`);
  const r = resolved(o);
  if (o.source === "number") {
    if (o.value === null || !Number.isFinite(o.value)) errors.push(`${where}: source "number" needs a value.`);
    return;
  }
  if (NEEDS_LENGTH.includes(o.source) && !(r.length >= 1)) errors.push(`${where}: ${o.source} needs a length.`);
  for (const [k, v] of [["length", r.length], ["length2", r.length2], ["length3", r.length3]] as const) {
    if (v < 0 || v > MAX_LEN) errors.push(`${where}: ${k} must be between 1 and ${MAX_LEN}.`);
  }
  if (["macd", "macd_signal", "macd_hist"].includes(o.source) && r.length2 <= r.length) errors.push(`${where}: the MACD slow length must be longer than the fast one.`);
  if (["cdc_fast", "cdc_slow"].includes(o.source) && r.length2 <= r.length) errors.push(`${where}: the CDC slow length must be longer than the fast one.`);
  if (r.offset > MAX_LEN) errors.push(`${where}: offset is too large.`);
  if (r.mult <= 0 || r.mult > 10) errors.push(`${where}: mult must be between 0 and 10.`);
  if (!(r.pct > -100 && r.pct <= 1000)) errors.push(`${where}: pct must be between -100 and 1000.`);
}

function checkRule(rule: Rule, where: string, errors: string[]) {
  if (rule.type === "cdc_zone") {
    if (!rule.zones?.length) errors.push(`${where}: cdc_zone needs at least one zone.`);
    return;
  }
  checkOperand(rule.left, `${where}.left`, errors);
  if (rule.type === "compare") {
    if (!rule.op) errors.push(`${where}: compare needs op.`);
    checkOperand(rule.right, `${where}.right`, errors);
  } else if (rule.type === "crosses_above" || rule.type === "crosses_below") {
    checkOperand(rule.right, `${where}.right`, errors);
  } else if (!(rule.bars !== null && rule.bars >= 1 && rule.bars <= MAX_LEN)) {
    errors.push(`${where}: ${rule.type} needs bars between 1 and ${MAX_LEN}.`);
  }
}

/** Everything the engine needs to be true. Returns problems in words Claude can fix. */
export function checkStrategy(s: Strategy): string[] {
  const errors: string[] = [];
  if (!s.entry.rules.length) errors.push("entry needs at least one rule.");
  if (s.entry.rules.length > 12 || s.exit.rules.length > 12) errors.push("Use at most 12 rules each for entry and exit.");
  s.entry.rules.forEach((r, i) => checkRule(r, `entry.rules[${i}]`, errors));
  s.exit.rules.forEach((r, i) => checkRule(r, `exit.rules[${i}]`, errors));
  const pct = (v: number | null, k: string) => {
    if (v !== null && !(v > 0 && v < 100)) errors.push(`${k} must be between 0 and 100 (a percent), or null.`);
  };
  pct(s.stop_loss_pct, "stop_loss_pct");
  pct(s.take_profit_pct, "take_profit_pct");
  pct(s.trailing_stop_pct, "trailing_stop_pct");
  if (s.max_bars_held !== null && !(s.max_bars_held >= 1 && s.max_bars_held <= 5000)) errors.push("max_bars_held must be between 1 and 5000, or null.");
  if (!s.exit.rules.length && s.stop_loss_pct === null && s.take_profit_pct === null && s.trailing_stop_pct === null && s.max_bars_held === null) {
    errors.push("There is no way out of a trade: add exit rules, a stop, a target, a trailing stop or max_bars_held.");
  }
  return errors;
}

// ----- readable text -----

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

export function operandText(o: Operand | null): string {
  if (!o) return "?";
  const pct = resolved(o).pct;
  return pct ? `${baseText(o)} ${pct > 0 ? "+" : ""}${fmt(pct)}%` : baseText(o);
}

function baseText(o: Operand): string {
  const r = resolved(o);
  const ago = r.offset ? ` ${r.offset} bar${r.offset === 1 ? "" : "s"} ago` : "";
  switch (o.source) {
    case "number":
      return fmt(o.value ?? 0);
    case "close":
    case "open":
    case "high":
    case "low":
    case "volume":
      return (r.offset ? `${o.source}` : `the ${o.source}`) + ago;
    case "sma":
    case "ema":
    case "rsi":
    case "atr":
      return `${o.source.toUpperCase()}(${r.length})${ago}`;
    case "macd":
      return `MACD(${r.length},${r.length2},${r.length3})${ago}`;
    case "macd_signal":
      return `MACD signal(${r.length},${r.length2},${r.length3})${ago}`;
    case "macd_hist":
      return `MACD histogram(${r.length},${r.length2},${r.length3})${ago}`;
    case "bb_upper":
    case "bb_middle":
    case "bb_lower":
      return `${o.source.slice(3)} Bollinger band(${r.length}, ${fmt(r.mult)})${ago}`;
    case "highest_high":
      return `the highest high of the prior ${r.length} bars${ago}`;
    case "lowest_low":
      return `the lowest low of the prior ${r.length} bars${ago}`;
    case "change_pct":
      return `the ${r.length}-bar % change${ago}`;
    case "volume_sma":
      return `average volume(${r.length})${ago}`;
    case "cdc_fast":
      return `CDC fast EMA(${r.length})${ago}`;
    case "cdc_slow":
      return `CDC slow EMA(${r.length2})${ago}`;
  }
}

export function ruleText(r: Rule): string {
  switch (r.type) {
    case "compare":
      return `${operandText(r.left)} ${r.op ?? "?"} ${operandText(r.right)}`;
    case "crosses_above":
      return `${operandText(r.left)} crosses above ${operandText(r.right)}`;
    case "crosses_below":
      return `${operandText(r.left)} crosses below ${operandText(r.right)}`;
    case "rising":
      return `${operandText(r.left)} is higher than ${r.bars} bar${r.bars === 1 ? "" : "s"} ago`;
    case "falling":
      return `${operandText(r.left)} is lower than ${r.bars} bar${r.bars === 1 ? "" : "s"} ago`;
    case "cdc_zone":
      return `CDC Action Zone is ${(r.zones ?? []).join(" or ")}`;
  }
}

/** The formula as short lines of text. */
export function strategyLines(s: Strategy): { entry: string[]; exit: string[] } {
  const exit = s.exit.rules.map(ruleText);
  if (s.stop_loss_pct !== null) exit.push(`stop loss ${fmt(s.stop_loss_pct)}%`);
  if (s.take_profit_pct !== null) exit.push(`take profit ${fmt(s.take_profit_pct)}%`);
  if (s.trailing_stop_pct !== null) exit.push(`trailing stop ${fmt(s.trailing_stop_pct)}%`);
  if (s.max_bars_held !== null) exit.push(`after ${fmt(s.max_bars_held)} bars`);
  return { entry: s.entry.rules.map(ruleText), exit };
}
