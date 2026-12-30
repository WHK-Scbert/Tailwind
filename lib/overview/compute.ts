// Pure maths for the Market page: breadth counts, sector roll-ups and the heatmap layout.
// Shared with client components.
import { SECTORS, SECTOR_OF } from "./universe";

/** One stock's figures for the heatmap and breadth, from a single quote. */
export interface StockSnap {
  ticker: string;
  name: string;
  price: number;
  changePct: number;
  marketCap: number | null;
  avg50: number | null;
  avg200: number | null;
  high52: number | null;
  low52: number | null;
}

export interface GaugeSnap {
  symbol: string;
  label: string;
  kind: "index" | "yield" | "fund";
  price: number;
  changePct: number;
  /** Change in the quote's own units (points, or yield percentage points). */
  change: number;
}

/** A sector fund's returns, in percent. Null when there is not enough history. */
export interface SectorPerf {
  sectorId: string;
  name: string;
  etf: string;
  d1: number | null;
  w1: number | null;
  m1: number | null;
  m3: number | null;
  ytd: number | null;
  y1: number | null;
}

export interface Breadth {
  total: number;
  advancers: number;
  decliners: number;
  unchanged: number;
  /** Counted over the stocks that have the average. */
  above50: number;
  with50: number;
  above200: number;
  with200: number;
  /** Within 2% of the 52-week high or low. */
  nearHigh: number;
  nearLow: number;
}

/** Moves smaller than this count as unchanged. */
const FLAT = 0.005;

export function breadthOf(snaps: StockSnap[]): Breadth {
  const b: Breadth = { total: snaps.length, advancers: 0, decliners: 0, unchanged: 0, above50: 0, with50: 0, above200: 0, with200: 0, nearHigh: 0, nearLow: 0 };
  for (const s of snaps) {
    if (s.changePct > FLAT) b.advancers++;
    else if (s.changePct < -FLAT) b.decliners++;
    else b.unchanged++;
    if (s.avg50) {
      b.with50++;
      if (s.price > s.avg50) b.above50++;
    }
    if (s.avg200) {
      b.with200++;
      if (s.price > s.avg200) b.above200++;
    }
    if (s.high52 && s.price >= s.high52 * 0.98) b.nearHigh++;
    if (s.low52 && s.price <= s.low52 * 1.02) b.nearLow++;
  }
  return b;
}

export const pctOf = (n: number, of: number) => (of ? (n / of) * 100 : 0);

export interface SectorRoll {
  sectorId: string;
  name: string;
  stocks: StockSnap[];
  /** Sum of market values; stocks with no value count as the sector's smallest. */
  cap: number;
  /** Market-value-weighted average change of the stocks shown. */
  changePct: number;
  breadth: Breadth;
}

/** Group stocks by sector, biggest first inside each sector, sectors by total value. */
export function rollUp(snaps: StockSnap[]): SectorRoll[] {
  const out: SectorRoll[] = [];
  for (const sec of SECTORS) {
    const stocks = snaps.filter((s) => SECTOR_OF[s.ticker] === sec.id);
    if (!stocks.length) continue;
    const known = stocks.map((s) => s.marketCap ?? 0).filter((c) => c > 0);
    const floor = known.length ? Math.min(...known) : 1;
    const weight = (s: StockSnap) => (s.marketCap && s.marketCap > 0 ? s.marketCap : floor);
    const cap = stocks.reduce((t, s) => t + weight(s), 0);
    const changePct = stocks.reduce((t, s) => t + weight(s) * s.changePct, 0) / cap;
    out.push({ sectorId: sec.id, name: sec.name, stocks: [...stocks].sort((a, b) => weight(b) - weight(a)), cap, changePct, breadth: breadthOf(stocks) });
  }
  return out.sort((a, b) => b.cap - a.cap);
}

/** Percent return from `from` to `to`. */
export function ret(from: number | null | undefined, to: number | null | undefined): number | null {
  if (!from || to === null || to === undefined) return null;
  return ((to - from) / from) * 100;
}

/**
 * Returns over standard periods from daily closes (oldest first, [date, close]).
 * Each period compares the latest close with the last close on or before the start date.
 */
