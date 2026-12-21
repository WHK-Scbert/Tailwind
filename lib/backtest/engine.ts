// Backtest engine. Runs a strategy formula over daily, weekly or monthly bars.
// Rules: signals are read at a bar's close and filled at the next bar's open (no look-ahead).
// Stops and targets are checked inside each bar from its high and low; when both could have hit
// in the same bar the stop is assumed first. One position at a time; fractional shares.
// Pure (no server imports).
import { atr, bollinger, ema, macd, rsi, sma, type Series } from "../indicators";
import { cdcActionZone } from "../chart/cdc";
import type { Candle } from "../chart/types";
import { resolved, type Operand, type Rule, type RuleSet, type Strategy } from "./formula";

export interface BacktestOptions {
  /** First and last date to trade, YYYY-MM-DD. Earlier bars are used only to warm up indicators. */
  from: string;
  to: string;
  bankroll: number;
  /** Share of equity put into each trade, 1 to 100. */
  positionPct: number;
  /** Fee per side, percent of the trade's value. */
  feePct: number;
}

export interface Trade {
  side: "long" | "short";
  entryDate: string;
  entryPrice: number;
  exitDate: string;
  exitPrice: number;
  shares: number;
  pnl: number;
  returnPct: number;
  bars: number;
  reason: "rule" | "stop" | "target" | "trailing" | "time" | "end";
}

export interface BacktestResult {
  from: string;
  to: string;
  bars: number;
  startEquity: number;
  endEquity: number;
  returnPct: number;
  cagrPct: number | null;
  maxDrawdownPct: number;
  buyHoldPct: number;
  trades: Trade[];
  wins: number;
  winRatePct: number | null;
  profitFactor: number | null;
  avgTradePct: number | null;
  bestTradePct: number | null;
  worstTradePct: number | null;
  exposurePct: number;
  feesPaid: number;
  /** Equity at each bar's close, and what buying and holding would have been worth. */
  curve: { date: string; equity: number; hold: number }[];
  /** A trade still open at the end was closed at the last close. */
  openAtEnd: boolean;
}

export class BacktestError extends Error {}

function operandSeries(o: Operand, c: Candle[], cache: Map<string, Series>): Series {
  const r = resolved(o);
  const key = `${o.source}|${r.length}|${r.length2}|${r.length3}|${r.mult}|${o.value}`;
  let base = cache.get(key);
  if (!base) {
    const close = c.map((x) => x.close);
    switch (o.source) {
      case "number":
        base = c.map(() => o.value ?? 0);
        break;
      case "close":
      case "open":
      case "high":
      case "low":
      case "volume":
        base = c.map((x) => x[o.source as "close"]);
        break;
      case "sma":
        base = sma(close, r.length);
        break;
      case "ema":
        base = ema(close, r.length);
        break;
      case "rsi":
        base = rsi(close, r.length);
        break;
      case "macd":
      case "macd_signal":
      case "macd_hist": {
        const m = macd(close, r.length, r.length2, r.length3);
        base = o.source === "macd" ? m.macd : o.source === "macd_signal" ? m.signal : m.histogram;
        break;
      }
      case "bb_upper":
      case "bb_middle":
      case "bb_lower": {
        const b = bollinger(close, r.length, r.mult);
        base = o.source === "bb_upper" ? b.upper : o.source === "bb_middle" ? b.middle : b.lower;
        break;
      }
      case "atr":
        base = atr(c, r.length);
        break;
      case "highest_high":
      case "lowest_low": {
        const hi = o.source === "highest_high";
        base = c.map((_, i) => {
          if (i < r.length) return null;
          let v = hi ? -Infinity : Infinity;
          for (let k = i - r.length; k < i; k++) v = hi ? Math.max(v, c[k].high) : Math.min(v, c[k].low);
          return v;
        });
        break;
      }
      case "change_pct":
        base = c.map((x, i) => (i >= r.length && c[i - r.length].close ? (x.close / c[i - r.length].close - 1) * 100 : null));
        break;
      case "volume_sma":
        base = sma(
          c.map((x) => x.volume),
          r.length,
        );
        break;
      case "cdc_fast":
      case "cdc_slow": {
        const z = cdcActionZone(c, r.length, r.length2);
        base = o.source === "cdc_fast" ? z.fast : z.slow;
        break;
      }
    }
    cache.set(key, base!);
  }
  if (!r.offset && !r.pct) return base!;
  const k = 1 + r.pct / 100;
  return base!.map((_, i) => {
    const v = i >= r.offset ? base![i - r.offset] : null;
    return v === null ? null : v * k;
  });
}

