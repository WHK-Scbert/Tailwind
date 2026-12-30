"use client";
// Sector heatmap: one tile per stock, sized by market value, grouped by sector, coloured by today's move.
import Link from "next/link";
import { useMemo, useState } from "react";
import { HEAT, HEAT_CAP, heatColor, heatmapLayout, type HeatSector, type Rect, type SectorRoll, type StockSnap } from "@/lib/overview/compute";

const signed = (n: number, d = 2) => `${n > 0 ? "+" : ""}${n.toFixed(d)}%`;

function capText(n: number | null) {
  if (!n) return "n/a";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)} trillion`;
  return `$${(n / 1e9).toFixed(0)} billion`;
}

// Layout boxes: wide on larger screens, tall on phones. Units are arbitrary; tiles are placed in percent.
const WIDE = { w: 1200, h: 620, header: 20 };
const TALL = { w: 400, h: 760, header: 18 };

const pct = (r: Rect, box: { w: number; h: number }) => ({ left: `${(r.x / box.w) * 100}%`, top: `${(r.y / box.h) * 100}%`, width: `${(r.w / box.w) * 100}%`, height: `${(r.h / box.h) * 100}%` });

function Map({ layout, box, bySymbol, onHover, className }: { layout: HeatSector[]; box: { w: number; h: number; header: number }; bySymbol: Record<string, StockSnap>; onHover: (t: string | null) => void; className: string }) {
  return (
    <div className={`relative w-full overflow-hidden rounded-xl ${className}`} style={{ aspectRatio: `${box.w} / ${box.h}`, background: "var(--surface)" }} onMouseLeave={() => onHover(null)}>
      {layout.map((sec) => (
        <div key={sec.sectorId} className="absolute" style={pct(sec.rect, box)}>
          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-1 overflow-hidden px-1.5 text-[10px] font-semibold uppercase tracking-wide text-fg2 sm:text-[11px]" style={{ height: `${((box.header / sec.rect.h) * 100).toFixed(2)}%`, maxHeight: 20 }}>
            <span className="truncate">{sec.name}</span>
            <span className="num shrink-0" style={{ color: sec.changePct >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
              {signed(sec.changePct, 1)}
            </span>
          </div>
        </div>
      ))}
      {layout.flatMap((sec) =>
        sec.tiles.map((t) => {
          const s = bySymbol[t.ticker];
          if (!s) return null;
          const area = (t.rect.w / box.w) * (t.rect.h / box.h);
          const big = area > 0.012;
          const mid = area > 0.004;
          return (
            <Link
              key={t.ticker}
              href={`/chart/${encodeURIComponent(t.ticker)}`}
              className="absolute flex flex-col items-center justify-center overflow-hidden text-center text-white outline-offset-[-2px] transition-[filter] hover:brightness-110 focus-visible:z-10"
              style={{ ...pct(t.rect, box), color: "#fff", background: heatColor(s.changePct), boxShadow: "inset 0 0 0 1px var(--surface)" }}
              aria-label={`${t.ticker}, ${s.name}: ${signed(s.changePct)} today`}
              onMouseEnter={() => onHover(t.ticker)}
              onFocus={() => onHover(t.ticker)}
              onBlur={() => onHover(null)}
            >
              {mid && <span className={`num font-semibold leading-tight ${big ? "text-sm sm:text-base" : "text-[10px] sm:text-xs"}`}>{t.ticker}</span>}
              {mid && <span className={`num leading-tight opacity-90 ${big ? "text-xs sm:text-sm" : "text-[9px] sm:text-[11px]"}`}>{signed(s.changePct, 1)}</span>}
            </Link>
          );
        }),
      )}
    </div>
  );
}

export function SectorHeatmap({ sectors }: { sectors: SectorRoll[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const bySymbol = useMemo(() => Object.fromEntries(sectors.flatMap((s) => s.stocks.map((x) => [x.ticker, x]))), [sectors]);
  const wide = useMemo(() => heatmapLayout(sectors, WIDE.w, WIDE.h, WIDE.header), [sectors]);
  const tall = useMemo(() => heatmapLayout(sectors, TALL.w, TALL.h, TALL.header), [sectors]);
  const h = hover ? bySymbol[hover] : null;
  const sectorName = (t: string) => sectors.find((s) => s.stocks.some((x) => x.ticker === t))?.name ?? "";

  return (
    <div>
      <div className="card p-2">
        <Map layout={wide} box={WIDE} bySymbol={bySymbol} onHover={setHover} className="max-sm:hidden" />
        <Map layout={tall} box={TALL} bySymbol={bySymbol} onHover={setHover} className="sm:hidden" />
      </div>
      <div className="mt-2 flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-fg2">
        <div aria-live="polite" className="min-w-0">
          {h ? (
            <span>
              <span className="num font-semibold text-fg">{h.ticker}</span> {h.name} · {sectorName(h.ticker)} · <span className="num">${h.price.toFixed(2)}</span>{" "}
              <span className="num font-semibold" style={{ color: h.changePct >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                {signed(h.changePct)}
              </span>{" "}
              · market value <span className="num">{capText(h.marketCap)}</span>
            </span>
          ) : (
            <span className="text-fg3">Tile size is market value; colour is today&apos;s move. Point at a tile for details, click to open its chart.</span>
          )}
        </div>
        <div className="flex items-center gap-2" aria-label={`Colour scale from ${-HEAT_CAP}% or lower in red to ${HEAT_CAP}% or higher in green`}>
          <span className="num">−{HEAT_CAP}%</span>
          <span aria-hidden className="h-2.5 w-40 rounded-full" style={{ background: `linear-gradient(90deg, ${HEAT.neg}, ${HEAT.mid}, ${HEAT.pos})` }} />
          <span className="num">+{HEAT_CAP}%</span>
        </div>
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs text-fg2 hover:text-fg">Show as a table</summary>
        <div className="card mt-2 max-h-96 overflow-auto p-2">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Stock</th>
                <th scope="col">Sector</th>
                <th scope="col" className="text-right">Price</th>
                <th scope="col" className="text-right">Today</th>
                <th scope="col" className="text-right">Market value</th>
              </tr>
            </thead>
            <tbody>
              {sectors.flatMap((sec) =>
                sec.stocks.map((s) => (
                  <tr key={s.ticker}>
                    <th scope="row" className="text-left font-normal">
                      <Link href={`/chart/${encodeURIComponent(s.ticker)}`} className="num font-semibold hover:underline">
                        {s.ticker}
                      </Link>
                      <span className="ml-2 text-xs text-fg3">{s.name}</span>
                    </th>
                    <td className="text-fg2">{sec.name}</td>
                    <td className="num text-right">${s.price.toFixed(2)}</td>
                    <td className="num text-right" style={{ color: s.changePct >= 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                      {signed(s.changePct)}
                    </td>
                    <td className="num text-right">{capText(s.marketCap)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
