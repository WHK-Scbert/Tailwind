import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useTestDb } from "../lib/db";
import { fixtureCandles, fixtureFundamentals } from "../lib/data/fixture";
import { gicsSector, mergeValues, valuesFromCandles, valuesFromFundamentals, valuesFromQuote } from "../lib/screener/compute";
import { loadScreener, refreshScreenerDetail, refreshScreenerQuotes } from "../lib/screener/data";
import { SP500 } from "../lib/screener/sp500";
import { ScreenAnswer } from "../lib/screener/translate";
import { checkScreen, describeFilter, FIELDS, formatValue, parseScreen, PRESETS, runScreen, Screen, SECTORS, type ScreenerRow } from "../lib/screener/types";
import { validateAnswer } from "../lib/ai/client";

const row = (ticker: string, sector: string, v: ScreenerRow["v"]): ScreenerRow => ({ ticker, name: ticker, sector, industry: "", v, quoteAt: null, detailAt: null });

describe("screener figures", () => {
  it("maps a Yahoo quote into screener units", () => {
    const v = valuesFromQuote({
      regularMarketPrice: 110,
      regularMarketChangePercent: 1.5,
      marketCap: 250e9,
      averageDailyVolume3Month: 4e6,
      regularMarketVolume: 8e6,
      trailingAnnualDividendYield: 0.025,
      trailingPE: -3,
      forwardPE: 18,
      fiftyDayAverage: 100,
      twoHundredDayAverage: 80,
      fiftyTwoWeekHigh: 125,
      fiftyTwoWeekLow: 55,
    });
    expect(v.marketCapB).toBe(250);
    expect(v.avgVolumeM).toBe(4);
    expect(v.relVolume).toBe(2);
    expect(v.dividendYield).toBe(2.5);
    expect(v.pe).toBeNull(); // negative P/E is dropped
    expect(v.forwardPe).toBe(18);
    expect(v.vsSma50).toBeCloseTo(10, 6);
    expect(v.vsSma200).toBeCloseTo(37.5, 6);
    expect(v.sma50vs200).toBeCloseTo(25, 6);
    expect(v.fromHigh).toBeCloseTo(-12, 6);
    expect(v.fromLow).toBeCloseTo(100, 6);
  });

  it("maps fundamentals: fractions to percent, debt to equity to a multiple", () => {
    const f = fixtureFundamentals("AAPL");
    const v = valuesFromFundamentals(f);
    expect(v.profitMargin).toBeCloseTo(f.margins.profitMargin! * 100, 3);
    expect(v.debtToEquity).toBeCloseTo(f.balanceSheet.debtToEquity! / 100, 3);
    expect(v.analystRating).toBe(f.analyst.recommendationMean);
  });

  it("computes technicals from candles", () => {
    const to = new Date("2026-12-29T00:00:00Z");
    const c = fixtureCandles("NVDA", new Date(to.getTime() - 400 * 86400_000), to);
    const v = valuesFromCandles(c, to);
    expect(v.rsi14).toBeGreaterThan(0);
    expect(v.rsi14).toBeLessThan(100);
    const last = c[c.length - 1].close;
    expect(v.perf1m).toBeCloseTo((last / c[c.length - 22].close - 1) * 100, 3);
    expect(v.volatility).toBeGreaterThan(0);
    expect(v.fromHigh).toBeLessThanOrEqual(0);
    expect(v.perfYtd).not.toBeNull();
    expect(valuesFromCandles([])).toEqual({});
  });

  it("lets quote figures win, but not with a missing value", () => {
    expect(mergeValues({ rsi14: 40, vsSma50: 3 }, { vsSma50: 5, price: null })).toEqual({ rsi14: 40, vsSma50: 5 });
  });

  it("maps Yahoo sectors to GICS", () => {
    expect(gicsSector("Technology")).toBe("Information Technology");
    expect(gicsSector("Health Care")).toBe("Health Care");
    expect(gicsSector("Cryptocurrency")).toBe("Other");
    expect(gicsSector(null)).toBe("Other");
  });
});

