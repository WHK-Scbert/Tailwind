"use client";
// Backtest side panel. The user keeps a list of strategies. A new one starts from their own words:
// Claude reads them, asks about anything vague or missing, then writes an exact formula the user
// can review and edit field by field. The test itself runs in the browser on the chart's bars.
import { useCallback, useEffect, useMemo, useState } from "react";
import { aggregateCandles } from "@/lib/chart/timeframe";
import { TIMEFRAME_LABEL, TIMEFRAMES, type Candle, type Timeframe } from "@/lib/chart/types";
import { BacktestError, runBacktest, type BacktestResult } from "@/lib/backtest/engine";
import { checkStrategy, strategyLines, type SavedStrategy, type Strategy } from "@/lib/backtest/formula";
import { api, ErrorState, type ApiErr } from "../States";
import { Icon, ICON_BTN } from "./icons";
import { StrategyEditor } from "./StrategyEditor";

export interface TradeMarker {
  date: string;
  position: "above" | "below";
  color: string;
  text: string;
  shape: "arrowUp" | "arrowDown";
}

interface Question {
  question: string;
  why: string;
  options: string[];
}
type TranslateResponse = { status: "needs_answers"; questions: Question[]; strategy: null } | { status: "ready"; questions: []; strategy: Strategy };

interface Build {
  id: string | null;
  createdAt: string | null;
  name: string;
  description: string;
  answers: { question: string; answer: string }[];
  questions: Question[] | null;
  replies: string[];
  formula: Strategy | null;
  editFields: boolean;
  change: string;
}

const LOCAL_KEY = "tailwind.strategies.v1";
const EXAMPLES = [
  "Buy when the 20-day EMA crosses above the 50-day EMA, sell when it crosses back below.",
  "Buy when RSI drops below 30, sell when it goes above 55. Stop loss 8%.",
  "Buy on a breakout above the 20-day high, sell on the CDC red zone.",
];
const PERIODS: [string, number | null][] = [
  ["1Y", 1],
  ["2Y", 2],
  ["3Y", 3],
  ["5Y", 5],
  ["All", null],
];

