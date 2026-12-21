// Painters for the drawing tools beyond the basic lines: channels, pitchforks, Fibonacci and Gann
// tools, chart patterns, position and forecast tools, shapes and notes.
// Each painter draws through the helpers below, which also record what was drawn, so the layer
// can tell which drawing is under the pointer without a second description of every shape.
import type { Candle, Drawing } from "@/lib/chart/types";

export interface Pt {
  x: number;
  y: number;
}

/** What a drawing covered on its last paint: line segments and filled boxes, in pane pixels. */
export interface HitShape {
  segs: [Pt, Pt][];
  boxes: [number, number, number, number][];
}

export interface PaintEnv {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  candles: Candle[];
  /** Bar-axis position of each anchor (index plus shift). */
  pos: number[];
  xi: (index: number) => number;
  y: (price: number) => number;
  hit: HitShape;
  fmt: (n: number) => string;
  up: string;
  down: string;
}

const NOTE_FONT = '12px "Inter Variable", system-ui, sans-serif';
const MONO = '11px "JetBrains Mono Variable", ui-monospace, monospace';
const FIB_EXT = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
const FIB_CH = [0, 0.382, 0.5, 0.618, 1, 1.618];
const FIB_TIME = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55];
const FIB_FAN = [0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_CIRCLE = [0.382, 0.5, 0.618, 1, 1.618];
const FIB_ARC = [0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_TREND_TIME = [0, 0.382, 0.618, 1, 1.382, 1.618, 2, 2.618, 3];
const PHI = (1 + Math.sqrt(5)) / 2;
const GANN: [string, number][] = [
  ["1x8", 8],
  ["1x4", 4],
  ["1x3", 3],
  ["1x2", 2],
  ["1x1", 1],
  ["2x1", 1 / 2],
  ["3x1", 1 / 3],
  ["4x1", 1 / 4],
  ["8x1", 1 / 8],
];
const GANN_BOX = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
const LEVEL_COLORS = ["#8f9bad", "#fb7185", "#fbbf24", "#34d399", "#2dd4bf", "#8ea2ff", "#a78bfa", "#f472b6", "#fb923c", "#a3e635"];

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Black or white, whichever reads on the colour. */
function inkOn(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return "#06121f";
  const n = parseInt(m[1], 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? "#06121f" : "#ffffff";
}

/** Paint one drawing. Returns false for a type this module does not handle. */
export function paintExtra(env: PaintEnv, d: Drawing, pts: Pt[]): boolean {
  const { ctx, hit } = env;
  const [a, b, c] = pts;
  const price = (i: number) => d.points[i].price;

  const seg = (p: Pt, q: Pt) => {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    hit.segs.push([p, q]);
  };
  const path = (q: Pt[], close = false, fill = 0) => {
    if (q.length < 2) return;
    ctx.beginPath();
    q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (close) ctx.closePath();
    if (fill) {
      ctx.globalAlpha = fill;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
    for (let i = 0; i + 1 < q.length; i++) hit.segs.push([q[i], q[i + 1]]);
    if (close) hit.segs.push([q[q.length - 1], q[0]]);
  };
  const curve = (at: (t: number) => Pt, close = false, fill = 0, steps = 40) => path(Array.from({ length: steps + (close ? 0 : 1) }, (_, i) => at(i / steps)), close, fill);
  const dashed = (fn: () => void, on = true) => {
    const keep = ctx.getLineDash();
    ctx.setLineDash(on ? [4, 4] : []);
    fn();
    ctx.setLineDash(keep);
  };
  const tint = (q: Pt[], alpha: number, color = d.color) => {
    if (q.length < 3) return;
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  const far = (p: Pt, q: Pt, both = false): [Pt, Pt] => {
    const v = sub(q, p);
    const len = Math.hypot(v.x, v.y);
    if (len < 0.5) return [p, q];
    const k = 20000 / len;
    return [both ? { x: p.x - v.x * k, y: p.y - v.y * k } : p, { x: q.x + v.x * k, y: q.y + v.y * k }];
  };
  /** Small boxed label. */
  const tag = (text: string, x: number, y: number, color = d.color, align: CanvasTextAlign = "left") => {
    ctx.save();
    ctx.font = MONO;
    ctx.setLineDash([]);
    const tw = ctx.measureText(text).width + 8;
    const bx = align === "center" ? x - tw / 2 : align === "right" ? x - tw + 4 : x - 4;
    ctx.fillStyle = "rgba(6,8,13,0.82)";
    ctx.fillRect(bx, y - 8, tw, 16);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    ctx.restore();
    hit.boxes.push([bx, y - 8, bx + tw, y + 8]);
  };
  /** Filled bubble holding the drawing's text. (x, y) is the bubble's bottom left corner. Returns its box. */
  const bubble = (text: string, x: number, y: number, centered = false): [number, number, number, number] => {
    ctx.save();
    ctx.font = NOTE_FONT;
    ctx.setLineDash([]);
    const lines = (text || " ").split("\n").slice(0, 6);
    const tw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
    const th = lines.length * 15 + 8;
    const bx = centered ? x - tw / 2 : x;
    const by = y - th;
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 5);
    ctx.fill();
    ctx.fillStyle = inkOn(d.color);
    ctx.textAlign = "left";
    lines.forEach((l, i) => ctx.fillText(l, bx + 7, by + 12 + i * 15));
    ctx.restore();
    hit.boxes.push([bx, by, bx + tw, by + th]);
    return [bx, by, bx + tw, by + th];
  };
  const head = (from: Pt, to: Pt, size = 9) => {
    const ang = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.save();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - size * Math.cos(ang - 0.42), to.y - size * Math.sin(ang - 0.42));
    ctx.lineTo(to.x - size * Math.cos(ang + 0.42), to.y - size * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  const letters = (names: string[], q: Pt[] = pts) => {
    q.forEach((p, i) => {
      if (!names[i]) return;
      const up = (q[i - 1] ?? q[i + 1] ?? p).y >= p.y;
      tag(names[i], p.x, p.y + (up ? -13 : 13), d.color, "center");
    });
  };
  const ratio = (i: number, j: number, value: number) => {
    if (!pts[i] || !pts[j] || !Number.isFinite(value)) return;
    dashed(() => seg(pts[i], pts[j]));
    const m = mid(pts[i], pts[j]);
    tag(value.toFixed(3), m.x, m.y, d.color, "center");
  };
  const leg = (i: number, j: number) => Math.abs(price(j) - price(i));
  const bars = (i = 0, j = 1) => Math.round(Math.abs(env.pos[j] - env.pos[i]));
  const pct = (from: number, to: number) => (from !== 0 ? ((to - from) / from) * 100 : 0);
  const signed = (n: number, digits = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(digits)}`;

  /** One candle of a copied or imagined run of bars. */
  const bar = (at: number, o: number, hi: number, lo: number, cl: number, wide: number) => {
    const x = env.xi(at);
    if (x < -20 || x > env.w + 20) return;
    const color = cl >= o ? env.up : env.down;
    ctx.save();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, env.y(hi));
    ctx.lineTo(x, env.y(lo));
    ctx.stroke();
    const top = Math.min(env.y(o), env.y(cl));
    ctx.fillRect(x - wide / 2, top, wide, Math.max(1, Math.abs(env.y(o) - env.y(cl))));
    ctx.restore();
    hit.boxes.push([x - wide / 2, env.y(hi), x + wide / 2, env.y(lo)]);
  };
  const barWidth = () => Math.max(1, Math.abs(env.xi(1) - env.xi(0)) * 0.6);

  switch (d.type) {
    // ---------- lines ----------
    case "infoline": {
      if (!b) return true;
      seg(a, b);
      const diff = price(1) - price(0);
      const m = mid(a, b);
      const deg = (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI;
      tag(`${signed(diff)} (${signed(pct(price(0), price(1)))}%) · ${bars()} bars · ${deg.toFixed(1)}°`, m.x + 8, m.y - 12, diff >= 0 ? env.up : env.down);
      return true;
    }
    case "angle": {
      if (!b) return true;
      seg(a, b);
      dashed(() => seg(a, { x: a.x + 60, y: a.y }));
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 28, Math.min(0, ang), Math.max(0, ang));
      ctx.stroke();
      tag(`${((-ang * 180) / Math.PI).toFixed(1)}°`, a.x + 66, a.y);
      return true;
    }
    case "cross":
      seg({ x: 0, y: a.y }, { x: env.w, y: a.y });
      seg({ x: a.x, y: 0 }, { x: a.x, y: env.h });
      tag(env.fmt(price(0)), env.w - 6, a.y - 9, d.color, "right");
      return true;
    case "channel":
    case "fibchannel": {
      if (!b) return true;
      seg(a, b);
      if (!c) return true;
      // The third anchor sets how far the parallel line sits from the first.
      const slope = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x);
      const off = { x: 0, y: c.y - (a.y + slope * (c.x - a.x)) };
      if (d.type === "channel") {
        tint([a, b, add(b, off), add(a, off)], 0.08);
        seg(add(a, off), add(b, off));
        dashed(() => seg(add(a, { x: 0, y: off.y / 2 }), add(b, { x: 0, y: off.y / 2 })));
      } else {
        FIB_CH.forEach((l, i) => {
          if (l === 0) return;
          const o = { x: 0, y: off.y * l };
          ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
          seg(add(a, o), add(b, o));
          tag(String(l), Math.max(a.x, b.x) + 6, (a.x > b.x ? a.y : b.y) + o.y, LEVEL_COLORS[i % LEVEL_COLORS.length]);
        });
      }
      return true;
    }
    case "regression": {
      if (!b) return true;
      const cs = env.candles;
      const from = Math.max(0, Math.min(cs.length - 1, Math.round(Math.min(env.pos[0], env.pos[1]))));
      const to = Math.max(0, Math.min(cs.length - 1, Math.round(Math.max(env.pos[0], env.pos[1]))));
      const n = to - from + 1;
      if (n < 3) {
        dashed(() => seg(a, b));
        return true;
      }
      let sx = 0;
      let sy = 0;
      let sxy = 0;
      let sxx = 0;
      for (let i = 0; i < n; i++) {
        const v = cs[from + i].close;
        sx += i;
        sy += v;
        sxy += i * v;
        sxx += i * i;
      }
      const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
      const base = (sy - slope * sx) / n;
      let dev = 0;
      for (let i = 0; i < n; i++) dev += (cs[from + i].close - (base + slope * i)) ** 2;
      const sd = Math.sqrt(dev / n);
      const at = (i: number, k: number): Pt => ({ x: env.xi(from + i), y: env.y(base + slope * i + k * sd) });
      tint([at(0, 2), at(n - 1, 2), at(n - 1, -2), at(0, -2)], 0.08);
      seg(at(0, 2), at(n - 1, 2));
      seg(at(0, -2), at(n - 1, -2));
      dashed(() => seg(at(0, 0), at(n - 1, 0)));
      tag(`${n} bars · ±2σ ${env.fmt(sd * 2)}`, at(n - 1, 2).x + 6, at(n - 1, 2).y);
      return true;
    }
    case "flattop": {
      if (!b) return true;
      seg(a, b);
      if (!c) return true;
      const f1 = { x: a.x, y: c.y };
      const f2 = { x: b.x, y: c.y };
      tint([a, b, f2, f1], 0.1);
      seg(f1, f2);
      return true;
    }

    // ---------- pitchforks ----------
    case "pitchfork":
    case "schiff":
    case "modschiff": {
      if (!b) return true;
      if (!c) {
        seg(a, b);
        return true;
      }
      // The handle starts at the first anchor, or between the first two for the Schiff variants.
      const origin = d.type === "pitchfork" ? a : d.type === "schiff" ? { x: a.x, y: (a.y + b.y) / 2 } : mid(a, b);
      const m = mid(b, c);
      const dir = sub(m, origin);
      seg(b, c);
      seg(...far(origin, m));
      seg(...far(b, add(b, dir)));
      seg(...far(c, add(c, dir)));
      dashed(() => {
        seg(...far(mid(b, m), add(mid(b, m), dir)));
        seg(...far(mid(c, m), add(mid(c, m), dir)));
      });
      if (d.type !== "pitchfork") dashed(() => seg(a, b));
      return true;
    }

    // ---------- Fibonacci and Gann ----------
    case "fibext": {
      if (!b) return true;
      dashed(() => seg(a, b));
      if (!c) return true;
      dashed(() => seg(b, c));
      const move = price(1) - price(0);
      const x1 = Math.min(a.x, b.x, c.x);
      const x2 = Math.max(a.x, b.x, c.x) + 120;
      FIB_EXT.forEach((l, i) => {
        const v = price(2) + move * l;
        const y = env.y(v);
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        seg({ x: x1, y }, { x: x2, y });
        tag(`${l} (${env.fmt(v)})`, x1 + 4, y - 8, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "fibtime": {
      if (!b) return true;
      const step = env.pos[1] - env.pos[0];
      dashed(() => seg(a, b));
      FIB_TIME.forEach((l, i) => {
        const x = env.xi(env.pos[0] + step * l);
        if (x < -50 || x > env.w + 50) return;
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        seg({ x, y: 0 }, { x, y: env.h });
        tag(String(l), x + 4, env.h - 12, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "fibfan": {
      if (!b) return true;
      FIB_FAN.forEach((l, i) => {
        const q = { x: b.x, y: a.y + (b.y - a.y) * l };
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        seg(...far(a, q));
        tag(String(l), q.x + 6, q.y, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "fibcircle": {
      if (!b) return true;
      const r = dist(a, b);
      dashed(() => seg(a, b));
      FIB_CIRCLE.forEach((l, i) => {
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        curve((t) => ({ x: a.x + r * l * Math.cos(t * Math.PI * 2), y: a.y + r * l * Math.sin(t * Math.PI * 2) }), true);
        tag(String(l), a.x + r * l + 4, a.y, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "gannfan": {
      if (!b) return true;
      GANN.forEach(([name, k], i) => {
        const q = { x: b.x, y: a.y + (b.y - a.y) * k };
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        seg(...far(a, q));
        const lx = a.x + (b.x - a.x) * Math.min(1, 1 / k);
        const ly = a.y + (b.y - a.y) * Math.min(1, k);
        tag(name, lx + 4, ly, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "gannbox": {
      if (!b) return true;
      tint([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], 0.05);
      GANN_BOX.forEach((l, i) => {
        const x = a.x + (b.x - a.x) * l;
        const y = a.y + (b.y - a.y) * l;
        ctx.strokeStyle = l === 0 || l === 1 ? d.color : LEVEL_COLORS[i % LEVEL_COLORS.length];
        seg({ x, y: a.y }, { x, y: b.y });
        seg({ x: a.x, y }, { x: b.x, y });
        tag(String(l), a.x - 4, y, LEVEL_COLORS[i % LEVEL_COLORS.length], "right");
      });
      ctx.strokeStyle = d.color;
      dashed(() => {
        seg(a, b);
        seg({ x: a.x, y: b.y }, { x: b.x, y: a.y });
      });
      return true;
    }

    // ---------- patterns ----------
    case "xabcd":
      if (pts.length >= 3) tint(pts.slice(0, 3), 0.12);
      if (pts.length >= 5) tint(pts.slice(2, 5), 0.12);
      path(pts);
      letters(["X", "A", "B", "C", "D"]);
      ratio(0, 2, leg(1, 2) / leg(0, 1));
      ratio(1, 3, leg(2, 3) / leg(1, 2));
      ratio(2, 4, leg(3, 4) / leg(2, 3));
      ratio(0, 4, leg(1, 4) / leg(0, 1));
      return true;
    case "abcd":
      path(pts);
      letters(["A", "B", "C", "D"]);
      ratio(0, 2, leg(1, 2) / leg(0, 1));
      ratio(1, 3, leg(2, 3) / leg(1, 2));
      return true;
    case "tripattern":
      if (pts.length >= 4) tint([pts[0], pts[2], pts[3], pts[1]], 0.1);
      path(pts);
      if (pts[2]) seg(...far(pts[0], pts[2]));
      if (pts[3]) seg(...far(pts[1], pts[3]));
      letters(["A", "B", "C", "D"]);
      return true;
    case "hs":
      path(pts);
      if (pts[4]) dashed(() => seg(...far(pts[2], pts[4], true)));
      letters(["", "LS", "", "Head", "", "RS", ""]);
      return true;
    case "threedrives":
      path(pts);
      letters(["", "1", "", "2", "", "3", ""]);
      ratio(1, 3, leg(2, 3) / leg(1, 2));
      ratio(3, 5, leg(4, 5) / leg(3, 4));
      return true;
    case "elliott":
      path(pts);
      letters(["(0)", "(1)", "(2)", "(3)", "(4)", "(5)"]);
      return true;
    case "elliottabc":
      path(pts);
      letters(["(0)", "(A)", "(B)", "(C)"]);
      return true;

    // ---------- prediction and measurement ----------
    case "long":
    case "short": {
      if (!b || !c) return true;
      const entry = price(0);
      const target = price(1);
      const stop = price(2);
      const x1 = a.x;
      const x2 = Math.max(b.x, c.x, x1 + 30);
      const box = (y1: number, y2: number, color: string) => {
        tint(
          [
            { x: x1, y: y1 },
            { x: x2, y: y1 },
            { x: x2, y: y2 },
            { x: x1, y: y2 },
          ],
          0.2,
          color,
        );
        hit.boxes.push([x1, Math.min(y1, y2), x2, Math.max(y1, y2)]);
      };
      box(a.y, b.y, env.up);
      box(a.y, c.y, env.down);
      ctx.lineWidth = 1;
      ctx.strokeStyle = env.up;
      seg({ x: x1, y: b.y }, { x: x2, y: b.y });
      ctx.strokeStyle = env.down;
      seg({ x: x1, y: c.y }, { x: x2, y: c.y });
      ctx.strokeStyle = d.color;
      seg({ x: x1, y: a.y }, { x: x2, y: a.y });
      const reward = Math.abs(target - entry);
      const risk = Math.abs(stop - entry);
      const cx = (x1 + x2) / 2;
      const outward = (y: number) => (y < a.y ? -11 : 11);
      tag(`Target ${env.fmt(target)} (${signed(pct(entry, target))}%)`, cx, b.y + outward(b.y), env.up, "center");
      tag(`Stop ${env.fmt(stop)} (${signed(pct(entry, stop))}%)`, cx, c.y + outward(c.y), env.down, "center");
      tag(`${d.type === "long" ? "Long" : "Short"} ${env.fmt(entry)} · risk/reward ${risk > 0 ? (reward / risk).toFixed(2) : "–"}`, cx, a.y, d.color, "center");
      return true;
    }
    case "forecast": {
      if (!b) return true;
      dashed(() => seg(a, b));
      head(a, b);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
      ctx.fill();
      const diff = price(1) - price(0);
      tag(`${env.fmt(price(1))} (${signed(pct(price(0), price(1)))}%) · ${bars()} bars`, b.x + 8, b.y, diff >= 0 ? env.up : env.down);
      return true;
    }
    case "daterange":
    case "dprange": {
      if (!b) return true;
      const both = d.type === "dprange";
      const y1 = both ? a.y : 0;
      const y2 = both ? b.y : env.h;
      tint(
        [
          { x: a.x, y: y1 },
          { x: b.x, y: y1 },
          { x: b.x, y: y2 },
          { x: a.x, y: y2 },
        ],
        0.1,
      );
      ctx.lineWidth = 1;
      seg({ x: a.x, y: y1 }, { x: a.x, y: y2 });
      seg({ x: b.x, y: y1 }, { x: b.x, y: y2 });
      const my = both ? (a.y + b.y) / 2 : a.y;
      seg({ x: a.x, y: my }, { x: b.x, y: my });
      head({ x: a.x, y: my }, { x: b.x, y: my }, 7);
      const cs = env.candles;
      const whole = !d.points[0].shift && !d.points[1].shift;
      const days = whole ? Math.round(Math.abs(Date.parse(d.points[1].date) - Date.parse(d.points[0].date)) / 86_400_000) : null;
      let text = `${bars()} bars${days !== null ? ` · ${days}d` : ""}`;
      if (both) {
        const mx = (a.x + b.x) / 2;
        seg({ x: mx, y: a.y }, { x: mx, y: b.y });
        head({ x: mx, y: a.y }, { x: mx, y: b.y }, 7);
        text = `${signed(price(1) - price(0))} (${signed(pct(price(0), price(1)))}%) · ${text}`;
      } else if (whole && cs.length) {
        const i1 = Math.round(Math.min(env.pos[0], env.pos[1]));
        const i2 = Math.round(Math.max(env.pos[0], env.pos[1]));
        let vol = 0;
        for (let i = Math.max(0, i1); i <= Math.min(cs.length - 1, i2); i++) vol += cs[i].volume;
        text += ` · vol ${vol >= 1e9 ? `${(vol / 1e9).toFixed(2)}B` : vol >= 1e6 ? `${(vol / 1e6).toFixed(1)}M` : Math.round(vol)}`;
      }
      tag(text, (a.x + b.x) / 2, both ? Math.max(a.y, b.y) + 12 : my - 12, d.color, "center");
      return true;
    }
    case "avwap": {
      const cs = env.candles;
      const start = Math.max(0, Math.min(cs.length - 1, Math.round(env.pos[0])));
      let pv = 0;
      let vol = 0;
      const line: Pt[] = [];
      for (let i = start; i < cs.length; i++) {
        const bar = cs[i];
        pv += ((bar.high + bar.low + bar.close) / 3) * bar.volume;
        vol += bar.volume;
        if (vol > 0) line.push({ x: env.xi(i), y: env.y(pv / vol) });
      }
      path(line);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      hit.boxes.push([a.x - 6, a.y - 6, a.x + 6, a.y + 6]);
      const end = line[line.length - 1];
      if (end && vol > 0) tag(`AVWAP ${env.fmt(pv / vol)}`, end.x + 6, end.y);
      return true;
    }

    // ---------- brushes and shapes ----------
    case "brush":
    case "highlighter":
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (d.type === "highlighter") {
        ctx.lineWidth = 10 + d.width * 2;
        ctx.globalAlpha = 0.35;
      }
      if (pts.length === 1) path([a, { x: a.x + 0.5, y: a.y }]);
      else path(pts);
      ctx.restore();
      return true;
    case "arrow":
      if (!b) return true;
      seg(a, b);
      head(a, b, 8 + d.width * 2);
      return true;
    case "arrowup":
    case "arrowdown": {
      const k = d.type === "arrowup" ? 1 : -1;
      ctx.save();
      ctx.fillStyle = d.type === "arrowup" ? env.up : env.down;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x - 8, a.y + 10 * k);
      ctx.lineTo(a.x - 3, a.y + 10 * k);
      ctx.lineTo(a.x - 3, a.y + 22 * k);
      ctx.lineTo(a.x + 3, a.y + 22 * k);
      ctx.lineTo(a.x + 3, a.y + 10 * k);
      ctx.lineTo(a.x + 8, a.y + 10 * k);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      hit.boxes.push([a.x - 9, Math.min(a.y, a.y + 22 * k), a.x + 9, Math.max(a.y, a.y + 22 * k)]);
      return true;
    }
    case "rotrect": {
      if (!b) return true;
      if (!c) {
        seg(a, b);
        return true;
      }
      const v = sub(b, a);
      const len = Math.hypot(v.x, v.y) || 1;
      const nrm = { x: -v.y / len, y: v.x / len };
      const depth = (c.x - a.x) * nrm.x + (c.y - a.y) * nrm.y;
      const off = { x: nrm.x * depth, y: nrm.y * depth };
      path([a, b, add(b, off), add(a, off)], true, 0.14);
      return true;
    }
    case "ellipse": {
      if (!b) return true;
      const m = mid(a, b);
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      curve((t) => ({ x: m.x + rx * Math.cos(t * Math.PI * 2), y: m.y + ry * Math.sin(t * Math.PI * 2) }), true, 0.14);
      return true;
    }
    case "circle": {
      if (!b) return true;
      const r = dist(a, b);
      curve((t) => ({ x: a.x + r * Math.cos(t * Math.PI * 2), y: a.y + r * Math.sin(t * Math.PI * 2) }), true, 0.14);
      return true;
    }
    case "triangle":
      if (pts.length < 3) path(pts);
      else path(pts, true, 0.14);
      return true;
    case "polyline":
      path(pts);
      return true;
    case "path":
      path(pts);
      if (pts.length >= 2) head(pts[pts.length - 2], pts[pts.length - 1]);
      return true;
    case "curve": {
      if (!b) return true;
      if (!c) {
        seg(a, b);
        return true;
      }
      // A quadratic curve from the first anchor to the second that passes through the third.
      const ctrl = { x: 2 * c.x - (a.x + b.x) / 2, y: 2 * c.y - (a.y + b.y) / 2 };
      curve((t) => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * ctrl.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * ctrl.y + t * t * b.y }));
      return true;
    }
    case "arc": {
      if (!b) return true;
      if (!c) {
        seg(a, b);
        return true;
      }
      // The circle through all three anchors; the arc runs from the first to the second by way of the third.
      const den = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
      if (Math.abs(den) < 1e-6) {
        seg(a, b);
        return true;
      }
      const sq = (p: Pt) => p.x * p.x + p.y * p.y;
      const o = { x: (sq(a) * (b.y - c.y) + sq(b) * (c.y - a.y) + sq(c) * (a.y - b.y)) / den, y: (sq(a) * (c.x - b.x) + sq(b) * (a.x - c.x) + sq(c) * (b.x - a.x)) / den };
      const r = dist(o, a);
      const ang = (p: Pt) => Math.atan2(p.y - o.y, p.x - o.x);
      const turn = (from: number, to: number) => ((to - from) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const a0 = ang(a);
      const sweep = turn(a0, ang(c)) <= turn(a0, ang(b)) ? turn(a0, ang(b)) : turn(a0, ang(b)) - Math.PI * 2;
      curve((t) => ({ x: o.x + r * Math.cos(a0 + sweep * t), y: o.y + r * Math.sin(a0 + sweep * t) }));
      return true;
    }

    // ---------- added later: more Fibonacci tools, cycles, copied and imagined bars ----------
    case "pitchfan": {
      if (!b) return true;
      if (!c) {
        seg(a, b);
        return true;
      }
      seg(b, c);
      [0, 0.25, 0.5, 0.75, 1].forEach((l, i) => {
        const q = { x: b.x + (c.x - b.x) * l, y: b.y + (c.y - b.y) * l };
        dashed(() => seg(...far(a, q)), i % 2 === 1);
      });
      return true;
    }
    case "fibarc": {
      if (!b) return true;
      const r = dist(a, b);
      dashed(() => seg(a, b));
      // Half circles around the second anchor, opening back towards the first.
      const side = a.y >= b.y ? 1 : -1;
      FIB_ARC.forEach((l, i) => {
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        curve((t) => ({ x: b.x + r * l * Math.cos(Math.PI * t), y: b.y + side * r * l * Math.sin(Math.PI * t) }));
        tag(String(l), b.x + r * l + 4, b.y, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "fibspiral": {
      if (!b) return true;
      const r0 = dist(a, b);
      if (r0 < 1) return true;
      const a0 = Math.atan2(b.y - a.y, b.x - a.x);
      dashed(() => seg(a, b));
      // The radius grows by the golden ratio every quarter turn; the spiral passes through the second anchor.
      const from = -4 * Math.PI;
      const to = 2.5 * Math.PI;
      curve(
        (t) => {
          const th = from + (to - from) * t;
          const r = r0 * Math.pow(PHI, th / (Math.PI / 2));
          return { x: a.x + r * Math.cos(a0 + th), y: a.y + r * Math.sin(a0 + th) };
        },
        false,
        0,
        260,
      );
      return true;
    }
    case "fibwedge": {
      if (!b) return true;
      if (!c) {
        seg(a, b);
        return true;
      }
      const r = dist(a, b);
      const a1 = Math.atan2(b.y - a.y, b.x - a.x);
      let sweep = Math.atan2(c.y - a.y, c.x - a.x) - a1;
      if (sweep > Math.PI) sweep -= Math.PI * 2;
      if (sweep < -Math.PI) sweep += Math.PI * 2;
      const reach = r * 1.618;
      seg(a, { x: a.x + reach * Math.cos(a1), y: a.y + reach * Math.sin(a1) });
      seg(a, { x: a.x + reach * Math.cos(a1 + sweep), y: a.y + reach * Math.sin(a1 + sweep) });
      [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618].forEach((l, i) => {
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        curve((t) => ({ x: a.x + r * l * Math.cos(a1 + sweep * t), y: a.y + r * l * Math.sin(a1 + sweep * t) }));
        tag(String(l), a.x + r * l * Math.cos(a1) + 4, a.y + r * l * Math.sin(a1), LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "fibtrendtime": {
      if (!b) return true;
      dashed(() => seg(a, b));
      if (!c) return true;
      dashed(() => seg(b, c));
      const step = env.pos[1] - env.pos[0];
      FIB_TREND_TIME.forEach((l, i) => {
        const x = env.xi(env.pos[2] + step * l);
        if (x < -50 || x > env.w + 50) return;
        ctx.strokeStyle = LEVEL_COLORS[i % LEVEL_COLORS.length];
        seg({ x, y: 0 }, { x, y: env.h });
        tag(String(l), x + 4, env.h - 12, LEVEL_COLORS[i % LEVEL_COLORS.length]);
      });
      return true;
    }
    case "cypher":
      if (pts.length >= 3) tint(pts.slice(0, 3), 0.12);
      if (pts.length >= 5) tint(pts.slice(2, 5), 0.12);
      path(pts);
      letters(["X", "A", "B", "C", "D"]);
      // B retraces XA; C extends XA, measured from X; D retraces XC.
      ratio(0, 2, leg(1, 2) / leg(0, 1));
      if (pts.length >= 4) ratio(1, 3, leg(0, 3) / leg(0, 1));
      if (pts.length >= 5) ratio(0, 4, leg(3, 4) / leg(0, 3));
      return true;
    case "cyclic": {
      if (!b) return true;
      const step = Math.abs(env.pos[1] - env.pos[0]);
      dashed(() => seg(a, b));
      if (step < 1) return true;
      const px = Math.abs(env.xi(step) - env.xi(0));
      if (px < 3) return true;
      // Start at the first cycle line on screen, so a long history costs nothing.
      const first = Math.ceil((-50 - a.x) / px);
      for (let k = first; k < first + 400; k++) {
        const x = a.x + k * px;
        if (x > env.w + 50) break;
        seg({ x, y: 0 }, { x, y: env.h });
      }
      return true;
    }
    case "timecycles": {
      if (!b) return true;
      const wide = Math.abs(b.x - a.x);
      if (wide < 4) return true;
      const left = Math.min(a.x, b.x);
      const first = Math.floor((-wide - left) / wide);
      for (let k = first; k < first + 300; k++) {
        const x0 = left + k * wide;
        if (x0 > env.w) break;
        if (x0 + wide < 0) continue;
        curve((t) => ({ x: x0 + wide / 2 - (wide / 2) * Math.cos(Math.PI * t), y: a.y - (wide / 2) * Math.sin(Math.PI * t) }), false, 0, 28);
      }
      return true;
    }
    case "sineline": {
      if (!b) return true;
      const half = b.x - a.x;
      if (Math.abs(half) < 3) return true;
      // The first anchor is one extreme of the wave, the second the next opposite extreme.
      const midY = (a.y + b.y) / 2;
      const amp = (a.y - b.y) / 2;
      const steps = Math.min(600, Math.max(60, Math.round(env.w / 3)));
      curve((t) => {
        const x = -20 + (env.w + 40) * t;
        return { x, y: midY + amp * Math.cos((Math.PI * (x - a.x)) / half) };
      }, false, 0, steps);
      return true;
    }
    case "barspattern": {
      if (!b) return true;
      const lo = Math.max(0, Math.round(Math.min(env.pos[0], env.pos[1])));
      const hi = Math.min(env.candles.length - 1, Math.round(Math.max(env.pos[0], env.pos[1])));
      // The range being copied.
      ctx.save();
      ctx.fillStyle = d.color;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(Math.min(a.x, b.x), 0, Math.abs(b.x - a.x), env.h);
      ctx.restore();
      dashed(() => {
        seg({ x: a.x, y: 0 }, { x: a.x, y: env.h });
        seg({ x: b.x, y: 0 }, { x: b.x, y: env.h });
      });
      if (!c || hi < lo) return true;
      // The copy starts at the third anchor: its first bar opens at that price.
      const src = env.candles.slice(lo, hi + 1).slice(0, 500);
      const lift = price(2) - src[0].open;
      const wide = barWidth();
      const start = Math.round(env.pos[2]);
      src.forEach((k, i) => bar(start + i, k.open + lift, k.high + lift, k.low + lift, k.close + lift, wide));
      const last = src[src.length - 1].close + lift;
      tag(`${src.length} bars copied · ends ${env.fmt(last)} (${signed(pct(price(2), last))}%)`, c.x, c.y + 16, last >= price(2) ? env.up : env.down);
      return true;
    }
    case "ghostfeed": {
      if (pts.length < 2) return true;
      dashed(() => path(pts));
      const wide = barWidth();
      let prev = price(0);
      let n = 0;
      for (let i = 0; i + 1 < pts.length && n < 600; i++) {
        const p0 = Math.round(env.pos[i]);
        const p1 = Math.round(env.pos[i + 1]);
        const count = Math.abs(p1 - p0);
        const dir = Math.sign(p1 - p0);
        if (count === 0) continue;
        const stepPrice = (price(i + 1) - price(i)) / count;
        for (let k = 1; k <= count && n < 600; k++, n++) {
          // Bars that follow the line, with every third one pulling back, so the run reads as price and not a ramp.
          const wobble = (n % 3 === 2 ? -0.6 : 0.25) * stepPrice;
          const close = k === count ? price(i + 1) : price(i) + stepPrice * k + wobble;
          const body = Math.abs(close - prev);
          const wick = Math.max(body * 0.4, Math.abs(stepPrice) * 0.3);
          bar(p0 + dir * k, prev, Math.max(prev, close) + wick, Math.min(prev, close) - wick, close, wide);
          prev = close;
        }
      }
      return true;
    }

    // ---------- text and notes ----------
    case "note": {
      // A pin on the bar with the note above it.
      ctx.beginPath();
      ctx.arc(a.x, a.y - 12, 5, 0, Math.PI * 2);
      ctx.fill();
      seg({ x: a.x, y: a.y - 8 }, a);
      bubble(d.text || "Note", a.x, a.y - 22, true);
      return true;
    }
    case "comment": {
      const [x1, , , y2] = bubble(d.text || "Comment", a.x - 10, a.y - 10);
      ctx.beginPath();
      ctx.moveTo(x1 + 6, y2 - 1);
      ctx.lineTo(a.x, a.y);
      ctx.lineTo(x1 + 18, y2 - 1);
      ctx.closePath();
      ctx.fill();
      return true;
    }
    case "callout":
    case "pricenote": {
      if (!b) return true;
      const text = d.type === "pricenote" ? `${env.fmt(price(0))}${d.text ? ` ${d.text}` : ""}` : d.text || "Callout";
      seg(a, b);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
      ctx.fill();
      bubble(text, b.x, b.y + 12, true);
      return true;
    }
    case "pricelabel": {
      const [x1, y1, , y2] = bubble(env.fmt(price(0)), a.x + 10, a.y + 12);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(x1 + 1, y1 + 4);
      ctx.lineTo(x1 + 1, y2 - 4);
      ctx.closePath();
      ctx.fill();
      return true;
    }
    case "signpost": {
      dashed(() => seg(a, { x: a.x, y: a.y - 44 }));
      ctx.beginPath();
      ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
      ctx.fill();
      bubble(d.text || "Signpost", a.x, a.y - 44, true);
      return true;
    }
    case "flag": {
      seg(a, { x: a.x, y: a.y - 26 });
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 26);
      ctx.lineTo(a.x + 16, a.y - 21);
      ctx.lineTo(a.x, a.y - 15);
      ctx.closePath();
      ctx.fill();
      hit.boxes.push([a.x - 4, a.y - 28, a.x + 18, a.y + 2]);
      return true;
    }
    case "emoji": {
      ctx.save();
      ctx.font = '22px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      ctx.textAlign = "center";
      ctx.globalAlpha = 1;
      ctx.fillText(d.text || "⭐", a.x, a.y);
      ctx.restore();
      hit.boxes.push([a.x - 14, a.y - 14, a.x + 14, a.y + 14]);
      return true;
    }
    default:
      return false;
  }
}
