"use client";
// Compare page: up to six tickers on one chart, rebased to percent change, with a performance
// table and a side-by-side table of fundamentals. The ticker list lives in the address bar
// (?t=AAPL,MSFT), so a comparison can be bookmarked or shared.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ColorType, createChart, CrosshairMode, LineSeries, LineStyle, type IChartApi, type Time } from "lightweight-charts";
import { validTicker } from "@/lib/asset";
import type { CompareEntry } from "@/lib/compare/types";
import { MAX_COMPARE, perfStats, RANGES, rangeStart, rebase, type CompareRange } from "@/lib/compare/math";
import { bestIndex, METRIC_GROUPS } from "@/lib/compare/metrics";
import { api, ErrorState, type ApiErr } from "../States";
import { useTheme } from "../ThemeToggle";

interface SymbolRow {
  ticker: string;
  name: string;
}

// Categorical slots in fixed order, stepped for each theme (validated palette, see the dataviz notes).
const SERIES = {
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"],
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"],
};

const css = (name: string, fallback: string) => (typeof window === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);
const signedPct = (n: number | null | undefined, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? "n/a" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(d)}%`);
const tone = (n: number | null | undefined) => (!n ? undefined : n > 0 ? "var(--pos-mid)" : "var(--neg-mid)");
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function CompareView({ initial, watchlist, autoPeers }: { initial: string[]; watchlist: SymbolRow[]; autoPeers: boolean }) {
  const [tickers, setTickers] = useState<string[]>(initial);
  const [entries, setEntries] = useState<Record<string, CompareEntry>>({});
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [range, setRange] = useState<CompareRange>("1Y");
  const [hover, setHover] = useState<number | null>(null);
  const [peerNote, setPeerNote] = useState<string | null>(null);
  const [peersBusy, setPeersBusy] = useState(false);
  const theme = useTheme();
  // Colour follows the ticker, not its position: removing one never repaints the others.
  const [colorOf, setColorOf] = useState<Record<string, number>>(() => Object.fromEntries(initial.map((t, i) => [t, i])));

  const colors = SERIES[theme === "dark" ? "dark" : "light"];
  const colorFor = useCallback((t: string) => colors[(colorOf[t] ?? 0) % colors.length], [colors, colorOf]);

  // Keep the address bar in step with the list.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (tickers.length) url.searchParams.set("t", tickers.join(","));
    else url.searchParams.delete("t");
    url.searchParams.delete("peers");
    window.history.replaceState(null, "", url.toString());
  }, [tickers]);

  // Fetch only the tickers not loaded yet.
  const missing = tickers.filter((t) => !entries[t]);
  const missingKey = missing.join(",");
  const load = useCallback(async () => {
    if (!missingKey) return;
    setLoading(true);
    setErr(null);
    const r = await api<{ entries: CompareEntry[] }>(`/api/compare?t=${encodeURIComponent(missingKey)}`);
    setLoading(false);
    if (!r.ok) return setErr(r.err);
    setEntries((prev) => ({ ...prev, ...Object.fromEntries(r.data.entries.map((e) => [e.ticker, e])) }));
  }, [missingKey]);
  useEffect(() => {
    void load();
  }, [load]);

  const add = useCallback((list: string[]) => {
    setTickers((prev) => {
      const next = [...prev];
      for (const raw of list) {
        const t = raw.trim().toUpperCase();
        if (validTicker(t) && !next.includes(t) && next.length < MAX_COMPARE) next.push(t);
      }
      return next;
    });
  }, []);
  // Give each new ticker the first colour slot no other ticker on the list holds.
  useEffect(() => {
    setColorOf((c) => {
      if (tickers.every((t) => c[t] !== undefined)) return c;
      const out = { ...c };
      for (const t of tickers) {
        if (out[t] !== undefined) continue;
        const used = new Set(tickers.filter((x) => out[x] !== undefined).map((x) => out[x]));
        let slot = 0;
        while (used.has(slot)) slot++;
        out[t] = slot;
      }
      return out;
    });
  }, [tickers]);
  const remove = (t: string) => setTickers((prev) => prev.filter((x) => x !== t));

  const addPeers = useCallback(
    async (of: string) => {
      setPeersBusy(true);
      setPeerNote(null);
      const r = await api<{ peers: string[]; source: "yahoo" | "sample" | "list" }>(`/api/compare/peers?ticker=${encodeURIComponent(of)}`);
      setPeersBusy(false);
      if (!r.ok) return setPeerNote(`Could not find similar stocks: ${r.err.error}`);
      if (r.data.peers.length === 0) return setPeerNote(`No similar stocks listed for ${of}. Add them by hand.`);
      add(r.data.peers);
      setPeerNote(`Added ${r.data.source === "list" ? "the largest cryptocurrencies" : `stocks similar to ${of}`}${r.data.source === "yahoo" ? ", as listed by Yahoo Finance" : r.data.source === "sample" ? " from the sample data" : ""}. Remove any that do not fit.`);
    },
    [add],
  );

  // From a stock page: "Compare with peers" opens here with ?peers=1.
  const askedPeers = useRef(false);
  useEffect(() => {
    if (autoPeers && !askedPeers.current && initial.length === 1) {
      askedPeers.current = true;
      void addPeers(initial[0]);
    }
  }, [autoPeers, initial, addPeers]);

  const ready = useMemo(() => tickers.map((t) => entries[t]).filter((e): e is CompareEntry => Boolean(e && e.closes.length)), [tickers, entries]);
  const failed = tickers.map((t) => entries[t]).filter((e): e is CompareEntry => Boolean(e && !e.closes.length));

  const lastDate = useMemo(() => ready.reduce((m, e) => (e.closes.at(-1)![0] > m ? e.closes.at(-1)![0] : m), ""), [ready]);
  const series = useMemo(() => (ready.length ? rebase(ready.map((e) => e.closes), rangeStart(range, lastDate)) : { dates: [], values: [] }), [ready, range, lastDate]);
  const stats = useMemo(() => perfStats(series.values), [series]);

  return (
    <div className="space-y-8">
      <TickerBar tickers={tickers} entries={entries} colorFor={colorFor} onRemove={remove} onAdd={(t) => add([t])} watchlist={watchlist} onPeers={() => tickers[0] && addPeers(tickers[0])} peersBusy={peersBusy} />
      {peerNote && <p className="-mt-5 text-xs text-fg3">{peerNote}</p>}
      {err && <ErrorState err={err} onRetry={load} />}

      {tickers.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-6 py-10 text-center" style={{ borderColor: "var(--hairline-strong)" }}>
          <p className="serif text-2xl">Pick stocks to compare</p>
          <p className="mt-1 text-sm text-fg2">Type a ticker above, or start from a stock on your watchlist.</p>
          {watchlist.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {watchlist.slice(0, 8).map((w) => (
                <button key={w.ticker} className="btn" onClick={() => add([w.ticker])}>
                  {w.ticker}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <section aria-labelledby="perf-h" className="card overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hair px-5 py-3">
              <h2 id="perf-h" className="text-lg font-semibold tracking-tight">
                Price performance
              </h2>
              <div className="seg" role="tablist" aria-label="Range">
                {RANGES.map((r) => (
                  <button key={r} role="tab" aria-selected={r === range} onClick={() => setRange(r)}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <HoverLegend ready={ready} series={series} hover={hover} colorFor={colorFor} />
            {ready.length === 0 ? (
              <div className="grid h-[380px] place-items-center text-sm text-fg3">{loading ? "Loading prices…" : "No price history to show."}</div>
            ) : series.dates.length < 2 ? (
              <div className="grid h-[380px] place-items-center text-sm text-fg3">These stocks share too few trading days in this range. Try a shorter one.</div>
            ) : (
              <CompareChart ready={ready} series={series} colorFor={colorFor} theme={theme} onHover={setHover} />
            )}
            <p className="border-t border-hair px-5 py-2 text-[11px] text-fg3">
              Percent change in closing price from {series.dates[0] ? fmtDate(series.dates[0]) : "the start of the range"}, on days every stock traded. Dividends are not included.
            </p>
          </section>

          {failed.length > 0 && (
            <div role="alert" className="rounded-xl border p-3 text-sm" style={{ borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)" }}>
              {failed.map((e) => (
                <p key={e.ticker}>
                  <span className="num font-semibold">{e.ticker}</span>: {e.error ?? "no price history"}
                </p>
              ))}
            </div>
          )}

          {ready.length > 0 && <PerfTable ready={ready} stats={stats} colorFor={colorFor} range={range} />}
          <PeerTable tickers={tickers} entries={entries} colorFor={colorFor} loading={loading} />
        </>
      )}
    </div>
  );
}

function Swatch({ color }: { color: string }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />;
}

function TickerBar({
  tickers,
  entries,
  colorFor,
  onRemove,
  onAdd,
  watchlist,
  onPeers,
  peersBusy,
}: {
  tickers: string[];
  entries: Record<string, CompareEntry>;
  colorFor: (t: string) => string;
  onRemove: (t: string) => void;
  onAdd: (t: string) => void;
  watchlist: SymbolRow[];
  onPeers: () => void;
  peersBusy: boolean;
}) {
  const full = tickers.length >= MAX_COMPARE;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tickers.map((t) => (
        <span key={t} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-3 pr-1 text-sm" title={entries[t]?.name}>
          <Swatch color={colorFor(t)} />
          <Link href={`/chart/${encodeURIComponent(t)}`} className="num font-semibold hover:underline">
            {t}
          </Link>
          <button type="button" className="grid h-6 w-6 place-items-center rounded-full text-fg3 hover:bg-fg/10 hover:text-fg" aria-label={`Remove ${t}`} onClick={() => onRemove(t)}>
            ×
          </button>
        </span>
      ))}
      {!full && <AddTicker onAdd={onAdd} watchlist={watchlist.filter((w) => !tickers.includes(w.ticker))} />}
      {tickers.length > 0 && !full && (
        <button type="button" className="btn btn-ghost" onClick={onPeers} disabled={peersBusy}>
          {peersBusy ? "Finding…" : `Add stocks similar to ${tickers[0]}`}
        </button>
      )}
      {full && <span className="text-xs text-fg3">Up to {MAX_COMPARE} at a time. Remove one to add another.</span>}
    </div>
  );
}

function AddTicker({ onAdd, watchlist }: { onAdd: (t: string) => void; watchlist: SymbolRow[] }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; rows: SymbolRow[] } | null>(null);
  const [active, setActive] = useState(0);
  const typed = text.trim().toUpperCase();

  useEffect(() => {
    if (!typed) return;
    let live = true;
    const t = window.setTimeout(async () => {
      const r = await api<{ results: SymbolRow[] }>(`/api/symbols/search?q=${encodeURIComponent(typed)}`);
      if (live) setFound({ q: typed, rows: r.ok ? r.data.results.filter((x) => validTicker(x.ticker)) : [] });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [typed]);

  const rows = useMemo((): SymbolRow[] => {
    if (!typed) return watchlist.slice(0, 8);
    const mine = watchlist.filter((w) => w.ticker.startsWith(typed) || (typed.length >= 2 && w.name.toUpperCase().includes(typed)));
    const seen = new Set(mine.map((w) => w.ticker));
    const others = (found?.q === typed ? found.rows : []).filter((x) => !seen.has(x.ticker));
    others.forEach((x) => seen.add(x.ticker));
    const exact = validTicker(typed) && !seen.has(typed) ? [{ ticker: typed, name: "Add this ticker" }] : [];
    return [...exact, ...mine, ...others].slice(0, 10);
  }, [typed, watchlist, found]);
  const sel = Math.min(active, Math.max(0, rows.length - 1));

  const pick = (t: string) => {
    onAdd(t);
    setText("");
    setActive(0);
  };

  return (
    <div className="relative">
      <input
        className="input w-56"
        placeholder="Add a ticker, e.g. MSFT"
        aria-label="Add a ticker"
        role="combobox"
        aria-expanded={open && rows.length > 0}
        aria-controls="compare-add-list"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, rows.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const row = rows[sel];
            if (row) pick(row.ticker);
            else if (validTicker(typed)) pick(typed);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && rows.length > 0 && (
        <ul id="compare-add-list" role="listbox" className="absolute left-0 top-full z-30 mt-1 max-h-72 w-72 overflow-auto rounded-xl border border-line bg-raised p-1 shadow-xl">
          {rows.map((r, i) => (
            <li
              key={r.ticker}
              role="option"
              aria-selected={i === sel}
              className={`flex cursor-pointer items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-sm ${i === sel ? "bg-fg/10" : ""}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(r.ticker);
              }}
            >
              <span className="num font-semibold">{r.ticker}</span>
              <span className="truncate text-xs text-fg3">{r.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HoverLegend({ ready, series, hover, colorFor }: { ready: CompareEntry[]; series: { dates: string[]; values: number[][] }; hover: number | null; colorFor: (t: string) => string }) {
  const i = hover ?? series.dates.length - 1;
  const date = series.dates[i];
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2.5 text-sm" aria-live="off">
      <span className="num w-28 text-xs text-fg3">{date ? fmtDate(date) : ""}</span>
      {ready.map((e, k) => (
        <span key={e.ticker} className="inline-flex items-center gap-1.5">
          <Swatch color={colorFor(e.ticker)} />
          <span className="num font-semibold">{e.ticker}</span>
          <span className="num" style={{ color: tone(series.values[k]?.[i]) }}>
            {signedPct(series.values[k]?.[i], 2)}
          </span>
        </span>
      ))}
    </div>
  );
}