const newStrategyId = () => `st-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });
const pct = (n: number | null, digits = 1) => (n === null || !Number.isFinite(n) ? "–" : `${n >= 0 ? "+" : ""}${n.toFixed(digits)}%`);
const shiftYears = (date: string, years: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
};

function readLocal(): SavedStrategy[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(LOCAL_KEY) ?? "[]");
    return Array.isArray(v) ? (v as SavedStrategy[]) : [];
  } catch {
    return [];
  }
}
function writeLocal(list: SavedStrategy[]) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked */
  }
}

interface Props {
  ticker: string;
  daily: Candle[];
  timeframe: Timeframe;
  onClose: () => void;
  /** Trades to mark on the chart, or null to clear them. */
  onTrades: (markers: TradeMarker[] | null) => void;
  /** Bring the chart to one trade, from its entry bar to its exit bar. */
  onFocusTrade?: (from: string, to: string) => void;
}

export function BacktestPanel({ ticker, daily, timeframe: chartTimeframe, onClose, onTrades, onFocusTrade }: Props) {
  const [list, setList] = useState<SavedStrategy[]>([]);
  const [durable, setDurable] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [build, setBuild] = useState<Build | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [lastCall, setLastCall] = useState<{ draftNow: boolean; previous: Strategy | null; description: string } | null>(null);

  const [timeframe, setTimeframe] = useState<Timeframe>(chartTimeframe);
  const [period, setPeriod] = useState<string>("3Y");
  const lastDate = daily[daily.length - 1]?.date ?? "";
  const firstDate = daily[0]?.date ?? "";
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [bankroll, setBankroll] = useState(10000);
  const [positionPct, setPositionPct] = useState(100);
  const [feePct, setFeePct] = useState(0.1);
  const [result, setResult] = useState<BacktestResult | null>(null);
  useEffect(() => setResult(null), [timeframe]);
  const [runErr, setRunErr] = useState<string | null>(null);
  const [showOnChart, setShowOnChart] = useState(true);
  // The trade row last clicked, by its place in result.trades; cleared when a new result arrives.
  const [picked, setPicked] = useState<{ result: BacktestResult; index: number } | null>(null);
  const pickTrade = (index: number) => {
    if (!result) return;
    const t = result.trades[index];
    setPicked({ result, index });
    setShowOnChart(true);
    onFocusTrade?.(t.entryDate, t.exitDate);
  };

  // ----- saved strategies -----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await api<{ durable: boolean; strategies: SavedStrategy[] }>("/api/backtest/strategies");
      if (cancelled) return;
      const local = readLocal();
      if (r.ok && r.data.durable) {
        setDurable(true);
        // Strategies saved in this browser before the database was set up are carried over.
        const known = new Set(r.data.strategies.map((s) => s.id));
        const carry = local.filter((s) => !known.has(s.id));
        for (const s of carry) await api("/api/backtest/strategies", { method: "PUT", body: JSON.stringify({ strategy: s }) });
        const all = [...r.data.strategies, ...carry];
        setList(all);
        writeLocal(all);
        setSelectedId((id) => id ?? all[0]?.id ?? null);
      } else {
        setList(local);
        setSelectedId((id) => id ?? local[0]?.id ?? null);
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (loaded && !list.length && !build) setBuild(blankBuild());
  }, [loaded, list.length, build]);

  const selected = list.find((s) => s.id === selectedId) ?? null;
  const draftKey = build?.formula ? JSON.stringify(build.formula) : null;
  useEffect(() => {
    if (draftKey !== null) setResult(null);
  }, [draftKey]);

  const save = async () => {
    if (!build?.formula) return;
    const now = new Date().toISOString();
    const doc: SavedStrategy = {
      id: build.id ?? newStrategyId(),
      name: build.name.trim() || build.formula.name || "Untitled strategy",
      description: build.description,
      formula: { ...build.formula, name: build.name.trim() || build.formula.name },
      createdAt: build.createdAt ?? now,
      updatedAt: now,
    };
    setBusy(true);
    setErr(null);
    const r = await api<{ strategy: SavedStrategy }>("/api/backtest/strategies", { method: "PUT", body: JSON.stringify({ strategy: doc }) });
    setBusy(false);
    if (!r.ok) return setErr(r.err);
    const saved = r.data.strategy;
    const next = list.some((s) => s.id === saved.id) ? list.map((s) => (s.id === saved.id ? saved : s)) : [...list, saved];
    setList(next);
    writeLocal(next);
    setSelectedId(saved.id);
    setBuild(null);
    setResult(null);
    onTrades(null);
  };

  const remove = async () => {
    if (!selected || !window.confirm(`Delete the strategy "${selected.name}"? This cannot be undone.`)) return;
    const r = await api(`/api/backtest/strategies?id=${encodeURIComponent(selected.id)}`, { method: "DELETE" });
    if (!r.ok) return setErr(r.err);
    const next = list.filter((s) => s.id !== selected.id);
    setList(next);
    writeLocal(next);
    setSelectedId(next[0]?.id ?? null);
    setResult(null);
    onTrades(null);
  };

  // ----- Claude: questions, then a formula -----
  const translate = async (opts: { draftNow: boolean; previous: Strategy | null; description: string }, confirm = false) => {
    if (!build) return;
    const answers = [...build.answers, ...(build.questions ?? []).map((q, i) => ({ question: q.question, answer: build.replies[i] ?? "" })).filter((a) => a.answer.trim())];
    setBusy(true);
    setErr(null);
    setLastCall(opts);
    const r = await api<TranslateResponse>("/api/backtest/translate", {
      method: "POST",
      body: JSON.stringify({ description: opts.description, answers, previous: opts.previous, draftNow: opts.draftNow, confirm }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.err);
    const d = r.data;
    setBuild((b) =>
      b && {
        ...b,
        description: opts.description,
        answers,
        questions: d.status === "needs_answers" ? d.questions : null,
        replies: d.status === "needs_answers" ? d.questions.map(() => "") : [],
        formula: d.status === "ready" ? d.strategy : b.formula,
        name: d.status === "ready" && !b.name.trim() ? d.strategy.name : b.name,
        change: "",
      },
    );
  };

  // ----- run -----
  const range = useMemo(() => {
    if (period === "Custom") return { from: customFrom || firstDate, to: customTo || lastDate };
    const years = PERIODS.find(([k]) => k === period)?.[1] ?? null;
    return { from: years ? shiftYears(lastDate, years) : firstDate, to: lastDate };
  }, [period, customFrom, customTo, firstDate, lastDate]);

  // While building, the draft is tested; otherwise the selected saved strategy.
  const formulaToRun = build ? build.formula : (selected?.formula ?? null);
  const runnable = formulaToRun !== null && checkStrategy(formulaToRun).length === 0;
  const run = useCallback(() => {
    if (!formulaToRun) return;
    setRunErr(null);
    try {
      const bars = aggregateCandles(daily, timeframe);
      const r = runBacktest(bars, formulaToRun, { from: range.from, to: range.to, bankroll, positionPct, feePct });
      setResult(r);
    } catch (e) {
      setResult(null);
      setRunErr(e instanceof BacktestError ? e.message : `The backtest failed: ${(e as Error).message}`);
    }
  }, [formulaToRun, daily, timeframe, range, bankroll, positionPct, feePct]);

  useEffect(() => {
    if (!result || !showOnChart) return onTrades(null);
    const long = result.trades[0]?.side !== "short";
    onTrades(
      result.trades.flatMap((t) => [
        { date: t.entryDate, position: long ? "below" : "above", color: "#8ea2ff", text: long ? "B" : "S", shape: long ? "arrowUp" : "arrowDown" },
        { date: t.exitDate, position: long ? "above" : "below", color: t.pnl >= 0 ? "#34d399" : "#fb7185", text: `${t.returnPct >= 0 ? "+" : ""}${t.returnPct.toFixed(1)}%`, shape: long ? "arrowDown" : "arrowUp" },
      ]),
    );
  }, [result, showOnChart, onTrades]);
  useEffect(() => () => onTrades(null), [onTrades]);

  return (
    <aside className="absolute inset-y-0 right-0 z-20 flex w-full min-w-0 flex-col border-l border-line bg-surface [overflow-wrap:anywhere] sm:w-[420px] lg:static lg:z-auto" aria-label={`Backtest ${ticker}`}>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Icon name="backtest" /> Backtest
        </h3>
        <button className={ICON_BTN} onClick={onClose} aria-label="Close Backtest" title="Close">
          <Icon name="close" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {err && <ErrorState err={err} onRetry={() => setErr(null)} onConfirm={() => lastCall && translate(lastCall, true)} />}
        {build ? (
          <BuildView
            build={build}
            setBuild={setBuild}
            busy={busy}
            canCancel={list.length > 0}
            onCancel={() => {
              setBuild(null);
              setErr(null);
            }}
            onTranslate={translate}
            onSave={save}
          />
        ) : (
          <>
            <div className="flex items-end gap-1.5">
              <label className="min-w-0 flex-1 text-xs text-fg2">
                Strategy
                <select
                  className="input mt-1 h-8 w-full py-0 text-sm"
                  value={selectedId ?? ""}
                  onChange={(e) => {
                    setSelectedId(e.target.value);
                    setResult(null);
                  }}
                >
                  {list.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn h-8 py-0 text-xs" onClick={() => setBuild(blankBuild())}>
                + New
              </button>
            </div>
            {selected && (
              <section className="space-y-2 rounded-lg border border-line p-3 text-xs">
                <FormulaView s={selected.formula} />
                <div className="flex gap-1.5 pt-1">
                  <button className="btn h-7 py-0 text-xs" onClick={() => setBuild({ ...blankBuild(), id: selected.id, createdAt: selected.createdAt, name: selected.name, description: selected.description, formula: selected.formula })}>
                    Edit rules
                  </button>
                  <button className="btn ml-auto h-7 py-0 text-xs" onClick={remove}>
                    Delete
                  </button>
                </div>
              </section>
            )}
            {!durable && list.length > 0 && <p className="text-[11px] text-fg3">Strategies are saved in this browser only, because the site has no database set up.</p>}
          </>
        )}
        {(!build || build.formula) && (
          <>
            <fieldset className="space-y-2 rounded-lg border border-line p-3">
              <legend className="px-1 text-xs uppercase tracking-wide text-fg2">Test settings</legend>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Period">
                <span className="mr-1 text-xs text-fg2">Period</span>
                {[...PERIODS.map(([k]) => k), "Custom"].map((k) => (
                  <button key={k} className="btn num h-7 px-2 py-0 text-xs" aria-pressed={period === k} onClick={() => setPeriod(k)}>
                    {k}
                  </button>
                ))}
              </div>
              {period === "Custom" && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-fg2">
                    From
                    <input type="date" className="input mt-1 h-8 w-full py-0 text-sm" min={firstDate} max={lastDate} value={customFrom || firstDate} onChange={(e) => setCustomFrom(e.target.value)} />
                  </label>
                  <label className="text-xs text-fg2">
                    To
                    <input type="date" className="input mt-1 h-8 w-full py-0 text-sm" min={firstDate} max={lastDate} value={customTo || lastDate} onChange={(e) => setCustomTo(e.target.value)} />
                  </label>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Timeframe">
                <span className="mr-1 text-xs text-fg2">Timeframe</span>
                {TIMEFRAMES.map((t) => (
                  <button key={t} className="btn h-7 px-2 py-0 text-xs" aria-pressed={timeframe === t} onClick={() => setTimeframe(t)}>
                    {TIMEFRAME_LABEL[t]}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="col-span-2 text-xs text-fg2">
                  Starting bankroll ($)
                  <input type="number" min={1} className="input num mt-1 h-8 w-full py-0 text-sm" value={bankroll} onChange={(e) => setBankroll(Number(e.target.value) || 0)} />
                </label>
                <label className="text-xs text-fg2">
                  Position size (% of equity)
                  <input type="number" min={1} max={100} className="input num mt-1 h-8 w-full py-0 text-sm" value={positionPct} onChange={(e) => setPositionPct(Number(e.target.value) || 0)} />
                </label>
                <label className="text-xs text-fg2">
                  Fee per trade (%)
                  <input type="number" min={0} step={0.01} className="input num mt-1 h-8 w-full py-0 text-sm" value={feePct} onChange={(e) => setFeePct(Number(e.target.value) || 0)} />
                </label>
              </div>
              <p className="num text-[11px] text-fg3">
                {range.from} to {range.to} · data from {firstDate}
              </p>
            </fieldset>

            <button className="btn btn-primary w-full justify-center" disabled={!runnable} onClick={run}>
              <Icon name="backtest" /> {result ? "Run again" : build ? "Test this draft" : "Run backtest"}
            </button>
            {runErr && (
              <p role="alert" className="text-xs" style={{ color: "var(--neg-mid)" }}>
                {runErr}
              </p>
            )}
            {result && (
              <>
                <button className="btn w-full justify-center" aria-pressed={showOnChart} onClick={() => setShowOnChart((v) => !v)}>
                  {showOnChart ? "Hide trades on the chart" : "Show trades on the chart"}
                </button>
                <ResultView r={result} timeframe={timeframe} picked={picked?.result === result ? picked.index : null} onPick={onFocusTrade ? pickTrade : undefined} />
              </>
            )}
          </>
        )}
      </div>
      <p className="border-t border-line px-3 py-2 text-[11px] leading-snug text-fg2">
        Past results do not predict future ones. Trades fill at the next bar&apos;s open; no slippage beyond the fee. Not financial advice. Writing a strategy is a Claude API call; running the test is not.
      </p>
    </aside>
  );
}

function blankBuild(): Build {
  return { id: null, createdAt: null, name: "", description: "", answers: [], questions: null, replies: [], formula: null, editFields: false, change: "" };
}

function FormulaView({ s }: { s: Strategy }) {
  const lines = strategyLines(s);
  return (
    <div className="space-y-2">
      {s.summary ? <p className="text-fg">{s.summary}</p> : <p className="text-fg2">Edited by hand.</p>}
      <div>
        <p className="text-[11px] uppercase tracking-wide text-fg2">
          {s.direction === "long" ? "Buy" : "Sell short"} when {s.entry.rules.length > 1 ? (s.entry.match === "all" ? "all of" : "any of") : ""}
        </p>
        <ul className="list-disc pl-4">
          {lines.entry.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wide text-fg2">Exit on {s.exit.rules.length > 1 ? (s.exit.match === "all" ? "all of the rules, or" : "any of") : ""}</p>
        <ul className="list-disc pl-4">
          {lines.exit.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function BuildView({
  build,
  setBuild,
  busy,
  canCancel,
  onCancel,
  onTranslate,
  onSave,
}: {
  build: Build;
  setBuild: (fn: (b: Build | null) => Build | null) => void;
  busy: boolean;
  canCancel: boolean;
  onCancel: () => void;
  onTranslate: (o: { draftNow: boolean; previous: Strategy | null; description: string }) => void;
  onSave: () => void;
}) {
  const set = (patch: Partial<Build>) => setBuild((b) => b && { ...b, ...patch });
  const f = build.formula;
  const problems = f ? checkStrategy(f) : [];
  const answered = (build.replies ?? []).some((r) => r.trim());
  return (
    <section className="space-y-3" aria-label="Strategy builder">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">{build.id ? "Edit strategy" : "New strategy"}</h4>
        {canCancel && (
          <button className="btn h-7 py-0 text-xs" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      <label className="block text-xs text-fg2">
        Strategy name
        <input className="input mt-1 h-8 w-full py-0 text-sm" maxLength={80} placeholder={f ? f.name : "Optional: Claude suggests one"} value={build.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      {!f && (
        <>
          <label className="block text-xs text-fg2" htmlFor="bt-desc">
            Describe your rules in your own words
          </label>
          <textarea
            id="bt-desc"
            className="input w-full text-sm"
            rows={5}
            maxLength={4000}
            disabled={busy || !!build.questions}
            placeholder="When to buy, when to sell, and any stop loss or target."
            value={build.description}
            onChange={(e) => set({ description: e.target.value })}
          />
          {!build.description && (
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((x) => (
                <button key={x} className="max-w-full rounded-2xl border border-line px-2.5 py-1 text-left text-[11px] text-fg2 hover:border-accent" onClick={() => set({ description: x })}>
                  {x}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {build.questions && (
        <div className="space-y-3 rounded-lg border border-accent/40 bg-raised p-3">
          <p className="text-xs text-fg2">Claude needs a few details before it writes the rules:</p>
          {build.questions.map((q, i) => (
            <div key={i} className="space-y-1.5">
              <p className="text-sm font-medium">{q.question}</p>
              <p className="text-[11px] text-fg2">{q.why}</p>
              <div className="flex flex-wrap gap-1">
                {q.options.map((o) => (
                  <button key={o} className="btn h-auto min-h-6 max-w-full whitespace-normal break-words px-2 py-1 text-left text-[11px] leading-snug" aria-pressed={build.replies[i] === o} onClick={() => set({ replies: build.replies.map((r, j) => (j === i ? o : r)) })}>
                    {o}
                  </button>
                ))}
              </div>
              <input className="input h-8 w-full py-0 text-sm" placeholder="Or type your answer" aria-label={`Answer: ${q.question}`} value={build.replies[i] ?? ""} onChange={(e) => set({ replies: build.replies.map((r, j) => (j === i ? e.target.value : r)) })} />
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            <button className="btn btn-primary h-8 flex-1 justify-center py-0 text-xs" disabled={busy || !answered} onClick={() => onTranslate({ draftNow: false, previous: f, description: build.description })}>
              {busy ? "Claude is reading…" : "Send answers"}
            </button>
            <button className="btn h-8 py-0 text-xs" disabled={busy} onClick={() => onTranslate({ draftNow: true, previous: f, description: build.description })} title="Claude fills the gaps with stated defaults">
              Skip, use defaults
            </button>
          </div>
        </div>
      )}

      {!f && !build.questions && (
        <button className="btn btn-primary w-full justify-center" disabled={busy || !build.description.trim()} onClick={() => onTranslate({ draftNow: false, previous: null, description: build.description })}>
          {busy ? "Claude is reading your rules…" : "Check my rules with Claude"}
        </button>
      )}

      {f && (
        <div className="space-y-3">
          <div className="rounded-lg border border-line p-3 text-xs">
            <FormulaView s={f} />
            {f.assumptions.length > 0 && (
              <div className="mt-2">
                <p className="text-[11px] uppercase tracking-wide text-fg2">Claude assumed</p>
                <ul className="list-disc pl-4 text-fg2">
                  {f.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
            {f.unsupported.length > 0 && (
              <div className="mt-2" style={{ color: "var(--warn)" }}>
                <p className="text-[11px] uppercase tracking-wide">Left out (the backtester cannot test these)</p>
                <ul className="list-disc pl-4">
                  {f.unsupported.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex gap-1.5">
            <button className="btn h-7 flex-1 justify-center py-0 text-xs" aria-pressed={build.editFields} onClick={() => set({ editFields: !build.editFields })}>
              {build.editFields ? "Done editing fields" : "Edit the rules"}
            </button>
          </div>
          {build.editFields && <StrategyEditor value={f} onChange={(formula) => set({ formula: { ...formula, summary: "" } })} />}

          <div className="space-y-1.5">
            <label className="block text-xs text-fg2" htmlFor="bt-change">
              Or change it in words
            </label>
            <textarea id="bt-change" className="input w-full text-sm" rows={2} placeholder="e.g. add a 5% stop loss, and only buy when RSI is under 60" value={build.change} onChange={(e) => set({ change: e.target.value })} />
            <button
              className="btn h-7 w-full justify-center py-0 text-xs"
              disabled={busy || !build.change.trim()}
              onClick={() => onTranslate({ draftNow: false, previous: f, description: `${build.description}\n\nChange requested: ${build.change.trim()}`.slice(0, 4000) })}
            >
              {busy ? "Claude is updating the rules…" : "Update with Claude"}
            </button>
          </div>

          <button className="btn btn-primary w-full justify-center" disabled={busy || problems.length > 0} onClick={onSave}>
            Save strategy
          </button>
          {problems.length > 0 && <p className="text-xs text-neg">Fix the rules above before saving.</p>}
        </div>
      )}
    </section>
  );
}

function ResultView({ r, timeframe, picked, onPick }: { r: BacktestResult; timeframe: Timeframe; picked: number | null; onPick?: (index: number) => void }) {
  const good = r.returnPct >= 0;
  const stats: [string, string, string?][] = [
    ["Final equity", money(r.endEquity)],
    ["Return", pct(r.returnPct), good ? "var(--pos-mid)" : "var(--neg-mid)"],
    ["Buy and hold", pct(r.buyHoldPct)],
    ["Yearly (CAGR)", pct(r.cagrPct)],
    ["Max drawdown", r.maxDrawdownPct ? `−${r.maxDrawdownPct.toFixed(1)}%` : "0%"],
    ["Trades", String(r.trades.length)],
    ["Win rate", r.winRatePct === null ? "–" : `${r.winRatePct.toFixed(0)}%`],
    ["Profit factor", r.profitFactor === null ? "–" : r.profitFactor === Infinity ? "∞" : r.profitFactor.toFixed(2)],
    ["Average trade", pct(r.avgTradePct, 2)],
    ["Best / worst", `${pct(r.bestTradePct)} / ${pct(r.worstTradePct)}`],
    ["Time in market", `${r.exposurePct.toFixed(0)}%`],
    ["Fees paid", money(r.feesPaid)],
  ];
  return (
    <section className="space-y-3" aria-label="Backtest result">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
        {stats.map(([k, v, color]) => (
          <div key={k} className="flex items-baseline justify-between gap-2 border-b border-line/60 pb-1">
            <dt className="text-xs text-fg2">{k}</dt>
            <dd className="num text-right" style={color ? { color } : undefined}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <EquityCurve r={r} />
      <p className="num text-[11px] text-fg3">
        {r.from} to {r.to} · {r.bars} {TIMEFRAME_LABEL[timeframe].toLowerCase()} bars{r.openAtEnd ? " · last trade closed at the final bar" : ""}
      </p>
      {r.trades.length > 0 && onPick && <p className="text-[11px] text-fg3">Click a trade to see it on the chart.</p>}
      {r.trades.length > 0 ? (
        <div className="max-h-64 overflow-y-auto rounded-lg border border-line">
          <table className="w-full text-[11px]">
            <thead className="sticky top-0 bg-surface text-left text-fg2">
              <tr>
                <th className="px-2 py-1 font-normal">In</th>
                <th className="px-2 py-1 font-normal">Out</th>
                <th className="px-2 py-1 text-right font-normal">Return</th>
                <th className="px-2 py-1 font-normal">Why</th>
              </tr>
            </thead>
            <tbody className="num">
              {r.trades.map((t, index) => ({ t, index })).reverse().map(({ t, index }) => (
                <tr
                  key={index}
                  className={`border-t border-line/60 ${onPick ? "cursor-pointer hover:bg-raised focus-visible:bg-raised focus-visible:outline-none" : ""}`}
                  style={picked === index ? { background: "color-mix(in srgb, var(--accent) 16%, transparent)", boxShadow: "inset 2px 0 0 var(--accent)" } : undefined}
                  onClick={onPick ? () => onPick(index) : undefined}
                  onKeyDown={onPick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(index); } } : undefined}
                  tabIndex={onPick ? 0 : undefined}
                  aria-current={picked === index ? "true" : undefined}
                  title={onPick ? "Show this trade on the chart" : undefined}
                >
                  <td className="px-2 py-1">
                    {t.entryDate}
                    <div className="text-fg3">{t.entryPrice.toFixed(2)}</div>
                  </td>
                  <td className="px-2 py-1">
                    {t.exitDate}
                    <div className="text-fg3">{t.exitPrice.toFixed(2)}</div>
                  </td>
                  <td className="px-2 py-1 text-right" style={{ color: t.pnl >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                    {pct(t.returnPct)}
                    <div>{money(t.pnl)}</div>
                  </td>
                  <td className="px-2 py-1 text-fg2">{t.reason === "rule" ? "exit rule" : t.reason === "end" ? "test ended" : t.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-fg2">No trades: the entry rules were never true in this period.</p>
      )}
    </section>
  );
}

function EquityCurve({ r }: { r: BacktestResult }) {
  const W = 396;
  const H = 150;
  const pad = 6;
  const vals = r.curve.flatMap((p) => [p.equity, p.hold]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const n = r.curve.length;
  const x = (i: number) => pad + ((W - 2 * pad) * i) / Math.max(1, n - 1);
  const y = (v: number) => pad + ((hi - v) / (hi - lo || 1)) * (H - 2 * pad);
  const path = (k: "equity" | "hold") => r.curve.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Equity from ${money(r.startEquity)} to ${money(r.endEquity)}, against buy and hold`}>
        <line x1={pad} x2={W - pad} y1={y(r.startEquity)} y2={y(r.startEquity)} stroke="var(--text-3)" strokeDasharray="3 3" strokeWidth="0.8" />
        <path d={path("hold")} fill="none" stroke="var(--text-2)" strokeWidth="1" opacity="0.6" />
        <path d={path("equity")} fill="none" stroke="var(--accent)" strokeWidth="1.8" />
      </svg>
      <figcaption className="flex items-center gap-3 text-[11px] text-fg2">
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3" style={{ background: "var(--accent)" }} /> Strategy
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3" style={{ background: "var(--text-2)" }} /> Buy and hold
        </span>
      </figcaption>
    </figure>
  );
}
