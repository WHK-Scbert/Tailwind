"use client";
// Field-by-field editor for a strategy formula: direction, entry and exit rules, stops and targets.
import { CDC_ZONE_LABEL } from "@/lib/chart/cdc";
import { CDC_ZONES, checkStrategy, RULE_TYPES, ruleText, SOURCE_HELP, SOURCES, type Operand, type Rule, type RuleSet, type Source, type Strategy } from "@/lib/backtest/formula";

const SOURCE_LABEL: Record<Source, string> = {
  number: "Number",
  close: "Close",
  open: "Open",
  high: "High",
  low: "Low",
  volume: "Volume",
  sma: "SMA",
  ema: "EMA",
  rsi: "RSI",
  macd: "MACD line",
  macd_signal: "MACD signal",
  macd_hist: "MACD histogram",
  bb_upper: "Bollinger upper",
  bb_middle: "Bollinger middle",
  bb_lower: "Bollinger lower",
  atr: "ATR",
  highest_high: "Highest high (prior N)",
  lowest_low: "Lowest low (prior N)",
  change_pct: "% change over N",
  volume_sma: "Average volume",
  cdc_fast: "CDC fast EMA",
  cdc_slow: "CDC slow EMA",
};
const RULE_LABEL: Record<(typeof RULE_TYPES)[number], string> = {
  compare: "Compare",
  crosses_above: "Crosses above",
  crosses_below: "Crosses below",
  rising: "Rising",
  falling: "Falling",
  cdc_zone: "CDC zone",
};

const FIELDS: Record<Source, ("length" | "length2" | "length3" | "mult")[]> = {
  number: [],
  close: [],
  open: [],
  high: [],
  low: [],
  volume: [],
  sma: ["length"],
  ema: ["length"],
  rsi: ["length"],
  macd: ["length", "length2", "length3"],
  macd_signal: ["length", "length2", "length3"],
  macd_hist: ["length", "length2", "length3"],
  bb_upper: ["length", "mult"],
  bb_middle: ["length", "mult"],
  bb_lower: ["length", "mult"],
  atr: ["length"],
  highest_high: ["length"],
  lowest_low: ["length"],
  change_pct: ["length"],
  volume_sma: ["length"],
  cdc_fast: ["length", "length2"],
  cdc_slow: ["length", "length2"],
};
const FIELD_LABEL = { length: "Length", length2: "Slow", length3: "Signal", mult: "× SD" };
const DEFAULT_LENGTH: Partial<Record<Source, number>> = { sma: 20, ema: 20, highest_high: 20, lowest_low: 20, change_pct: 10 };

export const blankOperand = (source: Source = "close"): Operand => ({ source, length: DEFAULT_LENGTH[source] ?? null, length2: null, length3: null, mult: null, value: source === "number" ? 0 : null, offset: null, pct: null });
export const blankRule = (): Rule => ({ type: "compare", left: blankOperand("close"), op: ">", right: blankOperand("sma"), bars: null, zones: null });

const numOrNull = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const INPUT = "input num h-7 py-0 text-xs";

function OperandEditor({ o, onChange, label }: { o: Operand; onChange: (o: Operand) => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <select className="input h-7 min-w-0 max-w-full py-0 text-xs" aria-label={`${label} source`} title={SOURCE_HELP[o.source]} value={o.source} onChange={(e) => onChange(blankOperand(e.target.value as Source))}>
        {SOURCES.map((s) => (
          <option key={s} value={s}>
            {SOURCE_LABEL[s]}
          </option>
        ))}
      </select>
      {o.source === "number" ? (
        <input type="number" step="any" className={`${INPUT} w-20`} aria-label={`${label} value`} value={o.value ?? ""} onChange={(e) => onChange({ ...o, value: numOrNull(e.target.value) })} />
      ) : (
        <>
          {FIELDS[o.source].map((f) => (
            <input
              key={f}
              type="number"
              step={f === "mult" ? 0.1 : 1}
              min={f === "mult" ? 0.1 : 1}
              className={`${INPUT} w-14`}
              aria-label={`${label} ${FIELD_LABEL[f]}`}
              title={FIELD_LABEL[f]}
              placeholder={FIELD_LABEL[f]}
              value={o[f] ?? ""}
              onChange={(e) => onChange({ ...o, [f]: numOrNull(e.target.value) })}
            />
          ))}
          <label className="flex items-center gap-1 text-[11px] text-fg2" title="Bars ago: 0 is this bar">
            ago
            <input type="number" min={0} className={`${INPUT} w-12`} aria-label={`${label} bars ago`} value={o.offset ?? ""} placeholder="0" onChange={(e) => onChange({ ...o, offset: numOrNull(e.target.value) })} />
          </label>
          <label className="flex items-center gap-1 text-[11px] text-fg2" title="Shift this value by a percent: 10 is 10% above it, -5 is 5% below">
            ±%
            <input type="number" step="any" className={`${INPUT} w-14`} aria-label={`${label} percent shift`} value={o.pct ?? ""} placeholder="0" onChange={(e) => onChange({ ...o, pct: numOrNull(e.target.value) })} />
          </label>
        </>
      )}
    </div>
  );
}

