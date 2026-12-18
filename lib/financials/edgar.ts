// Financial history from SEC EDGAR "company facts" (XBRL data from 10-K, 10-Q, 20-F and 40-F
// filings). Free and needs no key. Coverage starts around 2009, when XBRL filing began.
// parseCompanyFacts is pure, so it is tested without the network.
import { EMPTY_PERIOD, type FinPeriod, type Financials } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

interface Fact {
  start?: string;
  end: string;
  val: number;
  filed: string;
  form?: string;
}

export interface Split {
  /** Date the split took effect, YYYY-MM-DD. */
  date: string;
  /** New shares per old share, e.g. 4 for a 4-for-1 split. */
  ratio: number;
}

const DAY = 86400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// Concept names per figure, most preferred first. us-gaap names, then IFRS names for foreign filers.
const FLOW: Record<string, string[]> = {
  revenue: [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "RevenuesNetOfInterestExpense",
    "SalesRevenueGoodsNet",
    "Revenue",
  ],
  grossProfit: ["GrossProfit"],
  operatingIncome: ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"],
  netIncome: ["NetIncomeLoss", "ProfitLossAttributableToOwnersOfParent", "ProfitLoss"],
  da: ["DepreciationDepletionAndAmortization", "DepreciationAndAmortization", "DepreciationAmortizationAndAccretionNet", "DepreciationAndAmortisationExpense"],
  eps: ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare", "EarningsPerShareBasic", "BasicEarningsLossPerShare"],
  cfo: ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations", "CashFlowsFromUsedInOperatingActivities"],
  capex: ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"],
  shares: ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic", "AdjustedWeightedAverageShares", "WeightedAverageShares"],
  sbc: ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"],
  dividendsPerShare: ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"],
};
const INSTANT: Record<string, string[]> = {
  cash: ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "CashAndCashEquivalents"],
  equity: ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", "EquityAttributableToOwnersOfParent", "Equity"],
};
// Debt: the first group that has data wins; members of a group are added together.
const DEBT_GROUPS: string[][] = [
  ["LongTermDebt"],
  ["LongTermDebtNoncurrent", "LongTermDebtCurrent"],
  ["DebtLongtermAndShorttermCombinedAmount"],
  ["LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsCurrent"],
  ["Borrowings"],
];
/** Figures reported per share or as a share count: restated when the stock splits. */
const PER_SHARE = new Set(["eps", "dividendsPerShare"]);

function conceptFacts(facts: Any, name: string): { unit: string; rows: Fact[] } | null {
  for (const tax of ["us-gaap", "ifrs-full"]) {
    const units = facts?.[tax]?.[name]?.units;
    if (!units) continue;
    // Prefer USD-based units when a concept is reported in more than one.
    const keys = Object.keys(units).sort((a, b) => Number(b.startsWith("USD")) - Number(a.startsWith("USD")) || units[b].length - units[a].length);
    const unit = keys[0];
    if (unit && Array.isArray(units[unit]) && units[unit].length) return { unit, rows: units[unit] as Fact[] };
  }
  return null;
}

/** Multiply or divide a figure filed before later splits so it is on today's share base. */
function splitFactor(filed: string, splits: Split[]): number {
  let f = 1;
  for (const s of splits) if (s.date > filed && s.ratio > 0) f *= s.ratio;
  return f;
}

/**
 * Period values for a flow concept: `annual` keyed by period end, and `quarter` keyed by
 * period end. A quarter that was only reported as year-to-date (cash flow items, and the
 * fourth quarter) is worked out as the difference between two year-to-date figures.
 */
function flowSeries(facts: Any, names: string[], key: string, splits: Split[]) {
  const annual = new Map<string, number>();
  const quarter = new Map<string, number>();
  let unit: string | null = null;
  // Later concepts only fill periods the earlier ones lack.
  for (const name of names) {
    const c = conceptFacts(facts, name);
    if (!c) continue;
    unit ??= c.unit;
    // Latest filing wins for the same (start, end): restated figures replace the originals.
    const byPeriod = new Map<string, Fact>();
    for (const r of c.rows) {
      if (!r.start || typeof r.val !== "number") continue;
      const k = `${r.start}|${r.end}`;
      const prev = byPeriod.get(k);
      if (!prev || r.filed > prev.filed) byPeriod.set(k, r);
    }
    const adj = (r: Fact) => {
      if (key === "shares") return r.val * splitFactor(r.filed, splits);
      if (PER_SHARE.has(key)) return r.val / splitFactor(r.filed, splits);
      return r.val;
    };
    const all = [...byPeriod.values()];
    for (const r of all) {
      const d = days(r.start!, r.end);
      if (d >= 340 && d <= 380 && !annual.has(r.end)) annual.set(r.end, adj(r));
      else if (d >= 75 && d <= 105 && !quarter.has(r.end)) quarter.set(r.end, adj(r));
    }
    // Year-to-date differences. A share count is an average, not a sum, so it is skipped.
    if (key === "shares") continue;
    for (const r of all) {
      const d = days(r.start!, r.end);
      if (d <= 105 || d > 380 || quarter.has(r.end)) continue;
      const shorter = all.find((o) => o.start === r.start && o !== r && days(o.end, r.end) >= 75 && days(o.end, r.end) <= 105);
      if (shorter) quarter.set(r.end, adj(r) - adj(shorter));
    }
  }
  return { annual, quarter, unit };
}