describe("running a screen", () => {
  const rows = [
    row("AAA", "Energy", { pe: 10, marketCapB: 50 }),
    row("BBB", "Energy", { pe: 30, marketCapB: 500 }),
    row("CCC", "Utilities", { pe: 12, marketCapB: 5 }),
    row("DDD", "Energy", { marketCapB: 20 }),
  ];

  it("filters by range and sector, leaving out missing figures", () => {
    const s: Screen = { sectors: ["Energy"], filters: [{ field: "pe", min: null, max: 20 }], sort: { field: "marketCapB", dir: "desc" } };
    expect(runScreen(rows, s).map((r) => r.ticker)).toEqual(["AAA"]);
  });

  it("sorts with missing figures last either way", () => {
    const s: Screen = { sectors: [], filters: [], sort: { field: "pe", dir: "asc" } };
    expect(runScreen(rows, s).map((r) => r.ticker)).toEqual(["AAA", "CCC", "BBB", "DDD"]);
    expect(runScreen(rows, { ...s, sort: { field: "pe", dir: "desc" } }).map((r) => r.ticker)).toEqual(["BBB", "CCC", "AAA", "DDD"]);
  });

  it("rejects empty and inverted ranges", () => {
    expect(checkScreen({ sectors: [], filters: [{ field: "pe", min: null, max: null }], sort: { field: "pe", dir: "asc" } })).toHaveLength(1);
    expect(checkScreen({ sectors: [], filters: [{ field: "pe", min: 30, max: 10 }], sort: { field: "pe", dir: "asc" } })).toHaveLength(1);
    expect(parseScreen({ sectors: ["Nope"], filters: [], sort: { field: "pe", dir: "asc" } })).toBeNull();
    expect(parseScreen({ sectors: [], filters: [{ field: "nope", min: 1, max: null }], sort: { field: "pe", dir: "asc" } })).toBeNull();
  });

  it("ships valid presets and a universe with known sectors", () => {
    for (const p of PRESETS) expect(checkScreen(p.screen), p.id).toEqual([]);
    expect(SP500.length).toBeGreaterThan(490);
    for (const [, , sector] of SP500) expect(SECTORS as readonly string[]).toContain(sector);
    expect(new Set(FIELDS.map((f) => f.key)).size).toBe(FIELDS.length);
  });

  it("describes filters and formats values", () => {
    expect(describeFilter({ field: "rsi14", min: null, max: 30 })).toBe("RSI (14) at most 30");
    expect(describeFilter({ field: "marketCapB", min: 2, max: 10 })).toBe("Market cap $2.0B to $10.0B");
    expect(formatValue(3500, "billions")).toBe("$3.50T");
    expect(formatValue(null, "pct")).toBe("–");
  });

  it("validates an AI answer against the schema and the screen checks", () => {
    const good = JSON.stringify({ screen: { sectors: ["Information Technology"], filters: [{ field: "forwardPe", min: 0, max: 20 }], sort: { field: "forwardPe", dir: "asc" } }, summary: "Cheap tech.", assumptions: [], unsupported: [] });
    expect(validateAnswer(good, ScreenAnswer, (d) => checkScreen(d.screen)).ok).toBe(true);
    const bad = good.replace('"min":0', '"min":50');
    expect(validateAnswer(bad, ScreenAnswer, (d) => checkScreen(d.screen)).ok).toBe(false);
  });
});

describe("screener storage (sample data)", () => {
  const before = process.env.MARKET_DATA_PROVIDER;
  beforeAll(async () => {
    process.env.MARKET_DATA_PROVIDER = "fixture";
    await useTestDb();
  });
  afterAll(() => {
    if (before === undefined) delete process.env.MARKET_DATA_PROVIDER;
    else process.env.MARKET_DATA_PROVIDER = before;
  });

  it("stores quotes for the universe, then fills in detail without losing quotes", async () => {
    const n = await refreshScreenerQuotes();
    expect(n).toBe(SP500.length);
    let d = await loadScreener();
    expect(d.total).toBe(SP500.length);
    expect(d.detailed).toBe(0);
    expect(d.sample).toBe(true);
    const aapl = d.rows.find((r) => r.ticker === "AAPL")!;
    expect(aapl.sector).toBe("Information Technology");
    expect(aapl.v.price).toBeGreaterThan(0);
    expect(aapl.v.rsi14).toBeUndefined();

    expect(await refreshScreenerDetail({ limit: 10, budgetMs: 30_000 })).toBe(10);
    d = await loadScreener();
    expect(d.detailed).toBe(10);
    const filled = d.rows.find((r) => r.detailAt)!;
    expect(filled.v.rsi14).toBeGreaterThan(0);
    expect(filled.v.price).toBeGreaterThan(0);

    // A second quote refresh keeps the detail.
    await refreshScreenerQuotes();
    expect((await loadScreener()).detailed).toBe(10);
  });
});
