// Indicators the user makes themselves. They describe one in plain words, or paste Python or R,
// and Claude writes it as a small JavaScript function body that the chart runs in the browser.
// This file holds the shape of a saved indicator, the checks on its code and the runtime the code
// runs in. It is shared with client components, so it must not import server code.
import { z } from "zod";

export const INDICATOR_LANGUAGES = ["plain", "python", "r"] as const;
export type IndicatorLanguage = (typeof INDICATOR_LANGUAGES)[number];
export const LANGUAGE_LABEL: Record<IndicatorLanguage, string> = { plain: "Plain words", python: "Python", r: "R" };

export const PLOT_STYLES = ["line", "dashed", "dots", "histogram"] as const;
export const INDICATOR_LIMITS = { text: 6000, code: 8000, plots: 6, guides: 4, name: 40 } as const;

export const IndicatorPlot = z.object({
  name: z.string().describe("Short legend label, such as 'Signal' or 'Upper band'."),
  color: z.string().describe("Hex colour such as #8ea2ff."),
  style: z.enum(PLOT_STYLES),
});

/** What Claude returns. */
export const IndicatorDraft = z.object({
  name: z.string().describe("Short name for the legend, at most 40 characters."),
  summary: z.string().describe("One or two sentences: what it measures and how to read it."),
  pane: z.enum(["overlay", "pane"]).describe("overlay: drawn on the price bars (same scale as price). pane: its own pane under the chart."),
  plots: z.array(IndicatorPlot).describe("One entry per series the code returns, in the same order."),
  guides: z.array(z.number()).describe("Fixed horizontal guide levels for a separate pane, such as 30 and 70. Empty when none."),
  code: z.string().describe("The JavaScript function body."),
  notes: z.array(z.string()).describe("Assumptions you made and anything from the request the chart cannot do. Empty when none."),
});
export type IndicatorDraft = z.infer<typeof IndicatorDraft>;

export const CustomIndicator = IndicatorDraft.extend({
  id: z.string().min(1).max(80),
  /** What the user wrote, kept so they can change it and ask again. */
  language: z.enum(INDICATOR_LANGUAGES),
  text: z.string(),
  createdAt: z.string(),
});
export type CustomIndicator = z.infer<typeof CustomIndicator>;

const BANNED = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|import|require|eval|Function|globalThis|self|window|document|postMessage|constructor|__proto__|prototype|localStorage|sessionStorage|indexedDB|navigator|location|setTimeout|setInterval|async|await|Worker)\b/;

/** Problems with an indicator's code that can be seen without running it. Empty when it looks fine. */
export function codeProblems(code: string): string[] {
  const out: string[] = [];
  if (!code.trim()) return ["The code is empty."];
  if (code.length > INDICATOR_LIMITS.code) out.push(`The code is longer than ${INDICATOR_LIMITS.code} characters.`);
  const banned = BANNED.exec(code);
  if (banned) out.push(`The code uses "${banned[1]}", which indicators may not use. Use only candles, ta and plain arithmetic.`);
  if (!/\breturn\b/.test(code)) out.push("The code never returns its series.");
  return out;
}

