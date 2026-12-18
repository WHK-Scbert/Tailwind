"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getJson } from "@/lib/client";
import type { SearchResult } from "@/lib/types";

export function SearchBox({ compact = false, autoFocus = false }: { compact?: boolean; autoFocus?: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      getJson<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}`, ctrl.signal)
        .then((d) => {
          setResults(d.results);
          setActive(0);
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const go = (symbol: string) => {
    setOpen(false);
    setQuery("");
    setResults([]);
    router.push(`/stock/${encodeURIComponent(symbol)}`);
  };

  const shown = query.trim() ? results : [];

  return (
    <div ref={boxRef} className="relative">
      <input
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            const pick = shown[active]?.symbol ?? query.trim().toUpperCase();
            if (pick) go(pick);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder="Search ticker or company…"
        aria-label="Search ticker or company"
        className={`w-full rounded-lg border border-line bg-panel text-fg outline-none placeholder:text-muted focus:border-accent ${
          compact ? "px-3 py-1.5 text-sm" : "px-4 py-3 text-base"
        }`}
      />
      {open && shown.length > 0 && (
        <ul className="absolute z-40 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-line bg-panel shadow-xl">
          {shown.map((r, i) => (
            <li key={r.symbol}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(r.symbol)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm ${i === active ? "bg-panel-2" : ""}`}
              >
                <span className="w-20 shrink-0 font-mono font-semibold">{r.symbol}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{r.name}</span>
                <span className="shrink-0 text-xs text-muted">{r.exchange}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