function RuleEditor({ rule, onChange, onRemove, n, group }: { rule: Rule; onChange: (r: Rule) => void; onRemove: () => void; n: number; group: string }) {
  const name = `${group} rule ${n}`;
  const setType = (type: Rule["type"]) =>
    onChange({
      type,
      left: type === "cdc_zone" ? null : (rule.left ?? blankOperand("close")),
      right: type === "compare" || type === "crosses_above" || type === "crosses_below" ? (rule.right ?? blankOperand("sma")) : null,
      op: type === "compare" ? (rule.op ?? ">") : null,
      bars: type === "rising" || type === "falling" ? (rule.bars ?? 1) : null,
      zones: type === "cdc_zone" ? (rule.zones?.length ? rule.zones : ["green"]) : null,
    });
  return (
    <li className="space-y-1.5 rounded-md border border-line p-2">
      <div className="flex items-center gap-1.5">
        <span className="num text-[11px] text-fg3">{n}</span>
        <select className="input h-7 py-0 text-xs" aria-label={`${name} type`} value={rule.type} onChange={(e) => setType(e.target.value as Rule["type"])}>
          {RULE_TYPES.map((t) => (
            <option key={t} value={t}>
              {RULE_LABEL[t]}
            </option>
          ))}
        </select>
        <button type="button" className="btn ml-auto h-7 px-2 py-0 text-xs" onClick={onRemove} aria-label={`Remove ${name}`}>
          Remove
        </button>
      </div>
      {rule.type === "cdc_zone" ? (
        <div className="flex flex-wrap gap-1">
          {CDC_ZONES.map((z) => {
            const on = rule.zones?.includes(z) ?? false;
            return (
              <button
                key={z}
                type="button"
                className="btn h-auto min-h-6 whitespace-normal px-2 py-1 text-[11px]"
                aria-pressed={on}
                onClick={() => onChange({ ...rule, zones: on ? (rule.zones ?? []).filter((x) => x !== z) : [...(rule.zones ?? []), z] })}
              >
                {CDC_ZONE_LABEL[z]}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {rule.left && <OperandEditor label={`${name} left`} o={rule.left} onChange={(left) => onChange({ ...rule, left })} />}
          {rule.type === "compare" && (
            <select className="input h-7 py-0 text-xs" aria-label={`${name} comparison`} value={rule.op ?? ">"} onChange={(e) => onChange({ ...rule, op: e.target.value as Rule["op"] })}>
              {[">", "<", ">=", "<="].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          )}
          {(rule.type === "rising" || rule.type === "falling") && (
            <label className="flex items-center gap-1 text-xs text-fg2">
              than
              <input type="number" min={1} className={`${INPUT} w-14`} value={rule.bars ?? ""} onChange={(e) => onChange({ ...rule, bars: numOrNull(e.target.value) })} />
              bars ago
            </label>
          )}
          {rule.right && <OperandEditor label={`${name} right`} o={rule.right} onChange={(right) => onChange({ ...rule, right })} />}
        </>
      )}
      <p className="break-words text-[11px] text-fg2">{ruleText(rule)}</p>
    </li>
  );
}

function RuleSetEditor({ title, set, onChange }: { title: string; set: RuleSet; onChange: (s: RuleSet) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="flex w-full items-center gap-2 text-xs uppercase tracking-wide text-fg2">
        {title}
        <select className="input ml-auto h-6 py-0 text-[11px] normal-case" aria-label={`${title}: how rules combine`} value={set.match} onChange={(e) => onChange({ ...set, match: e.target.value as RuleSet["match"] })}>
          <option value="all">all rules</option>
          <option value="any">any rule</option>
        </select>
      </legend>
      <ol className="space-y-1.5">
        {set.rules.map((r, i) => (
          <RuleEditor key={i} n={i + 1} group={title} rule={r} onChange={(nr) => onChange({ ...set, rules: set.rules.map((x, j) => (j === i ? nr : x)) })} onRemove={() => onChange({ ...set, rules: set.rules.filter((_, j) => j !== i) })} />
        ))}
      </ol>
      <button type="button" className="btn h-7 py-0 text-xs" onClick={() => onChange({ ...set, rules: [...set.rules, blankRule()] })} disabled={set.rules.length >= 12}>
        + Add rule
      </button>
    </fieldset>
  );
}

export function StrategyEditor({ value, onChange }: { value: Strategy; onChange: (s: Strategy) => void }) {
  const errors = checkStrategy(value);
  const pctField = (key: "stop_loss_pct" | "take_profit_pct" | "trailing_stop_pct" | "max_bars_held", label: string, unit: string) => (
    <label className="flex items-center justify-between gap-2 text-xs">
      {label}
      <span className="flex items-center gap-1">
        <input type="number" min={0} step="any" className={`${INPUT} w-20 text-right`} placeholder="off" value={value[key] ?? ""} onChange={(e) => onChange({ ...value, [key]: numOrNull(e.target.value) })} />
        <span className="w-6 text-fg2">{unit}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-2 text-xs">
        Direction
        <select className="input h-7 py-0 text-xs" value={value.direction} onChange={(e) => onChange({ ...value, direction: e.target.value as Strategy["direction"] })}>
          <option value="long">Buy (long)</option>
          <option value="short">Sell short</option>
        </select>
      </label>
      <RuleSetEditor title="Enter when" set={value.entry} onChange={(entry) => onChange({ ...value, entry })} />
      <RuleSetEditor title="Exit when" set={value.exit} onChange={(exit) => onChange({ ...value, exit })} />
      <div className="space-y-1.5 rounded-md border border-line p-2">
        {pctField("stop_loss_pct", "Stop loss", "%")}
        {pctField("take_profit_pct", "Take profit", "%")}
        {pctField("trailing_stop_pct", "Trailing stop", "%")}
        {pctField("max_bars_held", "Close after", "bars")}
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc space-y-0.5 pl-4 text-xs" style={{ color: "var(--neg-mid)" }}>
          {errors.slice(0, 6).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