type Evaluator = (i: number) => boolean;

function ruleEvaluator(rule: Rule, c: Candle[], cache: Map<string, Series>, zones: () => (string | null)[]): Evaluator {
  if (rule.type === "cdc_zone") {
    const want = new Set(rule.zones ?? []);
    return (i) => {
      const z = zones()[i];
      return z !== null && want.has(z as never);
    };
  }
  const a = operandSeries(rule.left!, c, cache);
  if (rule.type === "rising" || rule.type === "falling") {
    const n = Math.round(rule.bars ?? 1);
    return (i) => {
      const now = a[i];
      const then = i >= n ? a[i - n] : null;
      if (now === null || then === null) return false;
      return rule.type === "rising" ? now > then : now < then;
    };
  }
  const b = operandSeries(rule.right!, c, cache);
  if (rule.type === "compare") {
    return (i) => {
      const x = a[i];
      const y = b[i];
      if (x === null || y === null) return false;
      switch (rule.op) {
        case ">":
          return x > y;
        case "<":
          return x < y;
        case ">=":
          return x >= y;
        default:
          return x <= y;
      }
    };
  }
  const above = rule.type === "crosses_above";
  return (i) => {
    if (i < 1) return false;
    const [x0, y0, x1, y1] = [a[i - 1], b[i - 1], a[i], b[i]];
    if (x0 === null || y0 === null || x1 === null || y1 === null) return false;
    return above ? x0 <= y0 && x1 > y1 : x0 >= y0 && x1 < y1;
  };
}

function setEvaluator(set: RuleSet, c: Candle[], cache: Map<string, Series>, zones: () => (string | null)[]): Evaluator | null {
  if (!set.rules.length) return null;
  const evals = set.rules.map((r) => ruleEvaluator(r, c, cache, zones));
  return set.match === "all" ? (i) => evals.every((e) => e(i)) : (i) => evals.some((e) => e(i));
}

