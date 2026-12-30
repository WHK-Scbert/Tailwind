"use client";
// Stock screener: filters, ready-made screens, an AI screen builder and a sortable results table.
// The server sends every row once (about 500 stocks); filtering and sorting run here, so every
// change shows at once. The last screen and saved screens are kept in localStorage.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErrorState, Skeleton, type ApiErr } from "../States";
import {
  describeFilter,
  EMPTY_SCREEN,
  FIELD_BY_KEY,
  FIELD_GROUPS,
  FIELDS,
  formatValue,
  MAX_FILTERS,
  parseScreen,
  PRESETS,
  runScreen,
  SECTORS,
  VIEWS,
  type FieldKey,
  type Filter,
  type Screen,
  type ScreenerRow,
} from "@/lib/screener/types";
import { timeAgo } from "@/lib/ui";

interface Data {
  rows: ScreenerRow[];
  total: number;
  detailed: number;
  quotesAt: string | null;
  sample: boolean;
}

interface AiAnswer {
  screen: Screen;
  summary: string;
  assumptions: string[];
  unsupported: string[];
}

const LAST_KEY = "tw.screener.last";
const SAVED_KEY = "tw.screener.saved";
const PAGE = 100;

const UNIT_HINT: Record<string, string> = { usd: "$", billions: "$B", millions: "M", pct: "%", x: "×", num: "", rating: "1–5" };

function readSaved(): { name: string; screen: Screen }[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.map((s) => ({ name: String(s?.name ?? ""), screen: parseScreen(s?.screen) })).filter((s): s is { name: string; screen: Screen } => !!s.name && !!s.screen) : [];
  } catch {
    return [];
  }
}

function toCsv(rows: ScreenerRow[], cols: FieldKey[]): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = ["Ticker", "Name", "Sector", "Industry", ...cols.map((c) => `${FIELD_BY_KEY[c].label}${UNIT_HINT[FIELD_BY_KEY[c].unit] ? ` (${UNIT_HINT[FIELD_BY_KEY[c].unit]})` : ""}`)];
  const body = rows.map((r) => [r.ticker, r.name, r.sector, r.industry, ...cols.map((c) => (r.v[c] ?? "").toString())].map((s) => esc(String(s))).join(","));
  return [head.map(esc).join(","), ...body].join("\n");
}

function tone(key: FieldKey, v: number | null | undefined) {
  if (v === null || v === undefined) return undefined;
  if (["changePct", "perf1w", "perf1m", "perf3m", "perf6m", "perf1y", "perfYtd", "vsSma50", "vsSma200", "upsidePct"].includes(key)) return v > 0 ? "var(--pos-mid)" : v < 0 ? "var(--neg-mid)" : undefined;
  if (key === "rsi14") return v < 30 ? "var(--warn)" : v > 70 ? "var(--accent)" : undefined;
  return undefined;
}

