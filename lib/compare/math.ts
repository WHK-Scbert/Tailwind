// Pure helpers for the Compare page: line several tickers up on shared dates, rebase them to
// percent change, and summarise each one over the chosen range. Shared with client components,
// so it must not import server code.

export type ClosePoint = [date: string, close: number];

export const MAX_COMPARE = 6;

export const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "3Y", "5Y"] as const;
export type CompareRange = (typeof RANGES)[number];

/** First date (YYYY-MM-DD) inside the range, counted back from `last`. */
export function rangeStart(range: CompareRange, last: string): string {
  const d = new Date(`${last}T00:00:00Z`);
  if (range === "YTD") return `${d.getUTCFullYear()}-01-01`;
  const months = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36, "5Y": 60 }[range];
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

/**
 * Rebase each series to percent change from the first date on which every series has a price,
 * so a stock that listed later does not start the others at a different point. Dates one series
 * is missing (a holiday abroad, crypto weekends) are skipped for all, so lines stay comparable.
 */
export function rebase(series: ClosePoint[][], from: string): { dates: string[]; values: number[][] } {
  if (series.length === 0) return { dates: [], values: [] };
  const maps = series.map((s) => new Map(s));
  const shared = series[0].map(([d]) => d).filter((d) => d >= from && maps.every((m) => m.has(d)));
  if (shared.length === 0) return { dates: [], values: series.map(() => []) };
  const base = maps.map((m) => m.get(shared[0])!);
  return {
    dates: shared,
    values: maps.map((m, i) => shared.map((d) => (base[i] ? (m.get(d)! / base[i] - 1) * 100 : 0))),
  };
}

export interface PerfStats {
  /** Percent change over the range. */
  change: number;
  /** Largest fall from a running peak, as a negative percent. */
  maxDrawdown: number;
  /** Annualised standard deviation of daily returns, percent. */
  volatility: number | null;
  /** Correlation of daily returns with the first ticker; null for the first ticker itself. */
  correlation: number | null;
}

function dailyReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) if (closes[i - 1]) out.push(closes[i] / closes[i - 1] - 1);
  return out;
}

export function correlation(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (a[i] - ma) * (b[i] - mb);
    va += (a[i] - ma) ** 2;
    vb += (b[i] - mb) ** 2;
  }
  return va && vb ? cov / Math.sqrt(va * vb) : null;
}

/** Stats per series from the rebased percent values (index 0 is the lead ticker). */
export function perfStats(values: number[][], tradingDaysPerYear = 252): PerfStats[] {
  const levels = values.map((v) => v.map((p) => 1 + p / 100));
  const rets = levels.map(dailyReturns);
  return levels.map((lv, i) => {
    let peak = -Infinity;
    let dd = 0;
    for (const x of lv) {
      peak = Math.max(peak, x);
      dd = Math.min(dd, (x / peak - 1) * 100);
    }
    const r = rets[i];
    let vol: number | null = null;
    if (r.length >= 2) {
      const m = r.reduce((s, x) => s + x, 0) / r.length;
      const sd = Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1));
      vol = sd * Math.sqrt(tradingDaysPerYear) * 100;
    }
    return {
      change: lv.length ? (lv[lv.length - 1] - 1) * 100 : 0,
      maxDrawdown: dd,
      volatility: vol,
      correlation: i === 0 ? null : correlation(rets[0], r),
    };
  });
}

/** Parse "AAPL, msft,NVDA" into unique upper-case tickers, at most MAX_COMPARE, in order. */
export function parseTickers(raw: string | null | undefined, valid: (t: string) => boolean): string[] {
  const out: string[] = [];
  for (const part of (raw ?? "").split(/[\s,]+/)) {
    const t = part.trim().toUpperCase();
    if (t && valid(t) && !out.includes(t)) out.push(t);
    if (out.length >= MAX_COMPARE) break;
  }
  return out;
}
