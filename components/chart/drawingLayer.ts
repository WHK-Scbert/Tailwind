// Canvas layer attached to the price series. It paints the user's drawings, the market structure
// marks (BOS / CHoCH) and the volume profiles, and answers "what is under the pointer?".
// The chart library calls the renderer on every repaint, so everything stays glued to the bars
// while the user pans, zooms or drags the price scale.
import type { IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, Logical, SeriesAttachedParameter, SeriesType, Time } from "lightweight-charts";
import type { MarketStructure } from "@/lib/chart/structure";
import { anchorPos, indexOfDate } from "@/lib/chart/timeframe";
import { FIB_LEVELS, fibPrice, type Candle, type Drawing } from "@/lib/chart/types";
import { volumeProfile, type VolumeProfile } from "@/lib/chart/volumeProfile";
import { paintExtra, type HitShape } from "./moreDrawings";

export interface Scene {
  candles: Candle[];
  drawings: Drawing[];
  /** The drawing being placed right now, if any. */
  pending: Drawing | null;
  selectedId: string | null;
  hoverId: string | null;
  hidden: boolean;
  structure: MarketStructure | null;
  /** Row count of the visible-range volume profile, or null when it is off. */
  profileRows: number | null;
}

export interface Hit {
  id: string;
  /** Index of the anchor under the pointer, or null when the body of the drawing was hit. */
  handle: number | null;
}

const UP = "#34d399";
const DOWN = "#fb7185";
const FONT = '11px "JetBrains Mono Variable", ui-monospace, monospace';
const FIB_COLORS = ["#8f9bad", "#fb7185", "#fbbf24", "#34d399", "#2dd4bf", "#8ea2ff", "#8f9bad", "#a78bfa", "#f472b6"];
const HIT = 6;

interface Projector {
  w: number;
  h: number;
  xi: (index: number) => number;
  x: (date: string) => number;
  y: (price: number) => number;
}

interface Pt {
  x: number;
  y: number;
}

/** Freehand strokes move as a whole: they have no anchor handles. */
const FREEHAND = new Set(["brush", "highlighter"]);

function distToSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Stretch the segment a-b far past the pane on one or both ends. */
function extend(a: Pt, b: Pt, both: boolean): [Pt, Pt] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return [a, b];
  const k = 20000 / len;
  return [both ? { x: a.x - dx * k, y: a.y - dy * k } : a, { x: b.x + dx * k, y: b.y + dy * k }];
}