export function Screener({ watchlist, claudeConfigured }: { watchlist: string[]; claudeConfigured: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [screen, setScreen] = useState<Screen>(EMPTY_SCREEN);
  const [view, setView] = useState(VIEWS[0].id);
  const [shown, setShown] = useState(PAGE);
  const [saved, setSaved] = useState<{ name: string; screen: Screen }[]>([]);
  const [saveName, setSaveName] = useState("");
  const [watched, setWatched] = useState(() => new Set(watchlist));
  const [watchMsg, setWatchMsg] = useState<string | null>(null);

  // AI builder
  const [prompt, setPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState<ApiErr | null>(null);
  const [aiAnswer, setAiAnswer] = useState<AiAnswer | null>(null);

  const load = useCallback(async () => {
    const r = await api<Data>("/api/screener");
    if (r.ok) {
      setData(r.data);
      setErr(null);
    } else setErr(r.err);
  }, []);

  useEffect(() => {
    const last = parseScreen(JSON.parse(localStorage.getItem(LAST_KEY) ?? "null"));
    // Restoring browser-only state after mount, so server and client render the same first.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (last) setScreen(last);
    setSaved(readSaved());
    load();
  }, [load]);

  useEffect(() => {
    localStorage.setItem(LAST_KEY, JSON.stringify(screen));
  }, [screen]);

  // While fundamentals are still filling in, check back every minute.
  useEffect(() => {
    if (!data || data.detailed >= data.total) return;
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [data, load]);

  const results = useMemo(() => (data ? runScreen(data.rows, screen) : []), [data, screen]);

  const columns = useMemo(() => {
    const base = VIEWS.find((v) => v.id === view)?.columns ?? VIEWS[0].columns;
    const extra = screen.filters.map((f) => f.field).filter((k) => !base.includes(k));
    return [...base, ...new Set(extra)];
  }, [view, screen.filters]);

  const apply = (s: Screen) => {
    setScreen(s);
    setShown(PAGE);
  };
  const setFilter = (i: number, f: Filter) => apply({ ...screen, filters: screen.filters.map((x, j) => (j === i ? f : x)) });
  const removeFilter = (i: number) => apply({ ...screen, filters: screen.filters.filter((_, j) => j !== i) });
  const addFilter = () => {
    const used = new Set(screen.filters.map((f) => f.field));
    const field = FIELDS.find((f) => !used.has(f.key))?.key ?? "price";
    apply({ ...screen, filters: [...screen.filters, { field, min: null, max: null }] });
  };
  const toggleSector = (s: (typeof SECTORS)[number]) =>
    apply({ ...screen, sectors: screen.sectors.includes(s) ? screen.sectors.filter((x) => x !== s) : [...screen.sectors, s] });
  const sortBy = (k: FieldKey) => apply({ ...screen, sort: { field: k, dir: screen.sort.field === k && screen.sort.dir === "desc" ? "asc" : "desc" } });

  const askAi = async () => {
    const description = prompt.trim();
    if (!description) return;
    setAiBusy(true);
    setAiErr(null);
    const hasScreen = screen.filters.length > 0 || screen.sectors.length > 0;
    const r = await api<AiAnswer>("/api/screener/ai", { method: "POST", body: JSON.stringify({ description, current: aiAnswer && hasScreen ? screen : null }) });
    setAiBusy(false);
    if (!r.ok) return setAiErr(r.err);
    setAiAnswer(r.data);
    apply(r.data.screen);
  };

  const saveScreen = () => {
    const name = saveName.trim().slice(0, 60);
    if (!name) return;
    const next = [...saved.filter((s) => s.name !== name), { name, screen }].slice(-30);
    setSaved(next);
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    setSaveName("");
  };
  const deleteSaved = (name: string) => {
    const next = saved.filter((s) => s.name !== name);
    setSaved(next);
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  };

  const download = () => {
    const blob = new Blob([toCsv(results, columns)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `screener-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const watch = async (ticker: string) => {
    setWatchMsg(null);
    const r = await api<{ ticker: string }>("/api/portfolio", { method: "POST", body: JSON.stringify({ ticker }) });
    if (r.ok) {
      setWatched((w) => new Set(w).add(ticker));
      setWatchMsg(`${ticker} is on your watchlist.`);
    } else setWatchMsg(r.err.error);
  };

  return (
    <div className="space-y-6">
      {/* AI screen builder */}
      <section className="card p-4" aria-labelledby="ai-h">
        <h2 id="ai-h" className="text-sm font-semibold">
          Describe the stocks you want
        </h2>
        <form
          className="mt-2 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            askAi();
          }}
        >
          <input
            className="input flex-1"
            value={prompt}
            maxLength={1500}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. profitable mid-cap tech companies growing revenue 20%+ that are near their 52-week low"
            aria-label="Describe the stocks you want"
            disabled={!claudeConfigured}
          />
          <button type="submit" className="btn btn-primary" disabled={aiBusy || !prompt.trim() || !claudeConfigured}>
            {aiBusy ? "Building…" : aiAnswer && (screen.filters.length || screen.sectors.length) ? "Change screen" : "Build screen"}
          </button>
        </form>
        {!claudeConfigured && <p className="mt-2 text-xs text-fg3">The AI screen builder needs a Claude API key on the server. The filters below work without one.</p>}
        {aiErr && (
          <div className="mt-3">
            <ErrorState err={aiErr} />
          </div>
        )}
        {aiAnswer && !aiErr && (
          <div className="mt-3 space-y-1 text-sm">
            <p>{aiAnswer.summary}</p>
            {aiAnswer.assumptions.length > 0 && <p className="text-xs text-fg3">Assumed: {aiAnswer.assumptions.join("; ")}.</p>}
            {aiAnswer.unsupported.length > 0 && <p className="text-xs" style={{ color: "var(--warn)" }}>Not possible here: {aiAnswer.unsupported.join("; ")}.</p>}
            <p className="text-xs text-fg3">Type a follow-up, such as &quot;only healthcare&quot; or &quot;loosen the P/E to 25&quot;, to change this screen. Counts as one AI request.</p>
          </div>
        )}
      </section>

      {/* Presets and saved screens */}
      <section aria-label="Ready-made screens" className="flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="btn h-8 text-xs" title={p.hint} onClick={() => (setAiAnswer(null), apply(p.screen))}>
            {p.name}
          </button>
        ))}
        {saved.map((s) => (
          <span key={s.name} className="pill gap-1">
            <button type="button" className="hover:underline" onClick={() => (setAiAnswer(null), apply(s.screen))}>
              {s.name}
            </button>
            <button type="button" aria-label={`Delete saved screen ${s.name}`} className="text-fg3 hover:text-fg" onClick={() => deleteSaved(s.name)}>
              ×
            </button>
          </span>
        ))}
      </section>

      {/* Filters */}
      <section className="card space-y-4 p-4" aria-labelledby="filters-h">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="filters-h" className="text-sm font-semibold">
            Filters
          </h2>
          <button type="button" className="btn btn-ghost h-7 text-xs" onClick={() => (setAiAnswer(null), apply(EMPTY_SCREEN))} disabled={!screen.filters.length && !screen.sectors.length}>
            Clear all
          </button>
        </div>
        <div>
          <p className="eyebrow mb-2">Sector</p>
          <div className="flex flex-wrap gap-1.5">
            {SECTORS.map((s) => (
              <button key={s} type="button" className="btn h-7 px-2.5 text-xs" aria-pressed={screen.sectors.includes(s)} onClick={() => toggleSector(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          {screen.filters.map((f, i) => {
            const d = FIELD_BY_KEY[f.field];
            const numIn = (v: number | null, set: (n: number | null) => void, label: string) => (
              <input
                type="number"
                inputMode="decimal"
                step="any"
                className="input h-8 w-24 text-sm"
                aria-label={`${d.label} ${label}`}
                placeholder={label}
                value={v ?? ""}
                onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}
              />
            );
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select className="input h-8 text-sm" aria-label="Field" value={f.field} title={d.help} onChange={(e) => setFilter(i, { ...f, field: e.target.value as FieldKey })}>
                  {FIELD_GROUPS.map((g) => (
                    <optgroup key={g} label={g}>
                      {FIELDS.filter((x) => x.group === g).map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {numIn(f.min, (n) => setFilter(i, { ...f, min: n }), "min")}
                <span className="text-xs text-fg3">to</span>
                {numIn(f.max, (n) => setFilter(i, { ...f, max: n }), "max")}
                {UNIT_HINT[d.unit] && <span className="text-xs text-fg3">{UNIT_HINT[d.unit]}</span>}
                <button type="button" className="btn btn-ghost h-8 px-2 text-xs" aria-label={`Remove ${d.label} filter`} onClick={() => removeFilter(i)}>
                  Remove
                </button>
                <span className="w-full text-[11px] text-fg3 sm:w-auto">{d.help}</span>
              </div>
            );
          })}
          <button type="button" className="btn h-8 text-xs" onClick={addFilter} disabled={screen.filters.length >= MAX_FILTERS}>
            Add filter
          </button>
        </div>
        <form
          className="flex flex-wrap items-center gap-2 border-t pt-3"
          style={{ borderColor: "var(--border)" }}
          onSubmit={(e) => {
            e.preventDefault();
            saveScreen();
          }}
        >
          <input className="input h-8 w-56 text-sm" placeholder="Name this screen" aria-label="Screen name" value={saveName} maxLength={60} onChange={(e) => setSaveName(e.target.value)} />
          <button type="submit" className="btn h-8 text-xs" disabled={!saveName.trim()}>
            Save screen
          </button>
          <span className="text-[11px] text-fg3">Saved in this browser.</span>
        </form>
      </section>

      {/* Results */}
      <section aria-labelledby="results-h" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="results-h" className="text-lg font-semibold tracking-tight">
              {data ? (
                <>
                  <span className="num">{results.length}</span> of <span className="num">{data.total}</span> stocks
                </>
              ) : (
                "Results"
              )}
            </h2>
            {data && (
              <p className="text-xs text-fg3">
                {data.sample ? "Sample data, not real prices. " : ""}
                {data.quotesAt ? `Prices updated ${timeAgo(data.quotesAt)}. ` : "No prices yet. "}
                {data.detailed < data.total
                  ? `Fundamentals and technicals loaded for ${data.detailed} of ${data.total} stocks; the rest fill in over the next minutes and are left out of filters that need them until then.`
                  : "Fundamentals and technicals refresh daily."}
                {screen.filters.length > 0 && ` Showing: ${screen.filters.map(describeFilter).join(", ")}.`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="seg" role="group" aria-label="Columns">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" className="btn h-7 px-2.5 text-xs" aria-pressed={view === v.id} onClick={() => setView(v.id)}>
                  {v.name}
                </button>
              ))}
            </div>
            <button type="button" className="btn h-7 text-xs" onClick={download} disabled={!results.length}>
              Export CSV
            </button>
          </div>
        </div>
        {watchMsg && (
          <p role="status" className="text-xs text-fg2">
            {watchMsg}
          </p>
        )}
        {err ? (
          <ErrorState err={err} onRetry={load} />
        ) : !data ? (
          <div className="card p-4">
            <Skeleton lines={8} />
          </div>
        ) : !results.length ? (
          <div className="card p-6 text-sm text-fg2">No stock passes every filter. Loosen or remove one.</div>
        ) : (
          <div className="card overflow-x-auto p-2">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Stock</th>
                  <th scope="col">Sector</th>
                  {columns.map((k) => {
                    const on = screen.sort.field === k;
                    return (
                      <th key={k} scope="col" className="text-right" aria-sort={on ? (screen.sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                        <button type="button" className="whitespace-nowrap hover:underline" title={`${FIELD_BY_KEY[k].label}. ${FIELD_BY_KEY[k].help}`} onClick={() => sortBy(k)}>
                          {FIELD_BY_KEY[k].short}
                          {on ? (screen.sort.dir === "asc" ? " ↑" : " ↓") : ""}
                        </button>
                      </th>
                    );
                  })}
                  <th scope="col">
                    <span className="sr-only">Watchlist</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.slice(0, shown).map((r) => {
                  const mine = watched.has(r.ticker);
                  return (
                    <tr key={r.ticker}>
                      <th scope="row" className="text-left font-normal">
                        <Link href={mine ? `/stock/${encodeURIComponent(r.ticker)}` : `/chart/${encodeURIComponent(r.ticker)}`} className="num font-semibold hover:underline">
                          {r.ticker}
                        </Link>
                        <span className="block max-w-44 truncate text-xs text-fg3" title={r.name}>
                          {r.name}
                        </span>
                      </th>
                      <td className="max-w-40 truncate text-xs text-fg2" title={r.industry}>
                        {r.sector}
                      </td>
                      {columns.map((k) => (
                        <td key={k} className="num whitespace-nowrap text-right" style={{ color: tone(k, r.v[k]) }}>
                          {formatValue(r.v[k], FIELD_BY_KEY[k].unit)}
                        </td>
                      ))}
                      <td className="text-right">
                        {mine ? (
                          <span className="text-xs text-fg3">Watching</span>
                        ) : (
                          <button type="button" className="btn h-7 px-2 text-xs" onClick={() => watch(r.ticker)}>
                            Watch
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {results.length > shown && (
              <div className="p-2 text-center">
                <button type="button" className="btn h-8 text-xs" onClick={() => setShown((n) => n + PAGE)}>
                  Show {Math.min(PAGE, results.length - shown)} more
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
