// Fundamentals are fetched on demand and kept in a short in-memory cache, so opening the tab and
// asking Claude reuse one Yahoo call. The last copy is also written to doc_cache for the public
// stock page, which must not call a provider.
// In fixture mode nothing leaves the machine: deterministic sample figures are returned.
import type { Fundamentals } from "../types";
import { dataMode } from "./composite";
import { fixtureFundamentals } from "./fixture";
import { getFundamentals } from "./yahoo";
import { putDoc } from "./docCache";

/** doc_cache kind of the last fundamentals fetched for a ticker. Public stock pages read it (lib/publicStock.ts). */
export const FUNDAMENTALS_DOC = "fundamentals";

const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 200;
const cache = new Map<string, { at: number; data: Fundamentals }>();
const inFlight = new Map<string, Promise<Fundamentals>>();

export async function loadFundamentals(ticker: string): Promise<Fundamentals> {
  const key = ticker.toUpperCase();
  if (dataMode() === "fixture") return fixtureFundamentals(key);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  let p = inFlight.get(key);
  if (!p) {
    p = getFundamentals(key)
      .then((data) => {
        if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
        cache.set(key, { at: Date.now(), data });
        // Kept for the public stock page, which must not call a provider itself. Best effort.
        putDoc(FUNDAMENTALS_DOC, key, data).catch(() => {});
        return data;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
}

/** True when no figure at all was reported (an index, or a listing Yahoo has no data for). */
export function fundamentalsEmpty(f: Fundamentals): boolean {
  const groups = [f.valuation, f.growth, f.margins, f.balanceSheet, f.returns, f.trading, { ...f.analyst, breakdown: null }];
  return f.analyst.breakdown === null && groups.every((g) => Object.values(g).every((v) => v === null));
}