export function periodReturns(closes: [string, number][], today: string): Omit<SectorPerf, "sectorId" | "name" | "etf"> {
  if (closes.length < 2) return { d1: null, w1: null, m1: null, m3: null, ytd: null, y1: null };
  const last = closes[closes.length - 1][1];
  const before = (ymd: string) => {
    let v: number | null = null;
    for (const [d, c] of closes) {
      if (d <= ymd) v = c;
      else break;
    }
    return v;
  };
  const shift = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().slice(0, 10);
  };
  const first = closes[0][0];
  const at = (ymd: string) => (ymd < first ? null : before(ymd));
  return {
    d1: ret(closes[closes.length - 2][1], last),
    w1: ret(at(shift(7)), last),
    m1: ret(at(shift(30)), last),
    m3: ret(at(shift(91)), last),
    // Last close of the previous year.
    ytd: ret(at(`${Number(today.slice(0, 4)) - 1}-12-31`), last),
    y1: ret(at(shift(365)), last),
  };
}

// ---------- heatmap layout (squarified treemap) ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placed<T> extends Rect {
  item: T;
}

function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

/**
 * Lay items out in `box` with areas proportional to their values, keeping tiles close to square
 * (Bruls, Huizing and van Wijk's squarified treemap). Items with a value of 0 or less are dropped.
 */
export function squarify<T>(items: T[], value: (t: T) => number, box: Rect): Placed<T>[] {
  const list = items.map((item) => ({ item, v: value(item) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const total = list.reduce((t, x) => t + x.v, 0);
  if (!total || box.w <= 0 || box.h <= 0) return [];
  const scale = (box.w * box.h) / total;
  const areas = list.map((x) => ({ item: x.item, a: x.v * scale }));
  const out: Placed<T>[] = [];
  let { x, y, w, h } = box;
  let i = 0;
  while (i < areas.length) {
    const side = Math.min(w, h);
    const row = [areas[i]];
    i++;
    while (i < areas.length && worst([...row, areas[i]].map((r) => r.a), side) <= worst(row.map((r) => r.a), side)) {
      row.push(areas[i]);
      i++;
    }
    const sum = row.reduce((t, r) => t + r.a, 0);
    if (w >= h) {
      // Column on the left.
      const cw = sum / h;
      let cy = y;
      for (const r of row) {
        const rh = r.a / cw;
        out.push({ item: r.item, x, y: cy, w: cw, h: rh });
        cy += rh;
      }
      x += cw;
      w -= cw;
    } else {
      // Row along the top.
      const rh = sum / w;
      let cx = x;
      for (const r of row) {
        const rw = r.a / rh;
        out.push({ item: r.item, x: cx, y, w: rw, h: rh });
        cx += rw;
      }
      y += rh;
      h -= rh;
    }
  }
  return out;
}

export interface HeatTile {
  ticker: string;
  sectorId: string;
  rect: Rect;
}

export interface HeatSector {
  sectorId: string;
  name: string;
  changePct: number;
  rect: Rect;
  tiles: HeatTile[];
}

/** Sectors first, then stocks inside each sector. Coordinates are in a w by h box. */
export function heatmapLayout(sectors: SectorRoll[], w: number, h: number, header = 0): HeatSector[] {
  return squarify(sectors, (s) => s.cap, { x: 0, y: 0, w, h }).map(({ item: sec, x, y, w: sw, h: sh }) => {
    const inner = { x, y: y + header, w: sw, h: Math.max(0, sh - header) };
    const known = sec.stocks.map((s) => s.marketCap ?? 0).filter((c) => c > 0);
    const floor = known.length ? Math.min(...known) : 1;
    const tiles = squarify(sec.stocks, (s) => (s.marketCap && s.marketCap > 0 ? s.marketCap : floor), inner).map((p) => ({ ticker: p.item.ticker, sectorId: sec.sectorId, rect: { x: p.x, y: p.y, w: p.w, h: p.h } }));
    return { sectorId: sec.sectorId, name: sec.name, changePct: sec.changePct, rect: { x, y, w: sw, h: sh }, tiles };
  });
}

// ---------- colour ----------

/** Fixed colours (both themes) so white text keeps at least 4.5:1 contrast on every tile. */
export const HEAT = { neg: "#b91c1c", mid: "#4b5563", pos: "#15803d" };
/** A move this large or larger gets the full colour. */
export const HEAT_CAP = 3;

/** Diverging fill: red for falls, grey for flat, green for gains, stronger with the size of the move. */
export function heatColor(pct: number): string {
  const t = Math.min(1, Math.abs(pct) / HEAT_CAP);
  const k = Math.round(Math.sqrt(t) * 100);
  return `color-mix(in oklab, ${pct >= 0 ? HEAT.pos : HEAT.neg} ${k}%, ${HEAT.mid})`;
}