function CompareChart({
  ready,
  series,
  colorFor,
  theme,
  onHover,
}: {
  ready: CompareEntry[];
  series: { dates: string[]; values: number[][] };
  colorFor: (t: string) => string;
  theme: string;
  onHover: (i: number | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const datesRef = useRef(series.dates);
  datesRef.current = series.dates;

  useEffect(() => {
    if (!box.current) return;
    const border = css("--border", "#d3dae5");
    const chart = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: css("--surface", "#ffffff") },
        textColor: css("--text-2", "#4b5768"),
        fontFamily: "JetBrains Mono Variable, ui-monospace, monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: border + "66" } },
      crosshair: { mode: CrosshairMode.Magnet },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderColor: border, rightOffset: 2, fixLeftEdge: true, fixRightEdge: true },
      localization: { priceFormatter: (p: number) => signedPct(p, Math.abs(p) < 10 ? 1 : 0) },
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current = chart;
    ready.forEach((e, k) => {
      const s = chart.addSeries(LineSeries, {
        color: colorFor(e.ticker),
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: e.ticker,
        crosshairMarkerRadius: 4,
      });
      s.setData(series.dates.map((d, i) => ({ time: d as Time, value: series.values[k][i] })));
      if (k === 0) s.createPriceLine({ price: 0, color: css("--text-3", "#7b8696"), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
    });
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((p) => {
      if (p.time === undefined || p.point === undefined) return onHover(null);
      const i = datesRef.current.indexOf(String(p.time));
      onHover(i < 0 ? null : i);
    });
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [ready, series, colorFor, theme, onHover]);

  return <div ref={box} className="h-[380px] w-full" role="img" aria-label={`Percent change of ${ready.map((e) => e.ticker).join(", ")}. The tables below list the figures.`} />;
}

function PerfTable({ ready, stats, colorFor, range }: { ready: CompareEntry[]; stats: ReturnType<typeof perfStats>; colorFor: (t: string) => string; range: CompareRange }) {
  const best = bestIndex(
    stats.map((s) => s.change),
    "high",
  );
  return (
    <section aria-labelledby="perf-table-h">
      <h2 id="perf-table-h" className="mb-3 text-lg font-semibold tracking-tight">
        Over {range === "YTD" ? "the year to date" : range}
      </h2>
      <div className="card overflow-x-auto p-2">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Stock</th>
              <th scope="col" className="text-right" style={{ textAlign: "right" }}>Change</th>
              <th scope="col" className="text-right" style={{ textAlign: "right" }} title="Largest fall from a high within the range">Worst drop</th>
              <th scope="col" className="text-right" style={{ textAlign: "right" }} title="Annualised standard deviation of daily returns">Volatility</th>
              <th scope="col" className="text-right" style={{ textAlign: "right" }} title={`How closely daily moves follow ${ready[0]?.ticker}: 1 is in lockstep, 0 is unrelated`}>
                Correlation with {ready[0]?.ticker}
              </th>
            </tr>
          </thead>
          <tbody>
            {ready.map((e, i) => (
              <tr key={e.ticker}>
                <th scope="row" className="text-left font-normal">
                  <span className="flex items-center gap-2">
                    <Swatch color={colorFor(e.ticker)} />
                    <span>
                      <Link href={`/chart/${encodeURIComponent(e.ticker)}`} className="num font-semibold hover:underline">
                        {e.ticker}
                      </Link>
                      <span className="block max-w-52 truncate text-xs text-fg3">{e.name}</span>
                    </span>
                  </span>
                </th>
                <td className={`num text-right ${i === best ? "font-semibold" : ""}`} style={{ color: tone(stats[i]?.change) }}>
                  {signedPct(stats[i]?.change)}
                  {i === best && <span className="sr-only"> (best)</span>}
                </td>
                <td className="num text-right">{signedPct(stats[i]?.maxDrawdown)}</td>
                <td className="num text-right">{stats[i]?.volatility === null || stats[i] === undefined ? "n/a" : `${stats[i].volatility!.toFixed(1)}%`}</td>
                <td className="num text-right">{i === 0 ? "—" : stats[i]?.correlation === null || stats[i] === undefined ? "n/a" : stats[i].correlation!.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PeerTable({ tickers, entries, colorFor, loading }: { tickers: string[]; entries: Record<string, CompareEntry>; colorFor: (t: string) => string; loading: boolean }) {
  const cols = tickers.map((t) => entries[t]).filter((e): e is CompareEntry => Boolean(e));
  if (cols.length === 0) return loading ? <div className="skeleton h-64 rounded-2xl" /> : null;
  const anyFundamentals = cols.some((c) => c.fundamentals);
  return (
    <section aria-labelledby="peer-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="peer-h" className="text-lg font-semibold tracking-tight">
          Side by side
        </h2>
        <span className="text-xs text-fg3">The best value in each row is in bold, where higher or lower is clearly better.</span>
      </div>
      {!anyFundamentals ? (
        <p className="text-sm text-fg3">No company figures for these tickers. Cryptocurrencies and indexes have none.</p>
      ) : (
        <div className="card overflow-x-auto p-2">
          <table className="table">
            <thead>
              <tr>
                <th scope="col" className="min-w-44">
                  <span className="sr-only">Measure</span>
                </th>
                {cols.map((c) => (
                  <th key={c.ticker} scope="col" className="text-right" style={{ textAlign: "right" }}>
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <Swatch color={colorFor(c.ticker)} />
                      <span className="num">{c.ticker}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {METRIC_GROUPS.map((g) => (
              <tbody key={g.title}>
                <tr>
                  <th scope="rowgroup" colSpan={cols.length + 1} className="eyebrow pt-4 text-left">
                    {g.title}
                  </th>
                </tr>
                {g.rows.map((m) => {
                  const values = cols.map((c) => (c.fundamentals ? m.get(c.fundamentals) : null));
                  const best = bestIndex(values, m.better, m.eligible);
                  return (
                    <tr key={m.label}>
                      <th scope="row" className="text-left font-normal text-fg2" title={m.hint}>
                        {m.label}
                        {m.hint && <span className="block text-[11px] text-fg3">{m.hint}</span>}
                      </th>
                      {cols.map((c, i) => {
                        const v = values[i];
                        return (
                          <td key={c.ticker} className={`num text-right ${i === best ? "font-semibold" : "text-fg2"}`} style={i === best ? { color: "var(--text)" } : undefined}>
                            {v === null || !c.fundamentals ? <span className="text-fg3">n/a</span> : m.fmt(v, c.fundamentals)}
                            {i === best && <span className="sr-only"> (best)</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-fg3">Company figures from Yahoo Finance, latest reported. Not financial advice.</p>
    </section>
  );
}
