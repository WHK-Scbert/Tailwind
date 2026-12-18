// Discounted cash flow, per share. Pure, shared with the client.
//
// Method: grow a starting per-share figure (free cash flow or earnings) for `years`,
// value what is left at the end with an exit multiple, and discount everything back at
// the return the investor wants. The result is the most to pay today to earn that return
// if the assumptions hold.

export interface DcfInput {
  /** Starting free cash flow (or earnings) per share, for the last twelve months. */
  perShare: number;
  /** Yearly growth for years 1 to 5, as a fraction (0.12 = 12%). */
  growth1: number;
  /** Yearly growth for years 6 to `years`. */
  growth2: number;
  /** Total years projected (5 to 20). */
  years: number;
  /** Multiple of the final year's figure the shares sell for at the end. */
  exitMultiple: number;
  /** Return wanted per year, as a fraction (0.1 = 10%). */
  desiredReturn: number;
  /** Net cash per share (cash minus debt), added to the result. Can be negative. */
  netCashPerShare?: number;
}

export interface DcfYear {
  year: number;
  perShare: number;
  presentValue: number;
}

export interface DcfResult {
  fairValue: number;
  /** Present value of the yearly figures. */
  cashFlowsValue: number;
  /** Present value of the sale at the exit multiple. */
  terminalValue: number;
  finalPerShare: number;
  futurePrice: number;
  rows: DcfYear[];
}

export function dcfErrors(i: DcfInput): string[] {
  const e: string[] = [];
  const fin = (n: number) => typeof n === "number" && Number.isFinite(n);
  if (!fin(i.perShare) || i.perShare <= 0) e.push("The starting figure per share must be above zero. A company with no free cash flow or earnings cannot be valued this way.");
  if (!fin(i.years) || i.years < 1 || i.years > 30) e.push("Years must be between 1 and 30.");
  if (!fin(i.growth1) || i.growth1 <= -1 || i.growth1 > 2) e.push("Growth for years 1 to 5 must be between -100% and 200%.");
  if (!fin(i.growth2) || i.growth2 <= -1 || i.growth2 > 2) e.push("Later growth must be between -100% and 200%.");
  if (!fin(i.exitMultiple) || i.exitMultiple < 0 || i.exitMultiple > 200) e.push("The exit multiple must be between 0 and 200.");
  if (!fin(i.desiredReturn) || i.desiredReturn <= -0.5 || i.desiredReturn > 1) e.push("The desired return must be between -50% and 100%.");
  return e;
}

export function dcf(i: DcfInput): DcfResult {
  const errors = dcfErrors(i);
  if (errors.length) throw new Error(errors[0]);
  const years = Math.round(i.years);
  const rows: DcfYear[] = [];
  let v = i.perShare;
  let cashFlowsValue = 0;
  for (let y = 1; y <= years; y++) {
    v *= 1 + (y <= 5 ? i.growth1 : i.growth2);
    const pv = v / Math.pow(1 + i.desiredReturn, y);
    cashFlowsValue += pv;
    rows.push({ year: y, perShare: v, presentValue: pv });
  }
  const futurePrice = v * i.exitMultiple;
  const terminalValue = futurePrice / Math.pow(1 + i.desiredReturn, years);
  return {
    fairValue: cashFlowsValue + terminalValue + (i.netCashPerShare ?? 0),
    cashFlowsValue,
    terminalValue,
    finalPerShare: v,
    futurePrice,
    rows,
  };
}

/**
 * The yearly return implied by paying `price` today, found by bisection: the desired
 * return at which fair value equals the price. Null when no return between -50% and 100% fits.
 */
export function impliedReturn(i: Omit<DcfInput, "desiredReturn">, price: number): number | null {
  if (!(price > 0) || dcfErrors({ ...i, desiredReturn: 0.1 }).length) return null;
  const f = (r: number) => dcf({ ...i, desiredReturn: r }).fairValue - price;
  let lo = -0.49;
  let hi = 1;
  if (f(lo) < 0 || f(hi) > 0) return null;
  for (let n = 0; n < 60; n++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