export function draftProblems(d: IndicatorDraft): string[] {
  const out = codeProblems(d.code);
  if (!d.name.trim() || d.name.length > INDICATOR_LIMITS.name) out.push(`name must be 1 to ${INDICATOR_LIMITS.name} characters.`);
  if (d.plots.length < 1 || d.plots.length > INDICATOR_LIMITS.plots) out.push(`Return 1 to ${INDICATOR_LIMITS.plots} plots.`);
  if (d.guides.length > INDICATOR_LIMITS.guides) out.push(`Use at most ${INDICATOR_LIMITS.guides} guide levels.`);
  for (const p of d.plots) if (!/^#[0-9a-fA-F]{6}$/.test(p.color)) out.push(`Plot colour "${p.color}" must be a six-digit hex colour.`);
  return out;
}

/** The helpers an indicator can call, described for Claude and shown to the user. */
export const TA_HELP = `candles: array of bars, oldest first. Each bar: { date: "YYYY-MM-DD", open, high, low, close, volume }.
ta: helper library. A "series" is an array with one entry per bar: a number, or null where there is no value yet.
  ta.open, ta.high, ta.low, ta.close, ta.volume, ta.hl2, ta.hlc3   price series
  ta.sma(src, len)  ta.ema(src, len)  ta.rma(src, len)  ta.wma(src, len)   moving averages (rma is Wilder's)
  ta.stdev(src, len)  ta.sum(src, len)  ta.highest(src, len)  ta.lowest(src, len)
  ta.change(src, len = 1)   src minus src len bars ago
  ta.roc(src, len)          percent change over len bars
  ta.rsi(src, len)  ta.tr()  ta.atr(len)
  ta.macd(src, fast, slow, signal)   returns { macd, signal, hist }
  ta.bb(src, len, mult)              returns { upper, middle, lower }
  ta.vwap()                          volume-weighted average price from the first bar
  ta.add(a, b)  ta.sub(a, b)  ta.mul(a, b)  ta.div(a, b)   element by element; a and b are series or plain numbers
  ta.map(src, fn)                    fn(value, index) for every non-null value
  ta.shift(src, n)                   the series n bars later (positive n looks back)
  ta.crossover(a, b)  ta.crossunder(a, b)   series of 1 on the bar of the cross, else 0
  ta.nz(src, value = 0)              replace null with a number`;

/**
 * JavaScript source of the runtime: the ta library and the function that runs an indicator's code.
 * It is kept as text because the same source is loaded into a Web Worker, away from the page.
 */
export const RUNTIME_SOURCE = `
function makeTa(candles) {
  var n = candles.length;
  function ok(v) { return typeof v === "number" && isFinite(v); }
  function col(k) { var o = new Array(n); for (var i = 0; i < n; i++) o[i] = candles[i][k]; return o; }
  function at(a, i) { return typeof a === "number" ? a : (a && ok(a[i]) ? a[i] : null); }
  function blank() { var o = new Array(n); for (var i = 0; i < n; i++) o[i] = null; return o; }
  function len(v, def) { v = Math.round(Number(v)); return ok(v) && v >= 1 ? Math.min(v, 5000) : def; }
  function win(src, l, fn) {
    l = len(l, 1);
    var o = blank();
    for (var i = l - 1; i < n; i++) {
      var w = [], good = true;
      for (var j = i - l + 1; j <= i; j++) { var v = at(src, j); if (v === null) { good = false; break; } w.push(v); }
      if (good) o[i] = fn(w);
    }
    return o;
  }
  function op(a, b, fn) {
    var o = blank();
    for (var i = 0; i < n; i++) { var x = at(a, i), y = at(b, i); if (x !== null && y !== null) { var v = fn(x, y); o[i] = ok(v) ? v : null; } }
    return o;
  }
  function smooth(src, l, alpha) {
    l = len(l, 1);
    var o = blank(), prev = null, seed = [], i = 0;
    for (; i < n; i++) {
      var v = at(src, i);
      if (v === null) { if (prev === null) seed = []; continue; }
      if (prev === null) {
        seed.push(v);
        if (seed.length === l) { var s = 0; for (var k = 0; k < l; k++) s += seed[k]; prev = s / l; o[i] = prev; }
      } else { prev = alpha * v + (1 - alpha) * prev; o[i] = prev; }
    }
    return o;
  }
  var ta = {};
  ta.open = col("open"); ta.high = col("high"); ta.low = col("low"); ta.close = col("close"); ta.volume = col("volume");
  ta.add = function (a, b) { return op(a, b, function (x, y) { return x + y; }); };
  ta.sub = function (a, b) { return op(a, b, function (x, y) { return x - y; }); };
  ta.mul = function (a, b) { return op(a, b, function (x, y) { return x * y; }); };
  ta.div = function (a, b) { return op(a, b, function (x, y) { return y === 0 ? NaN : x / y; }); };
  ta.hl2 = ta.div(ta.add(ta.high, ta.low), 2);
  ta.hlc3 = ta.div(ta.add(ta.add(ta.high, ta.low), ta.close), 3);
  ta.map = function (src, fn) { var o = blank(); for (var i = 0; i < n; i++) { var v = at(src, i); if (v !== null) { var r = fn(v, i); o[i] = ok(r) ? r : null; } } return o; };
  ta.nz = function (src, value) { var d = ok(value) ? value : 0, o = new Array(n); for (var i = 0; i < n; i++) { var v = at(src, i); o[i] = v === null ? d : v; } return o; };
  ta.shift = function (src, k) { k = Math.round(Number(k)) || 0; var o = blank(); for (var i = 0; i < n; i++) { var j = i - k; if (j >= 0 && j < n) o[i] = at(src, j); } return o; };
  ta.sum = function (src, l) { return win(src, l, function (w) { var s = 0; for (var i = 0; i < w.length; i++) s += w[i]; return s; }); };
  ta.sma = function (src, l) { return win(src, l, function (w) { var s = 0; for (var i = 0; i < w.length; i++) s += w[i]; return s / w.length; }); };
  ta.wma = function (src, l) { return win(src, l, function (w) { var s = 0, d = 0; for (var i = 0; i < w.length; i++) { s += w[i] * (i + 1); d += i + 1; } return s / d; }); };
  ta.stdev = function (src, l) { return win(src, l, function (w) { var m = 0, i; for (i = 0; i < w.length; i++) m += w[i]; m /= w.length; var v = 0; for (i = 0; i < w.length; i++) v += (w[i] - m) * (w[i] - m); return Math.sqrt(v / w.length); }); };
  ta.highest = function (src, l) { return win(src, l, function (w) { return Math.max.apply(null, w); }); };
  ta.lowest = function (src, l) { return win(src, l, function (w) { return Math.min.apply(null, w); }); };
  ta.ema = function (src, l) { l = len(l, 1); return smooth(src, l, 2 / (l + 1)); };
  ta.rma = function (src, l) { l = len(l, 1); return smooth(src, l, 1 / l); };
  ta.change = function (src, l) { return ta.sub(src, ta.shift(src, len(l, 1))); };
  ta.roc = function (src, l) { var back = ta.shift(src, len(l, 1)); return op(src, back, function (x, y) { return y === 0 ? NaN : ((x - y) / y) * 100; }); };
  ta.rsi = function (src, l) {
    var ch = ta.change(src, 1);
    var up = ta.rma(ta.map(ch, function (v) { return v > 0 ? v : 0; }), l);
    var dn = ta.rma(ta.map(ch, function (v) { return v < 0 ? -v : 0; }), l);
    return op(up, dn, function (u, d) { return d === 0 ? 100 : 100 - 100 / (1 + u / d); });
  };
  ta.tr = function () {
    var o = blank();
    for (var i = 0; i < n; i++) {
      var c = candles[i], r = c.high - c.low;
      if (i > 0) { var p = candles[i - 1].close; r = Math.max(r, Math.abs(c.high - p), Math.abs(c.low - p)); }
      o[i] = r;
    }
    return o;
  };
  ta.atr = function (l) { return ta.rma(ta.tr(), l); };
  ta.macd = function (src, f, s, g) {
    var line = ta.sub(ta.ema(src, len(f, 12)), ta.ema(src, len(s, 26)));
    var signal = ta.ema(line, len(g, 9));
    return { macd: line, signal: signal, hist: ta.sub(line, signal) };
  };
  ta.bb = function (src, l, mult) {
    var mid = ta.sma(src, l), dev = ta.mul(ta.stdev(src, l), ok(mult) ? mult : 2);
    return { upper: ta.add(mid, dev), middle: mid, lower: ta.sub(mid, dev) };
  };
  ta.vwap = function () {
    var o = blank(), pv = 0, vol = 0;
    for (var i = 0; i < n; i++) { var c = candles[i]; pv += ((c.high + c.low + c.close) / 3) * c.volume; vol += c.volume; if (vol > 0) o[i] = pv / vol; }
    return o;
  };
  function cross(a, b, dir) {
    var o = blank();
    for (var i = 1; i < n; i++) {
      var x0 = at(a, i - 1), y0 = at(b, i - 1), x1 = at(a, i), y1 = at(b, i);
      if (x0 === null || y0 === null || x1 === null || y1 === null) continue;
      o[i] = (dir > 0 ? x0 <= y0 && x1 > y1 : x0 >= y0 && x1 < y1) ? 1 : 0;
    }
    return o;
  }
  ta.crossover = function (a, b) { return cross(a, b, 1); };
  ta.crossunder = function (a, b) { return cross(a, b, -1); };
  return ta;
}
function runIndicator(code, candles) {
  var n = candles.length;
  var bars = candles.map(function (c) { return { date: c.date, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }; });
  var fn = new Function("candles", "ta", '"use strict";\\n' + code);
  var out = fn(bars, makeTa(bars));
  if (out && !Array.isArray(out) && Array.isArray(out.plots)) out = out.plots;
  if (!Array.isArray(out)) throw new Error("The code must return an array of series, one per plot.");
  if (out.length && !Array.isArray(out[0])) out = [out];
  if (out.length < 1 || out.length > 6) throw new Error("The code must return 1 to 6 series; it returned " + out.length + ".");
  return out.map(function (s, k) {
    if (!Array.isArray(s)) throw new Error("Series " + (k + 1) + " is not an array.");
    var o = new Array(n);
    for (var i = 0; i < n; i++) {
      var v = s[i];
      if (v === true) v = 1; else if (v === false) v = 0;
      o[i] = typeof v === "number" && isFinite(v) ? v : null;
    }
    return o;
  });
}
`;

/** Source of the Web Worker that runs indicator code. Network and storage access is removed before any code runs. */
export const WORKER_SOURCE = `${RUNTIME_SOURCE}
(function () {
  var names = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches", "BroadcastChannel", "Worker", "SharedWorker", "navigator", "WebTransport", "RTCPeerConnection"];
  var scopes = [self];
  for (var p = Object.getPrototypeOf(self); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) scopes.push(p);
  names.forEach(function (name) {
    scopes.forEach(function (s) {
      try { Object.defineProperty(s, name, { value: undefined, writable: false, configurable: false }); } catch (e) {}
    });
  });
})();
onmessage = function (e) {
  try {
    postMessage({ ok: true, series: runIndicator(e.data.code, e.data.candles) });
  } catch (err) {
    postMessage({ ok: false, error: String((err && err.message) || err).slice(0, 300) });
  }
};
`;
