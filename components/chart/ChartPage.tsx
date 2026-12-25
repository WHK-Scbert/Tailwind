"use client";
// The full chart page: the workspace fills the window under the site header, with a watchlist of
// the portfolio on the right and a symbol switcher (click the ticker, or just start typing one).
import { validTicker } from "@/lib/asset";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../States";
import { ChartWorkspace, type ChartAccess } from "./ChartWorkspace";
import { BAR_BTN, Icon, ICON_BTN } from "./icons";

export interface WatchItem {
  ticker: string;
  name: string;
  price: number | null;
  changePct: number | null;
  spark: number[];
}

const WATCHLIST_KEY = "mp.chart.watchlist.open.v1";

const priceText = (n: number | null) => (n === null ? "–" : n.toFixed(2));
const pctText = (n: number | null) => (n === null ? "–" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);
const tone = (n: number | null) => (n === null || n === 0 ? "var(--text-2)" : n > 0 ? "var(--pos-mid)" : "var(--neg-mid)");

export function ChartPage({ ticker, name, watched, watchlist, access }: { ticker: string; name: string; watched: boolean; watchlist: WatchItem[]; access: ChartAccess }) {
  const router = useRouter();
  const [top, setTop] = useState(53);
  const [listOpen, setListOpen] = useState(true);
  const [search, setSearch] = useState<string | null>(null);

  // Sit right under the site header, whatever its height, and stop the page behind from scrolling.
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("body > header");
    const measure = () => setTop(header ? header.getBoundingClientRect().bottom : 0);
    measure();
    const ro = header ? new ResizeObserver(measure) : null;
    if (header) ro?.observe(header);
    window.addEventListener("resize", measure);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.scrollTo(0, 0);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    try {
      const v = window.localStorage.getItem(WATCHLIST_KEY);
      if (v !== null) setListOpen(v === "1");
      else setListOpen(window.innerWidth >= 1024);
    } catch {
      // Storage blocked: keep the default.
    }
  }, []);
  const toggleList = () =>
    setListOpen((o) => {
      try {
        window.localStorage.setItem(WATCHLIST_KEY, o ? "0" : "1");
      } catch {}
      return !o;
    });

  const go = (t: string) => {
    setSearch(null);
    if (t !== ticker) router.push(`/chart/${encodeURIComponent(t)}`);
  };

  // Alt+Up / Alt+Down steps through the watchlist.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      const i = watchlist.findIndex((w) => w.ticker === ticker);
      if (i < 0 || watchlist.length < 2) return;
      e.preventDefault();
      const next = watchlist[(i + (e.key === "ArrowDown" ? 1 : watchlist.length - 1)) % watchlist.length];
      router.push(`/chart/${encodeURIComponent(next.ticker)}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [watchlist, ticker, router]);

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 flex bg-bg" style={{ top }}>
      <h1 className="sr-only">
        {ticker} chart, {name}
      </h1>
      <div className="min-w-0 flex-1">
        <ChartWorkspace
          key={ticker}
          ticker={ticker}
          variant="page"
          access={access}
          onSymbolSearch={(initial) => setSearch(initial ?? "")}
          topBarExtra={
            <>
              {watched && (
                <Link href={`/stock/${encodeURIComponent(ticker)}`} className={`${BAR_BTN} hidden whitespace-nowrap sm:inline-flex`} style={{ color: "var(--text-2)" }} title={`Scores, fundamentals, earnings and news for ${ticker}`}>
                  Details
                </Link>
              )}
              <button className={ICON_BTN} aria-pressed={listOpen} onClick={toggleList} aria-label={listOpen ? "Hide watchlist" : "Show watchlist"} title={listOpen ? "Hide watchlist" : "Show watchlist"}>
                <Icon name="list" />
              </button>
            </>
          }
        />
      </div>

      {listOpen && (
        <aside className="absolute inset-y-0 right-0 z-30 flex w-64 flex-col border-l border-line bg-surface shadow-2xl lg:static lg:z-auto lg:shadow-none" aria-label="Watchlist">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <h2 className="text-sm font-semibold">Watchlist</h2>
            <div className="flex items-center">
              <button className={ICON_BTN} onClick={() => setSearch("")} aria-label="Find a symbol" title="Find a symbol">
                <Icon name="search" size={16} />
              </button>
              <button className={ICON_BTN} onClick={toggleList} aria-label="Hide watchlist" title="Hide watchlist">
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-line px-3 py-1.5 text-[11px] uppercase tracking-wide text-fg3">
            <span>Symbol</span>
            <span className="text-right">Last</span>
            <span className="w-14 text-right">Chg%</span>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1">
            {watchlist.length === 0 && <li className="px-3 py-3 text-xs leading-snug text-fg2">No stocks followed yet. You can still chart any stock: find a symbol above.</li>}
            {watchlist.map((w) => {
              const on = w.ticker === ticker;
              return (
                <li key={w.ticker}>
                  <Link
                    href={`/chart/${encodeURIComponent(w.ticker)}`}
                    aria-current={on ? "page" : undefined}
                    className={`grid grid-cols-[1fr_auto_auto] items-center gap-x-3 border-l-2 px-3 py-1.5 hover:bg-raised ${on ? "bg-raised" : ""}`}
                    style={{ color: "var(--text)", borderColor: on ? "var(--accent)" : "transparent" }}
                  >
                    <span className="min-w-0">
                      <span className="num block text-[13px] font-semibold">{w.ticker}</span>
                      <span className="block truncate text-[11px] text-fg2">{w.name}</span>
                    </span>
                    <span className="num text-right text-[13px]">{priceText(w.price)}</span>
                    <span className="num w-14 text-right text-[12px]" style={{ color: tone(w.changePct) }}>
                      {pctText(w.changePct)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-line px-3 py-2 text-[11px] leading-snug text-fg3">
            Your portfolio. Any other stock:{" "}
            <button className="underline" onClick={() => setSearch("")}>
              find a symbol
            </button>
            . Alt+↑ / Alt+↓ steps through the list.
          </p>
        </aside>
      )}

      {search !== null && <SymbolSearch initial={search} watchlist={watchlist} current={ticker} onPick={go} onClose={() => setSearch(null)} />}
    </div>
  );
}

interface SymbolRow {
  ticker: string;
  name: string;
  changePct?: number | null;
}


function SymbolSearch({ initial, watchlist, current, onPick, onClose }: { initial: string; watchlist: WatchItem[]; current: string; onPick: (t: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(initial);
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ q: string; rows: SymbolRow[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const end = input.current?.value.length ?? 0;
    input.current?.setSelectionRange(end, end);
  }, []);
  const typed = q.trim().toUpperCase();
  // Any symbol, not only the watchlist: ask the data provider a moment after the typing stops.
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
  const results = useMemo((): SymbolRow[] => {
    if (!typed) return watchlist;
    const starts = watchlist.filter((w) => w.ticker.startsWith(typed));
    const rest = watchlist.filter((w) => !w.ticker.startsWith(typed) && (w.ticker.includes(typed) || (typed.length >= 2 && w.name.toUpperCase().includes(typed))));
    const mine: SymbolRow[] = [...starts, ...rest];
    const seen = new Set(mine.map((w) => w.ticker));
    const others = (found?.q === typed ? found.rows : []).filter((x) => !seen.has(x.ticker));
    // The ticker exactly as typed always opens, even when the search does not list it.
    const exact = validTicker(typed) && !seen.has(typed) && !others.some((x) => x.ticker === typed) ? [{ ticker: typed, name: "Open this symbol" }] : [];
    return [...mine, ...others, ...exact];
  }, [typed, watchlist, found]);
  const sel = Math.min(active, Math.max(0, results.length - 1));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Find a symbol" className="w-full max-w-md overflow-hidden rounded-xl border border-line bg-raised shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Icon name="search" size={16} />
          <input
            ref={input}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            style={{ outline: "none" }}
            value={q}
            placeholder="Ticker, company or coin"
            aria-label="Ticker, company or coin"
            aria-controls="symbol-results"
            aria-activedescendant={results[sel] ? `sym-${results[sel].ticker}` : undefined}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && results[sel]) {
                e.preventDefault();
                onPick(results[sel].ticker);
              }
            }}
          />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-fg3">Esc</kbd>
        </div>
        <ul id="symbol-results" role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
          {results.map((w, i) => (
            <li
              key={w.ticker}
              id={`sym-${w.ticker}`}
              role="option"
              aria-selected={i === sel}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${i === sel ? "bg-surface" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => onPick(w.ticker)}
            >
              <span className="num w-16 shrink-0 text-sm font-semibold">{w.ticker}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-fg2">{w.name}</span>
              {w.ticker === current && <span className="text-[11px] text-accent">open</span>}
              {w.changePct !== undefined && (
                <span className="num text-xs" style={{ color: tone(w.changePct) }}>
                  {pctText(w.changePct)}
                </span>
              )}
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-4 text-sm text-fg2">{typed ? <>No symbol matches &ldquo;{q}&rdquo;.</> : "Type a ticker or a company name. Any stock opens, on or off your watchlist."}</li>}
        </ul>
      </div>
    </div>
  );
}