export function runBacktest(candles: Candle[], s: Strategy, opt: BacktestOptions): BacktestResult {
  if (!(opt.bankroll > 0)) throw new BacktestError("Starting bankroll must be more than 0.");
  if (!(opt.positionPct > 0 && opt.positionPct <= 100)) throw new BacktestError("Position size must be between 1 and 100% of equity.");
  if (!(opt.feePct >= 0 && opt.feePct < 10)) throw new BacktestError("Fee must be between 0 and 10%.");
  const c = candles;
  const start = c.findIndex((x) => x.date >= opt.from);
  let end = -1;
  for (let i = c.length - 1; i >= 0; i--)
    if (c[i].date <= opt.to) {
      end = i;
      break;
    }
  if (start < 0 || end < start + 1) throw new BacktestError("There are not enough bars in that period. Pick a longer period or a shorter timeframe.");

  const cache = new Map<string, Series>();
  let zoneCache: (string | null)[] | null = null;
  const zones = () => (zoneCache ??= cdcActionZone(c).zone);
  const entry = setEvaluator(s.entry, c, cache, zones)!;
  const exit = setEvaluator(s.exit, c, cache, zones);
  const long = s.direction === "long";
  const fee = opt.feePct / 100;

  let cash = opt.bankroll;
  let feesPaid = 0;
  let pos: { shares: number; entryPrice: number; entryIndex: number; best: number; cost: number } | null = null;
  let pending: "enter" | "exit" | null = null;
  const trades: Trade[] = [];
  const curve: BacktestResult["curve"] = [];
  let barsInMarket = 0;
  const holdBase = c[start].open;

  const close = (i: number, price: number, reason: Trade["reason"]) => {
    if (!pos) return;
    const value = pos.shares * price;
    const f = value * fee;
    feesPaid += f;
    // A short gives back the entry value plus the difference.
    const proceeds = long ? value - f : pos.cost * 2 - value - f;
    const pnl = proceeds - pos.cost;
    cash += proceeds;
    trades.push({
      side: s.direction,
      entryDate: c[pos.entryIndex].date,
      entryPrice: pos.entryPrice,
      exitDate: c[i].date,
      exitPrice: price,
      shares: pos.shares,
      pnl,
      returnPct: (pnl / pos.cost) * 100,
      bars: i - pos.entryIndex + 1,
      reason,
    });
    pos = null;
  };

  for (let i = start; i <= end; i++) {
    const bar = c[i];
    // Orders decided at the last close fill at this open.
    if (pending === "exit" && pos) close(i, bar.open, "rule");
    if (pending === "enter" && !pos) {
      const equity = cash;
      const budget = (equity * opt.positionPct) / 100;
      const shares = budget / (bar.open * (1 + fee));
      const f = shares * bar.open * fee;
      feesPaid += f;
      cash -= shares * bar.open + f;
      pos = { shares, entryPrice: bar.open, entryIndex: i, best: bar.open, cost: shares * bar.open + f };
    }
    pending = null;

    if (pos) {
      const p = pos;
      const stop = s.stop_loss_pct !== null ? p.entryPrice * (long ? 1 - s.stop_loss_pct / 100 : 1 + s.stop_loss_pct / 100) : null;
      const target = s.take_profit_pct !== null ? p.entryPrice * (long ? 1 + s.take_profit_pct / 100 : 1 - s.take_profit_pct / 100) : null;
      const trail = s.trailing_stop_pct !== null ? p.best * (long ? 1 - s.trailing_stop_pct / 100 : 1 + s.trailing_stop_pct / 100) : null;
      const hitAgainst = (lvl: number | null) => lvl !== null && (long ? bar.low <= lvl : bar.high >= lvl);
      const fillAgainst = (lvl: number) => (long ? Math.min(bar.open, lvl) : Math.max(bar.open, lvl));
      if (hitAgainst(stop)) close(i, fillAgainst(stop!), "stop");
      else if (hitAgainst(trail)) close(i, fillAgainst(trail!), "trailing");
      else if (target !== null && (long ? bar.high >= target : bar.low <= target)) close(i, long ? Math.max(bar.open, target) : Math.min(bar.open, target), "target");
      else {
        p.best = long ? Math.max(p.best, bar.high) : Math.min(p.best, bar.low);
        if (s.max_bars_held !== null && i - p.entryIndex + 1 >= s.max_bars_held) close(i, bar.close, "time");
      }
    }

    if (pos) barsInMarket++;
    const held = pos as typeof pos;
    const equity = cash + (held ? (long ? held.shares * bar.close : held.cost * 2 - held.shares * bar.close) : 0);
    curve.push({ date: bar.date, equity, hold: opt.bankroll * (bar.close / holdBase) });

    // Read the signals at this close; they act at the next open.
    if (i < end) {
      if (pos && exit?.(i)) pending = "exit";
      else if (!pos && entry(i)) pending = "enter";
    }
  }
  const openAtEnd = pos !== null;
  if (pos) close(end, c[end].close, "end");
  if (curve.length) curve[curve.length - 1].equity = cash;

  let peak = -Infinity;
  let maxDd = 0;
  for (const p of curve) {
    peak = Math.max(peak, p.equity);
    maxDd = Math.max(maxDd, peak > 0 ? (peak - p.equity) / peak : 0);
  }
  const returns = trades.map((t) => t.returnPct);
  const wins = trades.filter((t) => t.pnl > 0);
  const grossWin = wins.reduce((a, t) => a + t.pnl, 0);
  const grossLoss = -trades.filter((t) => t.pnl < 0).reduce((a, t) => a + t.pnl, 0);
  const years = (Date.parse(c[end].date) - Date.parse(c[start].date)) / (365.25 * 86400_000);
  const endEquity = cash;
  return {
    from: c[start].date,
    to: c[end].date,
    bars: end - start + 1,
    startEquity: opt.bankroll,
    endEquity,
    returnPct: (endEquity / opt.bankroll - 1) * 100,
    cagrPct: years >= 0.5 && endEquity > 0 ? (Math.pow(endEquity / opt.bankroll, 1 / years) - 1) * 100 : null,
    maxDrawdownPct: maxDd * 100,
    buyHoldPct: (c[end].close / holdBase - 1) * 100,
    trades,
    wins: wins.length,
    winRatePct: trades.length ? (wins.length / trades.length) * 100 : null,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
    avgTradePct: returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : null,
    bestTradePct: returns.length ? Math.max(...returns) : null,
    worstTradePct: returns.length ? Math.min(...returns) : null,
    exposurePct: (barsInMarket / (end - start + 1)) * 100,
    feesPaid,
    curve,
    openAtEnd,
  };
}
