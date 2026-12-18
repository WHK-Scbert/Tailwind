// Time Machine: replays the rest of a trading session thousands of times to estimate how often a
// trade plan (entry, stop, target) reaches the target first, the stop first, or neither by a set time.
//
// Method, as described by the "trader-timemachine" Claude skill (skills-hub.ai, day-trader-skill
// pack). This is an independent TypeScript implementation of that description, not a copy of its
// script, so the exact numbers differ from the Python tool (different random generator).
//   1. Pool: full regular sessions (78 five-minute bars, 9:30 to 16:00 New York) from the last
//      60 days. Each bar becomes four ratios (open, high, low, close) to the previous bar's close.
//   2. One replay starts at the entry price. For every remaining bar it draws a past bar from the
//      same time of day (plus or minus `window` bars), scales it to the current price and checks the
//      stop first, then the target. A bar that touches both counts as the stop.
//   3. History: the same bracket (same entry time, same stop and target distances in percent) is
//      replayed on every real session in the pool.
//   4. Verdict: among replays that hit a side, how often the target came first, compared with the
//      break-even rate 1 / (1 + R).
// Pure: no I/O, so it is unit tested and runs the same on the server and in tests.

export const SESSION_BARS = 78;
export const BAR_MINUTES = 5;
const OPEN_MINUTES = 9 * 60 + 30;

export interface Bar5 {
  /** Session date in New York, YYYY-MM-DD. */
  date: string;
  /** 0 is the 9:30 bar, 77 the 15:55 bar. */
  slot: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TimeMachinePlan {
  entry: number;
  stop: number;
  target: number;
  /** Time of the fill, New York, "HH:MM" on the 5-minute grid, 9:35 to 15:55. Replays start with the bar that opens then. */
  entryTime: string;
  /** Time the trade is closed if neither side was hit, "HH:MM", up to 16:00. */
  until: string;
  replays?: number;
  seed?: number;
  /** How far from the same time of day a drawn bar may come, in bars. */
  window?: number;
}

export class TimeMachineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeMachineError";
  }
}

