// Long-run financial statements for one company. Shared with client components:
// this file must not import server code.

export interface FinPeriod {
  /** Period end, YYYY-MM-DD. */
  end: string;
  /** "FY2024" or "Q3 2024" (calendar quarter of the period end). */
  label: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  /** Operating income plus depreciation and amortisation. */
  ebitda: number | null;
  /** Diluted earnings per share, adjusted for later stock splits where known. */
  eps: number | null;
  cfo: number | null;
  capex: number | null;
  /** Operating cash flow minus capital expenditure. */
  fcf: number | null;
  /** Weighted diluted shares, adjusted for later stock splits where known. */
  shares: number | null;
  sbc: number | null;
  cash: number | null;
  debt: number | null;
  equity: number | null;
  dividendsPerShare: number | null;
}

export type FinMetric = Exclude<keyof FinPeriod, "end" | "label">;

export interface Financials {
  ticker: string;
  /** "sec": company filings (SEC EDGAR XBRL). "sample": made-up figures for the offline demo. */
  source: "sec" | "sample";
  entityName: string | null;
  currency: string;
  fetchedAt: string;
  annual: FinPeriod[];
  quarterly: FinPeriod[];
  /** False when split history could not be loaded, so old per-share figures may be on a different share base. */
  splitAdjusted: boolean;
}

export const EMPTY_PERIOD: Omit<FinPeriod, "end" | "label"> = {
  revenue: null,
  grossProfit: null,
  operatingIncome: null,
  netIncome: null,
  ebitda: null,
  eps: null,
  cfo: null,
  capex: null,
  fcf: null,
  shares: null,
  sbc: null,
  cash: null,
  debt: null,
  equity: null,
  dividendsPerShare: null,
};

/** a / b as a fraction, or null when either is missing or b is not positive. */
export function ratio(a: number | null, b: number | null): number | null {
  return a === null || b === null || b <= 0 ? null : a / b;
}

/** Compound annual growth over the last `years` periods; null when either end is missing or not positive. */
export function cagr(values: (number | null)[], years: number): number | null {
  // By position, one value per year: a year with no figure must not shorten the span.
  if (values.length < years + 1) return null;
  const end = values[values.length - 1];
  const start = values[values.length - 1 - years];
  if (start === null || end === null || start <= 0 || end <= 0) return null;
  return Math.pow(end / start, 1 / years) - 1;
}