const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(2) : n.toFixed(3));
const fmtVol = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}K` : n.toFixed(0));

export class DrawingLayer implements ISeriesPrimitive<Time> {
  scene: Scene = { candles: [], drawings: [], pending: null, selectedId: null, hoverId: null, hidden: false, structure: null, profileRows: null };
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private views: IPrimitivePaneView[];
  private axisViews: ISeriesPrimitiveAxisView[] = [];
  private profileCache: { key: string; profile: VolumeProfile | null } | null = null;
  private fixedProfiles = new Map<string, { key: string; profile: VolumeProfile | null }>();
  /** What each drawing covered on the last paint, for the tools painted by moreDrawings. */
  private shapes = new Map<string, HitShape>();

  constructor() {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.paint(context, mediaSize.width, mediaSize.height)),
    };
    this.views = [{ zOrder: () => "top", renderer: () => renderer }];
  }

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series;
    this.requestUpdate = p.requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  paneViews() {
    return this.views;
  }

  priceAxisViews() {
    return this.axisViews;
  }

  set(patch: Partial<Scene>) {
    Object.assign(this.scene, patch);
    if (patch.drawings || patch.pending !== undefined || patch.hidden !== undefined || patch.selectedId !== undefined) this.rebuildAxisViews();
    this.requestUpdate?.();
  }

  /** Price-scale labels for horizontal lines, like the last-price label. */
  private rebuildAxisViews() {
    const s = this.scene;
    const all = s.hidden ? [] : s.pending ? [...s.drawings, s.pending] : s.drawings;
    this.axisViews = all
      .filter((d) => d.type === "hline" || d.type === "hray")
      .map((d) => ({
        coordinate: () => this.series?.priceToCoordinate(d.points[0].price) ?? -100,
        text: () => fmt(d.points[0].price),
        textColor: () => "#06121f",
        backColor: () => d.color,
      }));
  }

  private projector(w: number, h: number): Projector | null {
    const chart = this.chart;
    const series = this.series;
    if (!chart || !series) return null;
    const ts = chart.timeScale();
    const candles = this.scene.candles;
    const xi = (i: number) => ts.logicalToCoordinate(i as Logical) ?? -1e6;
    return { w, h, xi, x: (date) => xi(indexOfDate(candles, date)), y: (price) => series.priceToCoordinate(price) ?? -1e6 };
  }

  private pts(d: Drawing, p: Projector): Pt[] {
    const c = this.scene.candles;
    return d.points.map((a) => ({ x: p.xi(anchorPos(c, a)), y: p.y(a.price) }));
  }

  private fixedProfile(d: Drawing): { profile: VolumeProfile | null; from: number; to: number } {
    const c = this.scene.candles;
    const i1 = indexOfDate(c, d.points[0].date);
    const i2 = indexOfDate(c, d.points[1].date);
    const from = Math.min(i1, i2);
    const to = Math.max(i1, i2);
    const key = `${c.length}:${c[0]?.date}:${from}:${to}`;
    let hit = this.fixedProfiles.get(d.id);
    if (!hit || hit.key !== key) {
      hit = { key, profile: volumeProfile(c.slice(from, to + 1), 24) };
      this.fixedProfiles.set(d.id, hit);
    }
    return { profile: hit.profile, from, to };
  }

  // ---------- hit testing ----------

  pick(x: number, y: number): Hit | null {
    const s = this.scene;
    if (s.hidden) return null;
    const size = this.chart?.paneSize(0);
    const p = size ? this.projector(size.width, size.height) : null;
    if (!p) return null;
    const m = { x, y };
    // Topmost first; the selected drawing wins so its handles stay reachable.
    const order = [...s.drawings].reverse().sort((a, b) => Number(b.id === s.selectedId) - Number(a.id === s.selectedId));
    for (const d of order) {
      const pts = this.pts(d, p);
      if (!FREEHAND.has(d.type) && (d.id === s.selectedId || d.points.length === 2)) {
        const handle = pts.findIndex((q) => Math.hypot(q.x - x, q.y - y) <= HIT + 3);
        if (handle >= 0 && !(d.type === "hline" && d.id !== s.selectedId)) return { id: d.id, handle };
      }
      if (this.bodyHit(d, pts, m, p)) return { id: d.id, handle: null };
    }
    return null;
  }

  private bodyHit(d: Drawing, pts: Pt[], m: Pt, p: Projector): boolean {
    const [a, b] = pts;
    switch (d.type) {
      case "hline":
        return Math.abs(m.y - a.y) <= HIT;
      case "hray":
        return Math.abs(m.y - a.y) <= HIT && m.x >= a.x - HIT;
      case "vline":
        return Math.abs(m.x - a.x) <= HIT;
      case "text": {
        const width = Math.max(30, (d.text ?? "").length * 7.5);
        return m.x >= a.x - 4 && m.x <= a.x + width && m.y >= a.y - 18 && m.y <= a.y + 6;
      }
      case "trend":
        return distToSegment(m, a, b) <= HIT;
      case "ray":
      case "extended": {
        const [e1, e2] = extend(a, b, d.type === "extended");
        return distToSegment(m, e1, e2) <= HIT;
      }
      case "rect":
      case "measure":
      case "vprofile": {
        const x1 = Math.min(a.x, b.x);
        const x2 = Math.max(a.x, b.x);
        let y1 = Math.min(a.y, b.y);
        let y2 = Math.max(a.y, b.y);
        if (d.type === "vprofile") {
          const { profile } = this.fixedProfile(d);
          if (profile) {
            y1 = p.y(profile.bins[profile.bins.length - 1].to);
            y2 = p.y(profile.bins[0].from);
          }
        }
        if (d.type !== "rect") return m.x >= x1 - HIT && m.x <= x2 + HIT && m.y >= y1 - HIT && m.y <= y2 + HIT;
        const inside = m.x >= x1 - HIT && m.x <= x2 + HIT && m.y >= y1 - HIT && m.y <= y2 + HIT;
        const deep = m.x > x1 + HIT && m.x < x2 - HIT && m.y > y1 + HIT && m.y < y2 - HIT;
        return inside && !deep;
      }
      case "fib": {
        const x1 = Math.min(a.x, b.x);
        const x2 = Math.max(a.x, b.x);
        if (m.x < x1 - HIT || m.x > x2 + HIT) return false;
        return FIB_LEVELS.some((l) => Math.abs(m.y - p.y(fibPrice(d.points[0].price, d.points[1].price, l))) <= HIT) || distToSegment(m, a, b) <= HIT;
      }
      default: {
        const shape = this.shapes.get(d.id);
        if (!shape) return false;
        const reach = d.type === "highlighter" ? HIT + 6 : HIT;
        return shape.boxes.some(([x1, y1, x2, y2]) => m.x >= x1 && m.x <= x2 && m.y >= y1 && m.y <= y2) || shape.segs.some(([q1, q2]) => distToSegment(m, q1, q2) <= reach);
      }
    }
  }

  // ---------- painting ----------

  private paint(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const p = this.projector(w, h);
    const s = this.scene;
    if (!p || s.candles.length === 0) return;
    ctx.save();
    ctx.font = FONT;
    ctx.textBaseline = "middle";
    if (s.profileRows) this.paintVisibleProfile(ctx, p, s.profileRows);
    if (s.structure) this.paintStructure(ctx, p, s.structure);
    this.shapes.clear();
    if (!s.hidden) {
      for (const d of s.drawings) this.paintDrawing(ctx, p, d, d.id === s.selectedId, d.id === s.hoverId);
      if (s.pending) this.paintDrawing(ctx, p, s.pending, true, false);
    }
    ctx.restore();
  }

  private label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, align: CanvasTextAlign = "left", box = false) {
    ctx.textAlign = align;
    if (box) {
      const tw = ctx.measureText(text).width + 8;
      const bx = align === "center" ? x - tw / 2 : align === "right" ? x - tw + 4 : x - 4;
      ctx.fillStyle = "rgba(6,8,13,0.82)";
      ctx.fillRect(bx, y - 8, tw, 16);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  private paintDrawing(ctx: CanvasRenderingContext2D, p: Projector, d: Drawing, selected: boolean, hover: boolean) {
    if (d.points.length === 0) return;
    const pts = this.pts(d, p);
    const [a, b] = pts;
    ctx.strokeStyle = d.color;
    ctx.fillStyle = d.color;
    ctx.lineWidth = d.width + (hover && !selected ? 1 : 0);
    ctx.setLineDash(d.dashed ? [6, 4] : []);
    const line = (q1: Pt, q2: Pt) => {
      ctx.beginPath();
      ctx.moveTo(q1.x, q1.y);
      ctx.lineTo(q2.x, q2.y);
      ctx.stroke();
    };
    switch (d.type) {
      case "hline":
        line({ x: 0, y: a.y }, { x: p.w, y: a.y });
        if (d.text) this.label(ctx, d.text, p.w - 6, a.y - 9, d.color, "right", true);
        break;
      case "hray":
        line(a, { x: p.w, y: a.y });
        break;
      case "vline":
        line({ x: a.x, y: 0 }, { x: a.x, y: p.h });
        this.label(ctx, d.points[0].date, a.x + 5, 10, d.color, "left", true);
        break;
      case "text":
        ctx.font = '13px "Inter Variable", system-ui, sans-serif';
        this.label(ctx, d.text || "Text", a.x, a.y - 6, d.color);
        ctx.font = FONT;
        break;
      case "trend":
        if (b) line(a, b);
        break;
      case "ray":
      case "extended":
        if (b) {
          const [e1, e2] = extend(a, b, d.type === "extended");
          line(e1, e2);
        }
        break;
      case "rect":
        if (b) {
          ctx.globalAlpha = 0.14;
          ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
          ctx.globalAlpha = 1;
          ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        }
        break;
      case "measure":
        if (b) this.paintMeasure(ctx, p, d, a, b);
        break;
      case "fib":
        if (b) this.paintFib(ctx, p, d, a, b);
        break;
      case "vprofile":
        if (b) this.paintFixedProfile(ctx, p, d, a, b);
        break;
      default: {
        const hit: HitShape = { segs: [], boxes: [] };
        const c = this.scene.candles;
        paintExtra({ ctx, w: p.w, h: p.h, candles: c, pos: d.points.map((q) => anchorPos(c, q)), xi: p.xi, y: p.y, hit, fmt, up: UP, down: DOWN }, d, pts);
        this.shapes.set(d.id, hit);
        ctx.globalAlpha = 1;
        ctx.font = FONT;
      }
    }
    ctx.setLineDash([]);
    if (selected && !FREEHAND.has(d.type)) {
      for (const q of pts) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = "#06080d";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = d.color;
        ctx.stroke();
      }
    }
  }

  private paintMeasure(ctx: CanvasRenderingContext2D, p: Projector, d: Drawing, a: Pt, b: Pt) {
    const from = d.points[0];
    const to = d.points[1];
    const diff = to.price - from.price;
    const color = diff >= 0 ? UP : DOWN;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    // Arrow down the middle, pointing at the second anchor.
    const mx = (a.x + b.x) / 2;
    ctx.beginPath();
    ctx.moveTo(mx, a.y);
    ctx.lineTo(mx, b.y);
    const dir = b.y < a.y ? 1 : -1;
    ctx.moveTo(mx - 4, b.y + 6 * dir);
    ctx.lineTo(mx, b.y);
    ctx.lineTo(mx + 4, b.y + 6 * dir);
    ctx.stroke();
    const c = this.scene.candles;
    const bars = Math.abs(indexOfDate(c, to.date) - indexOfDate(c, from.date));
    const pct = from.price !== 0 ? (diff / from.price) * 100 : 0;
    const text = `${diff >= 0 ? "+" : ""}${fmt(diff)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%) · ${bars} bars`;
    this.label(ctx, text, mx, b.y + (b.y < a.y ? -12 : 12), color, "center", true);
  }

  private paintFib(ctx: CanvasRenderingContext2D, p: Projector, d: Drawing, a: Pt, b: Pt) {
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x, x1 + 40);
    const ys = FIB_LEVELS.map((l) => p.y(fibPrice(d.points[0].price, d.points[1].price, l)));
    for (let i = 0; i < FIB_LEVELS.length - 1; i++) {
      ctx.fillStyle = FIB_COLORS[i + 1];
      ctx.globalAlpha = 0.07;
      ctx.fillRect(x1, Math.min(ys[i], ys[i + 1]), x2 - x1, Math.abs(ys[i + 1] - ys[i]));
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = d.width;
    FIB_LEVELS.forEach((l, i) => {
      ctx.strokeStyle = FIB_COLORS[i];
      ctx.beginPath();
      ctx.moveTo(x1, ys[i]);
      ctx.lineTo(x2, ys[i]);
      ctx.stroke();
      this.label(ctx, `${l} (${fmt(fibPrice(d.points[0].price, d.points[1].price, l))})`, x1 + 4, ys[i] - 7, FIB_COLORS[i]);
    });
    ctx.strokeStyle = d.color;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private paintProfileBars(ctx: CanvasRenderingContext2D, p: Projector, profile: VolumeProfile, edge: number, maxWidth: number, dir: 1 | -1) {
    for (const bin of profile.bins) {
      if (bin.volume <= 0) continue;
      const yTop = p.y(bin.to);
      const yBot = p.y(bin.from);
      const height = Math.max(1, yBot - yTop - 1);
      const inValue = bin.to <= profile.valueAreaHigh + 1e-9 && bin.from >= profile.valueAreaLow - 1e-9;
      const full = (bin.volume / profile.maxVolume) * maxWidth;
      const upW = (bin.upVolume / profile.maxVolume) * maxWidth;
      ctx.globalAlpha = inValue ? 0.55 : 0.25;
      ctx.fillStyle = "#2dd4bf";
      ctx.fillRect(dir === 1 ? edge : edge - upW, yTop + 0.5, upW, height);
      ctx.fillStyle = "#f472b6";
      ctx.fillRect(dir === 1 ? edge + upW : edge - full, yTop + 0.5, full - upW, height);
    }
    ctx.globalAlpha = 1;
  }

  private paintFixedProfile(ctx: CanvasRenderingContext2D, p: Projector, d: Drawing, a: Pt, b: Pt) {
    const { profile } = this.fixedProfile(d);
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x);
    ctx.lineWidth = 1;
    ctx.strokeStyle = d.color;
    ctx.setLineDash([3, 3]);
    for (const x of [x1, x2]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, p.h);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (!profile || x2 - x1 < 4) return;
    this.paintProfileBars(ctx, p, profile, x1, x2 - x1, 1);
    const y = p.y(profile.poc);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    this.label(ctx, `POC ${fmt(profile.poc)} · ${fmtVol(profile.total)}`, x1 + 4, y - 9, "#fbbf24", "left", true);
  }

  private paintVisibleProfile(ctx: CanvasRenderingContext2D, p: Projector, rows: number) {
    const range = this.chart?.timeScale().getVisibleLogicalRange();
    const c = this.scene.candles;
    if (!range) return;
    const from = Math.max(0, Math.ceil(range.from));
    const to = Math.min(c.length - 1, Math.floor(range.to));
    if (to < from) return;
    const key = `${c.length}:${c[0].date}:${from}:${to}:${rows}`;
    if (!this.profileCache || this.profileCache.key !== key) this.profileCache = { key, profile: volumeProfile(c.slice(from, to + 1), rows) };
    const profile = this.profileCache.profile;
    if (!profile) return;
    this.paintProfileBars(ctx, p, profile, p.w, p.w * 0.28, -1);
    const y = p.y(profile.poc);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(p.w, y);
    ctx.stroke();
    ctx.setLineDash([]);
    this.label(ctx, `POC ${fmt(profile.poc)}`, p.w - 6, y - 9, "#fbbf24", "right", true);
    this.label(ctx, `VAH ${fmt(profile.valueAreaHigh)}`, p.w - 6, p.y(profile.valueAreaHigh), "#8f9bad", "right", true);
    this.label(ctx, `VAL ${fmt(profile.valueAreaLow)}`, p.w - 6, p.y(profile.valueAreaLow), "#8f9bad", "right", true);
  }

  private paintStructure(ctx: CanvasRenderingContext2D, p: Projector, ms: MarketStructure) {
    const range = this.chart?.timeScale().getVisibleLogicalRange();
    const from = range ? range.from - 2 : -Infinity;
    const to = range ? range.to + 2 : Infinity;
    ctx.lineWidth = 1;
    for (const e of ms.events) {
      if (e.breakIndex < from || e.swingIndex > to) continue;
      const color = e.direction === "bullish" ? UP : DOWN;
      const y = p.y(e.level);
      const x1 = p.xi(e.swingIndex);
      const x2 = p.xi(e.breakIndex);
      ctx.strokeStyle = color;
      ctx.setLineDash(e.type === "CHoCH" ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (x2 - x1 > 26) this.label(ctx, e.type, (x1 + x2) / 2, y + (e.direction === "bullish" ? -8 : 8), color, "center");
    }
    for (const s of ms.swings) {
      if (s.index < from || s.index > to || !s.label) continue;
      const up = s.kind === "high";
      this.label(ctx, s.label, p.xi(s.index), p.y(s.price) + (up ? -10 : 10), up ? "#fca5a5" : "#86efac", "center");
    }
    // The swings still standing: where the next break would happen.
    for (const s of [ms.openHigh, ms.openLow]) {
      if (!s) continue;
      const y = p.y(s.price);
      ctx.strokeStyle = "#8f9bad";
      ctx.setLineDash([1, 4]);
      ctx.beginPath();
      ctx.moveTo(p.xi(s.index), y);
      ctx.lineTo(p.w, y);
      ctx.stroke();
      ctx.setLineDash([]);
      this.label(ctx, `${s.kind === "high" ? "Swing high" : "Swing low"} ${fmt(s.price)}`, p.w - 6, y + (s.kind === "high" ? -9 : 9), "#8f9bad", "right");
    }
  }
}
