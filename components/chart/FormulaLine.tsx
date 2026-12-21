"use client";
// A strategy formula written out as one line per side, for example
//   Buy when   MACD(12,26,9) crosses above MACD signal(12,26,9)  +  RSI(14) > 70  +  volume > avg volume(20) +10%
//   Sell when  trailing stop 20%
// Every number is a small box the user can type in, and every comparison can be switched.
// Without `onChange` the line is read-only.
import { useState, type ReactNode } from "react";
import { resolved, type Operand, type Rule, type RuleSet, type Strategy } from "@/lib/backtest/formula";

type Change<T> = ((next: T) => void) | undefined;

const show = (n: number | null) => (n === null ? "" : Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

/** A number inside the formula. Empty or unreadable text becomes null, which the checks then report. */
function Num({ value, onChange, label, signed = false }: { value: number | null; onChange: Change<number | null>; label: string; signed?: boolean }) {
  const text = signed && value !== null && value > 0 ? `+${show(value)}` : show(value);
  // What is being typed, kept as typed: "-" and "1." are steps on the way to a number.
  const [draft, setDraft] = useState<string | null>(null);
  if (!onChange) return <span className="num">{text}</span>;
  const shown = draft ?? text;
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      title={label}
      className="num rounded border border-line bg-transparent px-0.5 text-center text-xs font-semibold text-fg hover:border-accent focus:border-accent focus:outline-none"
      style={{ width: `${Math.max(2, shown.length) + 1.5}ch` }}
      value={shown}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const raw = e.target.value.trim().replace(/^\+/, "");
        if (raw === "") return onChange(null);
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

const NAME: Partial<Record<Operand["source"], string>> = {
  sma: "SMA",
  ema: "EMA",
  rsi: "RSI",
  atr: "ATR",
  macd: "MACD",
  macd_signal: "MACD signal",
  macd_hist: "MACD histogram",
  bb_upper: "upper Bollinger",
  bb_middle: "middle Bollinger",
  bb_lower: "lower Bollinger",
  highest_high: "highest high",
  lowest_low: "lowest low",
  change_pct: "% change",
  volume_sma: "avg volume",
  cdc_fast: "CDC fast EMA",
  cdc_slow: "CDC slow EMA",
};

function OperandParts({ o, onChange, label }: { o: Operand; onChange: Change<Operand>; label: string }) {
  const r = resolved(o);
  const set = (key: "length" | "length2" | "length3" | "mult" | "value" | "pct") => (onChange ? (v: number | null) => onChange({ ...o, [key]: v }) : undefined);
  if (o.source === "number") return <Num value={o.value} onChange={set("value")} label={`${label}: level`} />;

  let body: ReactNode;
  const len = <Num value={r.length || null} onChange={set("length")} label={`${label}: length in bars`} />;
  switch (o.source) {
    case "close":
    case "open":
    case "high":
    case "low":
    case "volume":
      body = o.source;
      break;
    case "macd":
    case "macd_signal":
    case "macd_hist":
      body = (
        <>
          {NAME[o.source]}({<Num value={r.length || null} onChange={set("length")} label={`${label}: MACD fast length`} />},
          {<Num value={r.length2 || null} onChange={set("length2")} label={`${label}: MACD slow length`} />},
          {<Num value={r.length3 || null} onChange={set("length3")} label={`${label}: MACD signal length`} />})
        </>
      );
      break;
    case "bb_upper":
    case "bb_middle":
    case "bb_lower":
      body = (
        <>
          {NAME[o.source]}({len},{<Num value={r.mult} onChange={set("mult")} label={`${label}: standard deviations`} />})
        </>
      );
      break;
    case "cdc_slow":
      body = (
        <>
          {NAME[o.source]}({<Num value={r.length2 || null} onChange={set("length2")} label={`${label}: slow length`} />})
        </>
      );
      break;
    default:
      body = (
        <>
          {NAME[o.source]}({len})
        </>
      );
  }
  return (
    <>
      {body}
      {r.pct !== 0 && (
        <>
          {" "}
          <Num value={o.pct} onChange={set("pct")} label={`${label}: percent above (+) or below (-) this value`} signed />%
        </>
      )}
      {r.offset > 0 && (
        <span className="text-fg2">
          {" "}
          {r.offset} bar{r.offset === 1 ? "" : "s"} ago
        </span>
      )}
    </>
  );
}

const OPS = [">", "<", ">=", "<="] as const;

function RuleParts({ rule, onChange, label }: { rule: Rule; onChange: Change<Rule>; label: string }) {
  if (rule.type === "cdc_zone") return <>CDC zone is {(rule.zones ?? []).join(" or ")}</>;
  const left = rule.left && <OperandParts o={rule.left} label={`${label}, left side`} onChange={onChange && ((l) => onChange({ ...rule, left: l }))} />;
  const right = rule.right && <OperandParts o={rule.right} label={`${label}, right side`} onChange={onChange && ((x) => onChange({ ...rule, right: x }))} />;
  if (rule.type === "compare") {
    return (
      <>
        {left}{" "}
        {onChange ? (
          <select
            aria-label={`${label}: comparison`}
            className="num cursor-pointer rounded border border-line bg-transparent px-0.5 text-xs font-semibold hover:border-accent focus:outline-none"
            value={rule.op ?? ">"}
            onChange={(e) => onChange({ ...rule, op: e.target.value as Rule["op"] })}
          >
            {OPS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : (
          <span className="num">{rule.op}</span>
        )}{" "}
        {right}
      </>
    );
  }
  if (rule.type === "crosses_above" || rule.type === "crosses_below") {
    const up = rule.type === "crosses_above";
    return (
      <>
        {left}{" "}
        {onChange ? (
          <button type="button" className="rounded border border-line px-1 text-xs hover:border-accent" title="Switch between cross up and cross down" onClick={() => onChange({ ...rule, type: up ? "crosses_below" : "crosses_above" })}>
            cross {up ? "up" : "down"}
          </button>
        ) : (
          <>cross {up ? "up" : "down"}</>
        )}{" "}
        {right}
      </>
    );
  }
  return (
    <>
      {left} {rule.type} over <Num value={rule.bars} onChange={onChange && ((bars) => onChange({ ...rule, bars }))} label={`${label}: bars`} /> bars
    </>
  );
}

const CHIP = "inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded-md border border-line bg-raised px-1.5 py-1 leading-tight";

function Side({ title, set, joiner, extra, onChange }: { title: string; set: RuleSet; joiner: string; extra: ReactNode[]; onChange: Change<RuleSet> }) {
  const chips: ReactNode[] = [
    ...set.rules.map((rule, i) => (
      <span key={`r${i}`} className={CHIP}>
        <RuleParts rule={rule} label={`${title} rule ${i + 1}`} onChange={onChange && ((next) => onChange({ ...set, rules: set.rules.map((x, j) => (j === i ? next : x)) }))} />
      </span>
    )),
    ...extra,
  ];
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-fg2">{title}</p>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
        {chips.length === 0 && <span className="text-fg2">nothing set</span>}
        {chips.map((chip, i) => (
          <span key={i} className="contents">
            {i > 0 && <span className="num text-fg2">{i < set.rules.length ? joiner : "or"}</span>}
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

export function FormulaLine({ value, onChange }: { value: Strategy; onChange?: (s: Strategy) => void }) {
  const stop = (key: "stop_loss_pct" | "take_profit_pct" | "trailing_stop_pct" | "max_bars_held", before: string, after: string) =>
    value[key] === null ? null : (
      <span key={key} className={CHIP}>
        {before} <Num value={value[key]} onChange={onChange && ((v) => onChange({ ...value, [key]: v }))} label={before} />
        {after}
      </span>
    );
  const stops = [stop("stop_loss_pct", "stop loss", "%"), stop("take_profit_pct", "take profit", "%"), stop("trailing_stop_pct", "trailing stop", "%"), stop("max_bars_held", "after", " bars")].filter(Boolean);
  return (
    <div className="space-y-2">
      <Side
        title={value.direction === "long" ? "Buy when" : "Sell short when"}
        set={value.entry}
        joiner={value.entry.match === "all" ? "+" : "or"}
        extra={[]}
        onChange={onChange && ((entry) => onChange({ ...value, entry }))}
      />
      <Side
        title={value.direction === "long" ? "Sell when" : "Buy back when"}
        set={value.exit}
        joiner={value.exit.match === "all" ? "+" : "or"}
        extra={stops}
        onChange={onChange && ((exit) => onChange({ ...value, exit }))}
      />
    </div>
  );
}
