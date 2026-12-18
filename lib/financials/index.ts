// Loads a company's financial history: SEC filings, cached in the database for a day.
// In fixture mode nothing leaves the machine. Server only.
import { dataMode } from "../data/composite";
import { getDoc, isFresh, putDoc } from "../data/docCache";
import { fixtureFinancials, fixtureInsiders } from "../data/fixture";
import { getInsiders, getSplits } from "../data/yahoo";
import type { InsiderActivity } from "../types";
import { fetchCompanyFacts, lookupCik, parseCompanyFacts } from "./edgar";
import type { Financials } from "./types";

const DAY = 86400_000;
/** Bump when the parser changes, so stored copies are rebuilt. */
const VERSION = "1";

export type FinancialsResult = { found: true; data: Financials } | { found: false; reason: string };

export async function loadFinancials(rawTicker: string, opts: { force?: boolean } = {}): Promise<FinancialsResult> {
  const ticker = rawTicker.toUpperCase();
  if (dataMode() === "fixture") return { found: true, data: fixtureFinancials(ticker) };
  const key = `${ticker}:${VERSION}`;
  const cached = await getDoc<FinancialsResult>("financials", key);
  if (cached && !opts.force && isFresh(cached, cached.data.found ? DAY : 7 * DAY)) return cached.data;
  try {
    const cik = await lookupCik(ticker);
    const facts = cik ? await fetchCompanyFacts(cik) : null;
    let result: FinancialsResult;
    if (!facts) {
      result = { found: false, reason: `${ticker} has no financial filings with the US SEC. Funds, indexes and many foreign listings are not covered.` };
    } else {
      // Split history comes from Yahoo. If it fails, figures are still shown, with a note.
      const splits = await getSplits(ticker).catch(() => null);
      const data = parseCompanyFacts(ticker, facts, splits);
      result = data.annual.length ? { found: true, data } : { found: false, reason: `${ticker} files with the SEC, but its filings hold no standard income statement figures.` };
    }
    await putDoc("financials", key, result);
    return result;
  } catch (e) {
    // The SEC being unreachable should not hide figures already stored.
    if (cached) return cached.data;
    throw e;
  }
}

const insiderCache = new Map<string, { at: number; data: InsiderActivity }>();

export async function loadInsiders(rawTicker: string): Promise<InsiderActivity> {
  const ticker = rawTicker.toUpperCase();
  if (dataMode() === "fixture") return fixtureInsiders(ticker);
  const hit = insiderCache.get(ticker);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.data;
  const data = await getInsiders(ticker);
  if (insiderCache.size > 200) insiderCache.delete(insiderCache.keys().next().value as string);
  insiderCache.set(ticker, { at: Date.now(), data });
  return data;
}