/** "HH:MM" to minutes after midnight. */
export function parseTime(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function slotToTime(slot: number): string {
  const m = OPEN_MINUTES + slot * BAR_MINUTES;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** Seeded generator (mulberry32): same seed, same plan, same data give the same numbers. */
export function seeded(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Group bars into sessions and keep only complete ones (all 78 bars, valid prices). Oldest first. */
export function fullSessions(bars: Bar5[]): Bar5[][] {
  const by = new Map<string, Bar5[]>();
  for (const b of bars) {
    if (!(b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0) || b.slot < 0 || b.slot >= SESSION_BARS) continue;
    const list = by.get(b.date) ?? [];
    list.push(b);
    by.set(b.date, list);
  }
  const out: Bar5[][] = [];
  for (const [, list] of [...by.entries()].sort((x, y) => x[0].localeCompare(y[0]))) {
    const slots = new Map(list.map((b) => [b.slot, b]));
    if (slots.size !== SESSION_BARS) continue;
    out.push(Array.from({ length: SESSION_BARS }, (_, i) => slots.get(i)!));
  }
  return out;
}

interface Ratio {
  o: number;
  h: number;
  l: number;
  c: number;
}

/** Per time-of-day slot: every past bar as ratios to the close before it. */
function buildPool(sessions: Bar5[][]): Ratio[][] {
  const pool: Ratio[][] = Array.from({ length: SESSION_BARS }, () => []);
  sessions.forEach((s, si) => {
    for (let i = 0; i < SESSION_BARS; i++) {
      const prev = i > 0 ? s[i - 1].close : si > 0 ? sessions[si - 1][SESSION_BARS - 1].close : null;
      if (!prev) continue;
      const b = s[i];
      pool[i].push({ o: b.open / prev, h: b.high / prev, l: b.low / prev, c: b.close / prev });
    }
  });
  return pool;
}

const pct = (sorted: Float64Array | number[], p: number) => {
  if (sorted.length === 0) return NaN;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[i];
};

export interface Odds {
  targetFirst: number;
  stopFirst: number;
  neither: number;
  /** Target first, or above the entry (below, for a short) at `until`. */
  green: number;
}

export interface TimeMachineResult {
  side: "long" | "short";
  plan: Required<TimeMachinePlan>;
  risk: number;
  targetR: number;
  /** First and last simulated bar. */
  fromSlot: number;
  toSlot: number;
  bars: number;
  sessionsInPool: number;
  poolFrom: string;
  poolTo: string;
  /** Percentages, 0 to 100. */
  odds: Odds;
  priceAtUntil: { p5: number; p25: number; median: number; p75: number; p95: number };
  averageR: number;
  /** Price bands after each simulated bar, for the fan chart. */
  fan: { time: string; p5: number; p25: number; p50: number; p75: number; p95: number }[];
  /** A few replay paths for the fan chart (prices after each bar; stops when the trade ends). */
  samplePaths: number[][];
  histogram: { from: number; to: number; count: number }[];
  history: { sessions: number; target: number; stop: number; neither: number; averageR: number };
  verdict: string[];
}

function validatePlan(p: TimeMachinePlan) {
  const { entry, stop, target } = p;
  if (![entry, stop, target].every((v) => Number.isFinite(v) && v > 0)) throw new TimeMachineError("Entry, stop and target must be positive prices.");
  const long = stop < entry && entry < target;
  const short = target < entry && entry < stop;
  if (!long && !short) throw new TimeMachineError("The plan does not make sense: for a buy the stop must be below the entry and the target above it; for a short, the other way round.");
  const e = parseTime(p.entryTime);
  const u = parseTime(p.until);
  if (e === null || u === null) throw new TimeMachineError("Times must look like 10:15.");
  if ((e - OPEN_MINUTES) % BAR_MINUTES !== 0) throw new TimeMachineError("The entry time must be on the 5-minute grid (10:00, 10:05, ...).");
  if (e <= OPEN_MINUTES || e >= 16 * 60) throw new TimeMachineError("The entry time must be between 9:35 and 15:55 New York time.");
  if (u <= e || u > 16 * 60) throw new TimeMachineError("The exit time must be after the entry and no later than 16:00.");
  return { side: long ? ("long" as const) : ("short" as const), fromSlot: (e - OPEN_MINUTES) / BAR_MINUTES, toSlot: Math.ceil((u - OPEN_MINUTES) / BAR_MINUTES) - 1 };
}

/** One-line verdict, plus the lines under it when they apply. */
export function verdictLines(odds: Odds, targetR: number, averageR: number, untilLabel: string): string[] {
  const hit = odds.targetFirst + odds.stopFirst;
  const f = (n: number) => `${n.toFixed(1)} %`;
  const head = `target first ${f(odds.targetFirst)} vs stop first ${f(odds.stopFirst)}`;
  const lines: string[] = [];
  let lean = 0;
  if (hit <= 0) {
    lines.push(`No replay reached the target or the stop by ${untilLabel}.`);
  } else {
    const share = (odds.targetFirst / hit) * 100;
    const needed = 100 / (1 + targetR);
    const gap = share - needed;
    const oneR = Math.abs(targetR - 1) < 0.05;
    let label: string;
    if (Math.abs(gap) < 5) label = oneR ? "Close to a coin flip" : "Close to break-even";
    else if (Math.abs(gap) < 15) label = gap > 0 ? "Leans toward the target" : "Leans toward the stop";
    else label = gap > 0 ? "Strongly toward the target" : "Strongly toward the stop";
    lean = Math.abs(gap) < 5 ? 0 : Math.sign(gap);
    lines.push(`${label}: ${head}.`);
    if (!oneR) lines.push(`At ${targetR.toFixed(2)}R the target has to come first in ${needed.toFixed(0)} % of the replays that hit a side; it did in ${share.toFixed(1)} %.`);
  }
  if (odds.neither > 40) lines.push(`${f(odds.neither)} of the replays hit neither by ${untilLabel}; the price at ${untilLabel} decides those.`);
  if (lean !== 0 && Math.sign(averageR) === -lean && Math.abs(averageR) >= 0.005) {
    lines.push(`Average R is ${averageR >= 0 ? "+" : ""}${averageR.toFixed(3)}, against that lean, because of the replays that hit neither.`);
  }
  return lines;
}

export function runTimeMachine(bars: Bar5[], plan: TimeMachinePlan): TimeMachineResult {
  const p: Required<TimeMachinePlan> = {
    ...plan,
    replays: Math.min(50_000, Math.max(100, Math.round(plan.replays ?? 10_000))),
    seed: Math.round(plan.seed ?? 19),
    window: Math.min(6, Math.max(0, Math.round(plan.window ?? 2))),
  };
  const { side, fromSlot, toSlot } = validatePlan(p);
  const sessions = fullSessions(bars);
  if (sessions.length < 20) throw new TimeMachineError(`Only ${sessions.length} full sessions of 5-minute bars are available; the Time Machine needs at least 20.`);
  const pool = buildPool(sessions);
  const dir = side === "long" ? 1 : -1;
  const risk = Math.abs(p.entry - p.stop);
  const targetR = Math.abs(p.target - p.entry) / risk;
  const nBars = toSlot - fromSlot + 1;
  const rand = seeded(p.seed);

  const bands = Array.from({ length: nBars }, () => new Float64Array(p.replays));
  const finals = new Float64Array(p.replays);
  const SAMPLE = 40;
  const samplePaths: number[][] = [];
  let tFirst = 0;
  let sFirst = 0;
  let green = 0;
  let sumR = 0;

  for (let r = 0; r < p.replays; r++) {
    let price = p.entry;
    let outcome: "target" | "stop" | null = null;
    const path: number[] | null = r < SAMPLE ? [] : null;
    for (let k = 0; k < nBars; k++) {
      if (outcome) {
        bands[k][r] = price;
        continue;
      }
      const slot = fromSlot + k;
      const lo = Math.max(0, slot - p.window);
      const hi = Math.min(SESSION_BARS - 1, slot + p.window);
      const s = lo + Math.floor(rand() * (hi - lo + 1));
      const options = pool[s];
      const bar = options[Math.floor(rand() * options.length)];
      const high = price * bar.h;
      const low = price * bar.l;
      const hitStop = side === "long" ? low <= p.stop : high >= p.stop;
      const hitTarget = side === "long" ? high >= p.target : low <= p.target;
      if (hitStop) {
        outcome = "stop";
        price = p.stop;
      } else if (hitTarget) {
        outcome = "target";
        price = p.target;
      } else price = price * bar.c;
      bands[k][r] = price;
      path?.push(Math.round(price * 100) / 100);
    }
    if (path) samplePaths.push(path);
    finals[r] = price;
    let R: number;
    if (outcome === "target") {
      tFirst++;
      green++;
      R = targetR;
    } else if (outcome === "stop") {
      sFirst++;
      R = -1;
    } else {
      R = ((price - p.entry) * dir) / risk;
      if (R > 0) green++;
    }
    sumR += R;
  }

  const n = p.replays;
  const odds: Odds = { targetFirst: (tFirst / n) * 100, stopFirst: (sFirst / n) * 100, neither: ((n - tFirst - sFirst) / n) * 100, green: (green / n) * 100 };
  const averageR = sumR / n;
  const sortedFinal = Float64Array.from(finals).sort();
  const fan = bands.map((b, k) => {
    const s = Float64Array.from(b).sort();
    return { time: slotToTime(fromSlot + k + 1), p5: pct(s, 0.05), p25: pct(s, 0.25), p50: pct(s, 0.5), p75: pct(s, 0.75), p95: pct(s, 0.95) };
  });
  const minF = sortedFinal[0];
  const maxF = sortedFinal[sortedFinal.length - 1];
  const BINS = 24;
  const width = (maxF - minF) / BINS || 1;
  const histogram = Array.from({ length: BINS }, (_, i) => ({ from: minF + i * width, to: minF + (i + 1) * width, count: 0 }));
  for (const v of sortedFinal) histogram[Math.min(BINS - 1, Math.floor((v - minF) / width))].count++;

  // History: the same bracket, entered at the same time on each real session.
  const stopPct = (p.stop - p.entry) / p.entry;
  const targetPct = (p.target - p.entry) / p.entry;
  let hT = 0;
  let hS = 0;
  let hN = 0;
  let hR = 0;
  for (const s of sessions) {
    const entry = s[fromSlot].open;
    const stop = entry * (1 + stopPct);
    const target = entry * (1 + targetPct);
    let R: number | null = null;
    for (let i = fromSlot; i <= toSlot; i++) {
      const b = s[i];
      const hitStop = side === "long" ? b.low <= stop : b.high >= stop;
      const hitTarget = side === "long" ? b.high >= target : b.low <= target;
      if (hitStop) {
        hS++;
        R = -1;
        break;
      }
      if (hitTarget) {
        hT++;
        R = targetR;
        break;
      }
    }
    if (R === null) {
      hN++;
      R = ((s[toSlot].close - entry) * dir) / Math.abs(entry - stop);
    }
    hR += R;
  }

  const untilLabel = slotToTime(toSlot + 1);
  return {
    side,
    plan: p,
    risk,
    targetR,
    fromSlot,
    toSlot,
    bars: nBars,
    sessionsInPool: sessions.length,
    poolFrom: sessions[0][0].date,
    poolTo: sessions[sessions.length - 1][0].date,
    odds,
    priceAtUntil: { p5: pct(sortedFinal, 0.05), p25: pct(sortedFinal, 0.25), median: pct(sortedFinal, 0.5), p75: pct(sortedFinal, 0.75), p95: pct(sortedFinal, 0.95) },
    averageR,
    fan,
    samplePaths,
    histogram,
    history: { sessions: sessions.length, target: hT, stop: hS, neither: hN, averageR: hR / sessions.length },
    verdict: verdictLines(odds, targetR, averageR, untilLabel),
  };
}

/** The printed summary Claude is asked to report, in the order the skill prescribes. */
export function summaryText(r: TimeMachineResult, ticker: string): string {
  const f = (n: number) => `${n.toFixed(1)} %`;
  const money = (n: number) => n.toFixed(2);
  const u = slotToTime(r.toSlot + 1);
  return [
    `${ticker} ${r.side}: entry ${money(r.plan.entry)} at ${r.plan.entryTime}, stop ${money(r.plan.stop)}, target ${money(r.plan.target)} (${r.targetR.toFixed(2)}R, risk ${money(r.risk)} a share).`,
    `${r.plan.replays.toLocaleString("en-US")} replays of the rest of the session, ${r.plan.entryTime} to ${u} (${r.bars} five-minute bars), seed ${r.plan.seed}.`,
    `  target first   ${f(r.odds.targetFirst)}`,
    `  stop first     ${f(r.odds.stopFirst)}`,
    `  neither        ${f(r.odds.neither)}   still open at ${u}`,
    `  green          ${f(r.odds.green)}   target first, or ${r.side === "long" ? "above" : "below"} the entry at ${u}`,
    `  Price at ${u}: median ${money(r.priceAtUntil.median)}, 90 % of replays between ${money(r.priceAtUntil.p5)} and ${money(r.priceAtUntil.p95)}.`,
    `  Average R: ${r.averageR >= 0 ? "+" : ""}${r.averageR.toFixed(3)}`,
    `History: the same bracket at ${r.plan.entryTime} on each of the ${r.history.sessions} real sessions from ${r.poolFrom} to ${r.poolTo}: ${r.history.target} target, ${r.history.stop} stop, ${r.history.neither} neither. Average R ${r.history.averageR >= 0 ? "+" : ""}${r.history.averageR.toFixed(3)}.`,
    ...r.verdict,
  ].join("\n");
}
