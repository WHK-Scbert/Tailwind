"use client";
// Make or change a custom indicator. The user describes it in plain words, or pastes Python or R;
// Claude writes the JavaScript the chart runs. The code is shown and can be edited by hand, and it
// is test-run on the bars on screen before it can be added to the chart.
import { useEffect, useRef, useState } from "react";
import { codeProblems, CustomIndicator, INDICATOR_LANGUAGES, INDICATOR_LIMITS, LANGUAGE_LABEL, PLOT_STYLES, TA_HELP, type IndicatorDraft, type IndicatorLanguage } from "@/lib/chart/customIndicator";
import { newId } from "@/lib/chart/studies";
import type { Candle } from "@/lib/chart/types";
import { api, ErrorState, type ApiErr } from "../States";
import { runIndicator, type RunResult } from "./runIndicator";

const PLACEHOLDER: Record<IndicatorLanguage, string> = {
  plain: "Example: the gap between the 10-day and 30-day average of volume, as a percent of the 30-day average. Show a zero line.",
  python: "Example:\nma = df['close'].rolling(20).mean()\nsd = df['close'].rolling(20).std()\nzscore = (df['close'] - ma) / sd",
  r: "Example:\nlibrary(TTR)\nfast <- EMA(Cl(x), n = 12)\nslow <- EMA(Cl(x), n = 26)\nppo <- 100 * (fast - slow) / slow",
};

interface Props {
  bars: Candle[];
  /** The indicator being changed, or null for a new one. */
  initial: CustomIndicator | null;
  onSave: (ind: CustomIndicator) => void;
  onClose: () => void;
}