function instantSeries(facts: Any, names: string[]) {
  const out = new Map<string, number>();
  for (const name of names) {
    const c = conceptFacts(facts, name);
    if (!c) continue;
    const latest = new Map<string, Fact>();
    for (const r of c.rows) {
      if (typeof r.val !== "number") continue;
      const prev = latest.get(r.end);
      if (!prev || r.filed > prev.filed) latest.set(r.end, r);
    }
    for (const [end, r] of latest) if (!out.has(end)) out.set(end, r.val);
  }
  return out;
}

function debtSeries(facts: Any) {
  // Companies change how they tag debt over the years, so each date takes the first group that reports it.
  const out = new Map<string, number>();
  for (const group of DEBT_GROUPS) {
    const parts = group.map((n) => instantSeries(facts, [n]));
    for (const [end, v] of parts[0]) {
      if (!out.has(end)) out.set(end, v + parts.slice(1).reduce((s, p) => s + (p.get(end) ?? 0), 0));
    }
  }
  return out;
}

/** Value at `end`, allowing a few days of slack (52/53-week fiscal years). */
function at(map: Map<string, number>, end: string): number | null {
  const exact = map.get(end);
  if (exact !== undefined) return exact;
  for (const [k, v] of map) if (Math.abs(days(k, end)) <= 6) return v;
  return null;
}

const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
const round4 = (n: number | null) => (n === null ? null : Math.round(n * 1e4) / 1e4);

function quarterLabel(end: string) {
  // A quarter ending in the first days of a month belongs to the month before.
  const d = new Date(Date.parse(end) - 10 * DAY);
  return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
}

export function parseCompanyFacts(ticker: string, json: Any, splits: Split[] | null, fetchedAt = new Date().toISOString()): Financials {
  const facts = json?.facts ?? {};
  const sp = splits ?? [];
  const flows = Object.fromEntries(Object.entries(FLOW).map(([k, names]) => [k, flowSeries(facts, names, k, sp)]));
  const inst = { cash: instantSeries(facts, INSTANT.cash), equity: instantSeries(facts, INSTANT.equity), debt: debtSeries(facts) };

  const build = (which: "annual" | "quarter"): FinPeriod[] => {
    // Periods are defined by revenue, or by net income for companies that report no revenue line.
    const base = flows.revenue[which].size ? flows.revenue[which] : flows.netIncome[which];
    const ends = [...base.keys()].sort();
    const out: FinPeriod[] = [];
    for (const end of ends) {
      // Two ends a few days apart are the same period reported twice.
      if (out.length && days(out[out.length - 1].end, end) < 40) continue;
      const f = (k: string) => at(flows[k][which], end);
      const op = f("operatingIncome");
      const da = f("da");
      const cfo = f("cfo");
      const capex = f("capex");
      out.push({
        ...EMPTY_PERIOD,
        end,
        label: which === "annual" ? `FY${new Date(Date.parse(end) - 60 * DAY).getUTCFullYear()}` : quarterLabel(end),
        revenue: f("revenue"),
        grossProfit: f("grossProfit"),
        operatingIncome: op,
        netIncome: f("netIncome"),
        ebitda: op !== null && da !== null ? op + da : null,
        eps: round2(f("eps")),
        cfo,
        capex: capex === null ? null : Math.abs(capex),
        fcf: cfo !== null && capex !== null ? cfo - Math.abs(capex) : null,
        shares: f("shares"),
        sbc: f("sbc"),
        cash: at(inst.cash, end),
        debt: at(inst.debt, end),
        equity: at(inst.equity, end),
        dividendsPerShare: round4(f("dividendsPerShare")),
      });
    }
    return out;
  };

  const unit = flows.revenue.unit ?? flows.netIncome.unit ?? "USD";
  return {
    ticker,
    source: "sec",
    entityName: typeof json?.entityName === "string" ? json.entityName : null,
    currency: unit.split("/")[0],
    fetchedAt,
    annual: build("annual"),
    quarterly: build("quarter").slice(-40),
    splitAdjusted: splits !== null,
  };
}

// ---------- network ----------

// data.sec.gov and efts.sec.gov accept a plain client name. SEC asks automated clients to
// identify themselves; set SEC_USER_AGENT to "Your Name you@example.com" to do so.
function userAgent() {
  return process.env.SEC_USER_AGENT?.trim() || "stock-research-app/1.0";
}

async function secJson(url: string): Promise<Any> {
  const res = await fetch(url, { headers: { "user-agent": userAgent(), accept: "application/json" }, signal: AbortSignal.timeout(25_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`SEC EDGAR answered HTTP ${res.status}`);
  return res.json();
}

/** SEC company number (CIK) for a ticker, or null when the company does not file with the SEC. */
export async function lookupCik(ticker: string): Promise<string | null> {
  const variants = [...new Set([ticker, ticker.replace(/\./g, "-")])];
  for (const t of variants) {
    const j = await secJson(`https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(t)}`);
    for (const h of j?.hits?.hits ?? []) {
      const tickers = String(h?._source?.tickers ?? "")
        .split(",")
        .map((x: string) => x.trim().toUpperCase());
      if (tickers.includes(t.toUpperCase()) && /^\d+$/.test(String(h._id))) return String(h._id).padStart(10, "0");
    }
  }
  return null;
}

export async function fetchCompanyFacts(cik: string): Promise<Any | null> {
  return secJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
}
