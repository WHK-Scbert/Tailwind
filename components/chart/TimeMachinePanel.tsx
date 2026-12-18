"use client";
// Time Machine side panel. The plan (entry, stop, target) is drawn on the chart as three lines the
// user can drag; this panel edits the same plan, runs the replays on the server and shows the odds,
// a fan chart of the replayed session, the history and Claude's write-up.
import { useEffect, useRef, useState } from "react";
import { splitLevels } from "@/lib/chart/context";
import type { TimeMachineResult } from "@/lib/chart/timemachine";
import { Markdown } from "../Markdown";
import { ErrorState, type ApiErr } from "../States";
import { Icon, ICON_BTN } from "./icons";

export interface PlanPrices {
  entry: number;
  stop: number;
  target: number;
}

type Result = TimeMachineResult & { dataSource: string };
type StreamEvent = { t: "result" | "text" | "error" | "done"; v?: unknown };

const ENTRY_TIMES = Array.from({ length: 76 }, (_, i) => 9 * 60 + 35 + i * 5).map(hm);
const EXIT_TIMES = Array.from({ length: 73 }, (_, i) => 10 * 60 + i * 5).map(hm);
function hm(m: number) {
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
const label12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const minutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const pctFmt = (n: number) => `${n.toFixed(1)}%`;

interface Props {
  ticker: string;
  plan: PlanPrices;
  onPlanChange: (p: PlanPrices) => void;
  onClose: () => void;
  /** Called with each new result (null while running), so the chart can draw the replays. */
  onResult?: (r: TimeMachineResult | null) => void;
  /** Whether the replays are drawn on the chart. */
  showOnChart?: boolean;
  onToggleChart?: () => void;
}

export function TimeMachinePanel({ ticker, plan, onPlanChange, onClose, onResult, showOnChart = true, onToggleChart }: Props) {
  const [entryTime, setEntryTime] = useState("10:00");
  const [until, setUntil] = useState("16:00");
  const [seed, setSeed] = useState(19);
  const [explain, setExplain] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const [text, setText] = useState("");
  const [running, setRunning] = useState<"sim" | "claude" | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [ranFor, setRanFor] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => onResult?.(result), [result, onResult]);

  const side = plan.stop < plan.entry && plan.entry < plan.target ? "long" : plan.target < plan.entry && plan.entry < plan.stop ? "short" : null;
  const risk = Math.abs(plan.entry - plan.stop);
  const r = risk > 0 ? Math.abs(plan.target - plan.entry) / risk : 0;
  const planKey = `${plan.entry}|${plan.stop}|${plan.target}|${entryTime}|${until}|${seed}`;
  const stale = ranFor !== null && ranFor !== planKey;

  const setR = (mult: number) => {
    if (!side) return;
    onPlanChange({ ...plan, target: round2(plan.entry + (side === "long" ? 1 : -1) * risk * mult) });
  };
  const flip = () => onPlanChange({ entry: plan.entry, stop: round2(2 * plan.entry - plan.stop), target: round2(2 * plan.entry - plan.target) });

  const run = async (confirm = false, withClaude = explain) => {
    abort.current?.abort();
    const ctrl = (abort.current = new AbortController());
    setErr(null);
    setText("");
    setResult(null);
    setRunning("sim");
    setRanFor(planKey);
    try {
      const res = await fetch(`/api/stocks/${encodeURIComponent(ticker)}/timemachine`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan: { ...plan, entryTime, until, seed }, explain: withClaude, confirm }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const e = (await res.json().catch(() => ({ error: `Request failed (HTTP ${res.status}).` }))) as ApiErr;
        if (e.kind === "config" && withClaude) {
          // Claude is not set up: still show the numbers, which need no key.
          setNote("Claude is not set up (no ANTHROPIC_API_KEY), so this shows the numbers without a write-up.");
          abort.current = null;
          return run(false, false);
        }
        setErr(e);
        return;
      }
      if (!withClaude) {
        setResult((await res.json()) as Result);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let acc = "";
      let finished = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.t === "result") {
            setResult(ev.v as Result);
            setRunning("claude");
          } else if (ev.t === "text") {
            acc += String(ev.v ?? "");
            setText(acc);
          } else if (ev.t === "error") setErr({ error: String(ev.v ?? "Claude request failed."), kind: "claude" });
          else if (ev.t === "done") finished = true;
        }
      }
      if (!finished) setErr((e) => e ?? { error: "The connection closed before the write-up finished.", kind: "network" });
    } catch (e) {
      if (!ctrl.signal.aborted) setErr({ error: (e as Error).message, kind: "network" });
    } finally {
      if (abort.current === ctrl) setRunning(null);
    }
  };

  const numberField = (key: keyof PlanPrices, label: string, color: string) => (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-3" style={{ background: color }} aria-hidden />
        {label}
      </span>
      <input
        type="number"
        step="0.01"
        min="0"
        className="input num h-8 w-28 py-0 text-right text-sm"
        value={plan[key]}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(v) && v > 0) onPlanChange({ ...plan, [key]: v });
        }}
      />
    </label>
  );

  return (
    <aside className="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-l border-line bg-surface sm:w-[400px] lg:static lg:z-auto" aria-label={`Time Machine for ${ticker}`}>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Icon name="clock" /> Time Machine
        </h3>
        <button className={ICON_BTN} onClick={onClose} aria-label="Close Time Machine" title="Close">
          <Icon name="close" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        <p className="text-xs leading-relaxed text-fg2">
          Replays the rest of the trading day 10,000 times from {ticker}&apos;s own 5-minute bars over the last 60 days, and runs the same plan on every real session. Drag the three lines on the chart or type the prices.
        </p>

        <fieldset className="space-y-2 rounded-lg border border-line p-3">
          <legend className="px-1 text-xs uppercase tracking-wide text-fg2">
            Plan · {side ? (side === "long" ? "buy" : "short") : "not valid"}
            {side && <span className="num normal-case"> · {r.toFixed(2)}R</span>}
          </legend>
          {numberField("target", "Target", "var(--pos-mid)")}
          {numberField("entry", "Entry", "var(--accent)")}
          {numberField("stop", "Stop", "var(--neg-mid)")}
          {!side && <p className="text-xs text-neg">For a buy the stop goes below the entry and the target above it; for a short, the other way round.</p>}
          <div className="flex flex-wrap items-center gap-1 pt-1">
            <span className="mr-1 text-xs text-fg2">Target at</span>
            {[1, 1.5, 2, 3].map((m) => (
              <button key={m} className="btn num px-2 py-0.5 text-xs" disabled={!side} aria-pressed={Math.abs(r - m) < 0.01} onClick={() => setR(m)}>
                {m}R
              </button>
            ))}
            <button className="btn ml-auto px-2 py-0.5 text-xs" onClick={flip} title="Mirror the stop and target around the entry">
              {side === "short" ? "Make it a buy" : "Make it a short"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="text-xs text-fg2">
              Enter at (New York)
              <select
                className="input mt-1 h-8 w-full py-0 text-sm"
                value={entryTime}
                onChange={(e) => {
                  setEntryTime(e.target.value);
                  if (minutes(until) <= minutes(e.target.value)) setUntil("16:00");
                }}
              >
                {ENTRY_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {label12(t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-fg2">
              Out by
              <select className="input mt-1 h-8 w-full py-0 text-sm" value={until} onChange={(e) => setUntil(e.target.value)}>
                {EXIT_TIMES.filter((t) => minutes(t) > minutes(entryTime)).map((t) => (
                  <option key={t} value={t}>
                    {label12(t)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 text-xs text-fg2">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} /> Claude explains the result
            </label>
            <label className="flex items-center gap-1.5">
              Seed
              <input type="number" className="input num h-7 w-16 py-0 text-xs" value={seed} min={0} onChange={(e) => setSeed(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            </label>
          </div>
        </fieldset>

        <button className="btn btn-primary w-full justify-center" disabled={!side || running !== null} onClick={() => run()}>
          <Icon name="clock" /> {running === "sim" ? "Replaying 10,000 sessions…" : running === "claude" ? "Claude is writing…" : result ? "Run again" : "Run the Time Machine"}
        </button>
        {result && onToggleChart && (
          <button className="btn w-full justify-center" aria-pressed={showOnChart} onClick={onToggleChart}>
            {showOnChart ? "Hide replays on the chart" : "Show replays on the chart"}
          </button>
        )}
        {stale && result && <p className="text-xs text-warn">The plan changed since this run. Run again to update the odds.</p>}

        {note && <p className="text-xs text-fg2">{note}</p>}
        {err && <ErrorState err={err} onRetry={() => run()} onConfirm={() => run(true)} />}
        {result && <ResultView r={result} />}
        {text && (
          <div className="border-t border-line pt-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs uppercase tracking-wide text-fg2">
              <Icon name="spark" size={14} /> Claude&apos;s read
            </p>
            <Markdown>{splitLevels(text).text}</Markdown>
          </div>
        )}
      </div>
      <p className="border-t border-line px-3 py-2 text-[11px] leading-snug text-fg2">
        A simulation from recent bars, not a prediction, and not financial advice. Method from the trader-timemachine skill (skills-hub.ai). With Claude on, each run is a Claude API call.
      </p>
    </aside>
  );
}

function ResultView({ r }: { r: Result }) {
  const exit = r.fan[r.fan.length - 1]?.time ?? "";
  const rows: [string, number, string, string][] = [
    ["Target first", r.odds.targetFirst, "var(--pos-mid)", ""],
    ["Stop first", r.odds.stopFirst, "var(--neg-mid)", ""],
    ["Neither", r.odds.neither, "var(--neutral)", `still open at ${label12(exit)}`],
  ];
  return (
    <section className="space-y-3" aria-label="Time Machine result">
      {/^SAMPLE/.test(r.dataSource) && <p className="rounded-md border border-warn/50 px-2 py-1 text-xs text-warn">Sample data: synthetic bars, not real market data.</p>}
      <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
        {rows.map(([k, v, c]) => (
          <span key={k} style={{ width: `${v}%`, background: c }} />
        ))}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        {rows.map(([k, v, c, note]) => (
          <div key={k} className="contents">
            <dt className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} aria-hidden />
              {k} {note && <span className="text-xs text-fg2">{note}</span>}
            </dt>
            <dd className="num text-right">{pctFmt(v)}</dd>
          </div>
        ))}
        <dt className="text-fg2">Green at the exit</dt>
        <dd className="num text-right">{pctFmt(r.odds.green)}</dd>
        <dt className="text-fg2">Price at {label12(exit)}</dt>
        <dd className="num text-right">
          {r.priceAtUntil.median.toFixed(2)} <span className="text-xs text-fg2">({r.priceAtUntil.p5.toFixed(2)} – {r.priceAtUntil.p95.toFixed(2)})</span>
        </dd>
        <dt className="text-fg2">Average R</dt>
        <dd className="num text-right" style={{ color: r.averageR >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
          {r.averageR >= 0 ? "+" : ""}
          {r.averageR.toFixed(3)}
        </dd>
      </dl>
      <Fan r={r} />
      <div className="rounded-lg border border-line p-2.5 text-xs leading-relaxed">
        <p className="text-fg2">
          <span className="font-medium text-fg">History.</span> The same plan at {label12(r.plan.entryTime)} on each of the {r.history.sessions} real sessions ({r.poolFrom} to {r.poolTo}):{" "}
          <span className="num">
            {r.history.target} target, {r.history.stop} stop, {r.history.neither} neither
          </span>
          , average R{" "}
          <span className="num">
            {r.history.averageR >= 0 ? "+" : ""}
            {r.history.averageR.toFixed(3)}
          </span>
          .
        </p>
      </div>
      <div className="space-y-1 rounded-lg border-l-2 border-accent bg-raised px-3 py-2 text-sm">
        {r.verdict.map((v, i) => (
          <p key={i} className={i === 0 ? "font-medium" : "text-xs text-fg2"}>
            {v}
          </p>
        ))}
      </div>
      <p className="num text-[11px] text-fg3">
        {r.plan.replays.toLocaleString("en-US")} replays · {r.bars} five-minute bars · seed {r.plan.seed} · {r.dataSource}
      </p>
    </section>
  );
}

/** Fan chart of the replayed session: 5–95 % and 25–75 % bands, the median, sample paths and the plan's lines. */
function Fan({ r }: { r: Result }) {
  const W = 376;
  const H = 170;
  const padL = 4;
  const padR = 44;
  const padY = 10;
  const n = r.fan.length;
  const values = [r.plan.stop, r.plan.target, r.plan.entry, ...r.fan.flatMap((f) => [f.p5, f.p95])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i: number) => padL + ((W - padL - padR) * (i + 1)) / n;
  const y = (v: number) => padY + ((hi - v) / (hi - lo || 1)) * (H - 2 * padY);
  const x0 = padL;
  const area = (a: "p5" | "p25", b: "p95" | "p75") =>
    `M${x0},${y(r.plan.entry)} ` + r.fan.map((f, i) => `L${x(i)},${y(f[b])}`).join(" ") + " " + [...r.fan].reverse().map((f, i) => `L${x(n - 1 - i)},${y(f[a])}`).join(" ") + ` L${x0},${y(r.plan.entry)} Z`;
  const median = `M${x0},${y(r.plan.entry)} ` + r.fan.map((f, i) => `L${x(i)},${y(f.p50)}`).join(" ");
  const line = (v: number, color: string, label: string) => (
    <g>
      <line x1={x0} x2={W - padR} y1={y(v)} y2={y(v)} stroke={color} strokeDasharray="4 3" strokeWidth="1" />
      <text x={W - padR + 4} y={y(v) + 3.5} fill={color} fontSize="10" fontFamily="var(--font-mono)">
        {label}
      </text>
    </g>
  );
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Replayed price paths from ${label12(r.plan.entryTime)} to ${label12(r.fan[n - 1]?.time ?? "")}`}>
        <path d={area("p5", "p95")} fill="var(--accent)" opacity="0.12" />
        <path d={area("p25", "p75")} fill="var(--accent)" opacity="0.2" />
        {r.samplePaths.slice(0, 24).map((p, k) => (
          <path key={k} d={`M${x0},${y(r.plan.entry)} ` + p.map((v, i) => `L${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--text-2)" strokeWidth="0.6" opacity="0.35" />
        ))}
        <path d={median} fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        {line(r.plan.target, "var(--pos-mid)", r.plan.target.toFixed(2))}
        {line(r.plan.entry, "var(--accent)", r.plan.entry.toFixed(2))}
        {line(r.plan.stop, "var(--neg-mid)", r.plan.stop.toFixed(2))}
      </svg>
      <figcaption className="flex justify-between text-[11px] text-fg3">
        <span>{label12(r.plan.entryTime)}</span>
        <span>Median, 25–75 % and 5–95 % of replays</span>
        <span>{label12(r.fan[n - 1]?.time ?? "")}</span>
      </figcaption>
    </figure>
  );
}