export function IndicatorBuilder({ bars, initial, onSave, onClose }: Props) {
  const [language, setLanguage] = useState<IndicatorLanguage>(initial?.language ?? "plain");
  const [text, setText] = useState(initial?.text ?? "");
  const [draft, setDraft] = useState<IndicatorDraft | null>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [cost, setCost] = useState<number | null>(null);
  const [test, setTest] = useState<RunResult | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const runSeq = useRef(0);

  // Test-run the code on the bars on screen whenever it changes.
  const code = draft?.code ?? null;
  useEffect(() => {
    if (code === null) {
      setTest(null);
      return;
    }
    const seq = ++runSeq.current;
    const timer = setTimeout(() => {
      void runIndicator(code, bars).then((r) => {
        if (seq === runSeq.current) setTest(r);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [code, bars]);

  const ask = async (opts: { fix?: boolean; confirm?: boolean } = {}) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setErr(null);
    const error = opts.fix && test && !test.ok ? test.error : undefined;
    const r = await api<{ draft: IndicatorDraft; costUsd: number }>("/api/chart/indicator", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ language, text, previous: draft ?? undefined, error, confirm: opts.confirm === true }),
    });
    setBusy(false);
    if (!r.ok) {
      setErr(r.err);
      return;
    }
    setDraft(r.data.draft);
    setCost(r.data.costUsd);
  };

  const patch = (p: Partial<IndicatorDraft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const plotCountOk = test?.ok && draft ? test.series.length === draft.plots.length : false;
  const problems = draft ? codeProblems(draft.code) : [];
  const canSave = Boolean(draft && draft.name.trim() && test?.ok && plotCountOk);

  const save = () => {
    if (!draft || !canSave) return;
    const parsed = CustomIndicator.safeParse({
      ...draft,
      name: draft.name.trim().slice(0, INDICATOR_LIMITS.name),
      id: initial?.id ?? newId("ind"),
      language,
      text,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    });
    if (parsed.success) onSave(parsed.data);
  };

  const lastValues = test?.ok ? test.series.map((s) => [...s].reverse().find((v) => v !== null) ?? null) : [];

  return (
    <div className="absolute inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6" onClick={onClose}>
      <div role="dialog" aria-label={initial ? "Change indicator" : "New indicator"} className="w-full max-w-2xl rounded-lg border border-line bg-raised p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">{initial ? `Change "${initial.name}"` : "Make your own indicator"}</h3>
            <p className="mt-1 text-xs text-fg2">Describe it in plain words, or paste Python or R. Claude writes the code the chart runs; you can edit that code yourself.</p>
          </div>
          <button className="btn btn-ghost shrink-0 text-xs" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="mt-3 flex gap-1" role="tablist" aria-label="How you want to write it">
          {INDICATOR_LANGUAGES.map((l) => (
            <button key={l} role="tab" aria-selected={language === l} className="rounded-md px-2.5 py-1 text-xs text-fg2 hover:bg-surface aria-selected:bg-surface aria-selected:text-accent" onClick={() => setLanguage(l)}>
              {LANGUAGE_LABEL[l]}
            </button>
          ))}
        </div>
        <textarea
          className={`input mt-2 h-28 w-full resize-y text-sm ${language === "plain" ? "" : "font-mono text-xs"}`}
          value={text}
          maxLength={INDICATOR_LIMITS.text}
          placeholder={PLACEHOLDER[language]}
          aria-label={language === "plain" ? "Describe the indicator" : `${LANGUAGE_LABEL[language]} code`}
          spellCheck={language === "plain"}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button className="btn btn-primary text-xs" disabled={busy || !text.trim()} onClick={() => void ask()}>
            {busy ? "Claude is writing…" : draft ? "Ask Claude to rewrite it" : "Write it with Claude"}
          </button>
          {draft && test && !test.ok && (
            <button className="btn text-xs" disabled={busy || !text.trim()} onClick={() => void ask({ fix: true })}>
              Ask Claude to fix the error
            </button>
          )}
          {!draft && (
            <button
              className="btn text-xs"
              onClick={() => setDraft({ name: "My indicator", summary: "", pane: "pane", plots: [{ name: "Value", color: "#8ea2ff", style: "line" }], guides: [], code: "const LENGTH = 20;\nreturn [ta.sma(ta.close, LENGTH)];", notes: [] })}
            >
              Write the code myself
            </button>
          )}
          {cost !== null && <span className="num text-xs text-fg2">Last request cost ${cost.toFixed(3)}</span>}
        </div>
        {err && (
          <div className="mt-2">
            <ErrorState err={err} onRetry={() => void ask()} onConfirm={() => void ask({ confirm: true })} />
          </div>
        )}

        {draft && (
          <div className="mt-4 space-y-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs text-fg2">
                Name
                <input className="input h-8 py-0 text-sm" value={draft.name} maxLength={INDICATOR_LIMITS.name} onChange={(e) => patch({ name: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 text-xs text-fg2">
                Where
                <select className="input h-8 py-0 text-sm" value={draft.pane} onChange={(e) => patch({ pane: e.target.value === "overlay" ? "overlay" : "pane" })}>
                  <option value="pane">Its own pane</option>
                  <option value="overlay">On the price bars</option>
                </select>
              </label>
            </div>
            {draft.summary && <p className="text-xs text-fg2">{draft.summary}</p>}
            {draft.notes.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-fg2">
                {draft.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-2">
              {draft.plots.map((p, i) => (
                <div key={i} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs">
                  <input type="color" className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0" value={p.color} aria-label={`Colour of ${p.name}`} onChange={(e) => patch({ plots: draft.plots.map((q, j) => (j === i ? { ...q, color: e.target.value } : q)) })} />
                  <span>{p.name}</span>
                  <select className="bg-transparent text-fg2" value={p.style} aria-label={`Style of ${p.name}`} onChange={(e) => patch({ plots: draft.plots.map((q, j) => (j === i ? { ...q, style: e.target.value as (typeof PLOT_STYLES)[number] } : q)) })}>
                    {PLOT_STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {lastValues[i] !== undefined && <span className="num text-fg2">{lastValues[i] === null ? "–" : lastValues[i]!.toFixed(2)}</span>}
                </div>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-fg2">Code (JavaScript). Edit it directly to tune numbers.</span>
                <button className="text-xs text-accent hover:underline" onClick={() => setShowHelp((s) => !s)}>
                  {showHelp ? "Hide" : "Show"} what the code can use
                </button>
              </div>
              {showHelp && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-surface p-2 text-[11px] leading-snug text-fg2">{TA_HELP}</pre>}
              <textarea className="input mt-1 h-56 w-full resize-y font-mono text-xs leading-snug" value={draft.code} maxLength={INDICATOR_LIMITS.code} spellCheck={false} aria-label="Indicator code" onChange={(e) => patch({ code: e.target.value })} />
            </div>

            <p className="text-xs" role="status" style={{ color: test && test.ok && plotCountOk ? "var(--pos-mid)" : test ? "var(--neg-mid)" : undefined }}>
              {problems.length > 0
                ? problems[0]
                : !test
                  ? "Testing on the bars on screen…"
                  : !test.ok
                    ? `Error when run: ${test.error}`
                    : !plotCountOk
                      ? `The code returns ${test.series.length} series but ${draft.plots.length} plots are listed. Ask Claude to fix it, or make the code return ${draft.plots.length}.`
                      : `Runs correctly on ${bars.length} bars.`}
            </p>

            {test?.ok && !plotCountOk && (
              <button
                className="btn text-xs"
                onClick={() => {
                  const colors = ["#8ea2ff", "#fbbf24", "#a78bfa", "#2dd4bf", "#f472b6", "#fb923c"];
                  patch({ plots: test.series.map((_, i) => draft.plots[i] ?? { name: `Plot ${i + 1}`, color: colors[i % colors.length], style: "line" as const }) });
                }}
              >
                Match the plots to the code
              </button>
            )}

            <div className="flex justify-end gap-2">
              <button className="btn text-xs" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn-primary text-xs" disabled={!canSave} onClick={save}>
                {initial ? "Save changes" : "Add to chart"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
