// Financial history parser, DCF, Dip Finder, insider mapping, alerts and holdings.
import { beforeAll, describe, expect, it } from "vitest";
import { getDb, useTestDb } from "../lib/db";
import { candles, quotes, stocks } from "../lib/db/schema";
import { mapInsiders } from "../lib/data/yahoo";
import { fixtureFinancials } from "../lib/data/fixture";
import { dipLevel, trendRead } from "../lib/dips";
import { parseCompanyFacts } from "../lib/financials/edgar";
import { cagr, ratio } from "../lib/financials/types";
import { removeStock } from "../lib/portfolio";
import { portfolio, vs200 } from "../lib/queries";
import { createAlert, dipFinder, holdingsView, listAlerts, saveHolding, stockIdFor } from "../lib/radar";
import { dcf, dcfErrors, impliedReturn } from "../lib/valuation/dcf";

const fact = (start: string | null, end: string, val: number, filed: string) => ({ ...(start ? { start } : {}), end, val, filed, form: "10-K" });

describe("SEC company facts parser", () => {
  const json = {
    entityName: "Test Co",
    facts: {
      "us-gaap": {
        Revenues: {
          units: {
            USD: [
              fact("2022-01-01", "2022-12-31", 1000, "2023-02-01"),
              fact("2023-01-01", "2023-12-31", 1200, "2024-02-01"),
              // Restated later: the newer filing wins.
              fact("2022-01-01", "2022-12-31", 1010, "2024-02-01"),
              fact("2023-01-01", "2023-03-31", 250, "2023-05-01"),
              fact("2023-04-01", "2023-06-30", 280, "2023-08-01"),
              fact("2023-07-01", "2023-09-30", 300, "2023-11-01"),
              fact("2023-01-01", "2023-09-30", 830, "2023-11-01"),
            ],
          },
        },
        NetIncomeLoss: { units: { USD: [fact("2022-01-01", "2022-12-31", 100, "2023-02-01"), fact("2023-01-01", "2023-12-31", 150, "2024-02-01")] } },
        EarningsPerShareDiluted: { units: { "USD/shares": [fact("2022-01-01", "2022-12-31", 10, "2023-02-01"), fact("2023-01-01", "2023-12-31", 7.5, "2024-02-01")] } },
        WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [fact("2022-01-01", "2022-12-31", 10, "2023-02-01"), fact("2023-01-01", "2023-12-31", 20, "2024-02-01")] } },
        NetCashProvidedByUsedInOperatingActivities: { units: { USD: [fact("2023-01-01", "2023-12-31", 200, "2024-02-01")] } },
        PaymentsToAcquirePropertyPlantAndEquipment: { units: { USD: [fact("2023-01-01", "2023-12-31", 50, "2024-02-01")] } },
        CashAndCashEquivalentsAtCarryingValue: { units: { USD: [fact(null, "2023-12-31", 400, "2024-02-01")] } },
      },
    },
  };
  // 2-for-1 split in mid 2023: the 2022 figures were filed before it.
  const f = parseCompanyFacts("TEST", json, [{ date: "2023-06-15", ratio: 2 }], "2024-03-01T00:00:00Z");

  it("builds annual periods and prefers restated figures", () => {
    expect(f.annual.map((p) => p.label)).toEqual(["FY2022", "FY2023"]);
    expect(f.annual[0].revenue).toBe(1010);
    expect(f.annual[1].netIncome).toBe(150);
    expect(f.entityName).toBe("Test Co");
    expect(f.currency).toBe("USD");
  });

  it("adjusts per-share figures and share counts filed before a split", () => {
    expect(f.splitAdjusted).toBe(true);
    expect(f.annual[0].eps).toBe(5);
    expect(f.annual[0].shares).toBe(20);
    expect(f.annual[1].eps).toBe(7.5);
    expect(f.annual[1].shares).toBe(20);
    const raw = parseCompanyFacts("TEST", json, null);
    expect(raw.splitAdjusted).toBe(false);
    expect(raw.annual[0].eps).toBe(10);
  });

  it("derives free cash flow and the fourth quarter", () => {
    expect(f.annual[1].fcf).toBe(150);
    expect(f.annual[1].cash).toBe(400);
    const q = Object.fromEntries(f.quarterly.map((p) => [p.end, p.revenue]));
    expect(q["2023-06-30"]).toBe(280);
    // Full year 1200 minus nine months 830.
    expect(q["2023-12-31"]).toBe(370);
  });

  it("returns empty lists for a company with no usable facts", () => {
    const empty = parseCompanyFacts("NONE", { facts: {} }, []);
    expect(empty.annual).toEqual([]);
    expect(empty.quarterly).toEqual([]);
  });

  it("sample financials are complete and deterministic", () => {
    const a = fixtureFinancials("AAPL");
    expect(a.source).toBe("sample");
    expect(a.annual.length).toBe(20);
    expect(a.annual.every((p) => p.revenue !== null && p.fcf !== null && p.shares !== null)).toBe(true);
    expect(fixtureFinancials("AAPL").annual).toEqual(a.annual);
  });

  it("cagr and ratio handle gaps", () => {
    expect(cagr([100, null, 121], 2)).toBeCloseTo(0.1, 6);
    expect(cagr([100, 121], 5)).toBeNull();
    expect(cagr([-5, 10], 1)).toBeNull();
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(null, 4)).toBeNull();
    expect(ratio(1, 4)).toBe(0.25);
  });
});

describe("dcf", () => {
  const base = { perShare: 10, growth1: 0, growth2: 0, years: 10, exitMultiple: 10, desiredReturn: 0 };

  it("with no growth and no discount, value is the sum of flows plus the sale", () => {
    const r = dcf(base);
    expect(r.cashFlowsValue).toBeCloseTo(100, 9);
    expect(r.terminalValue).toBeCloseTo(100, 9);
    expect(r.fairValue).toBeCloseTo(200, 9);
    expect(r.rows).toHaveLength(10);
  });

  it("uses the first growth rate for five years, then the second", () => {
    const r = dcf({ ...base, growth1: 0.1, growth2: 0.05, years: 7 });
    expect(r.rows[4].perShare).toBeCloseTo(10 * 1.1 ** 5, 9);
    expect(r.finalPerShare).toBeCloseTo(10 * 1.1 ** 5 * 1.05 ** 2, 9);
  });

  it("a higher desired return lowers fair value, and net cash adds to it", () => {
    const low = dcf({ ...base, desiredReturn: 0.08 }).fairValue;
    const high = dcf({ ...base, desiredReturn: 0.15 }).fairValue;
    expect(high).toBeLessThan(low);
    expect(dcf({ ...base, desiredReturn: 0.08, netCashPerShare: 5 }).fairValue).toBeCloseTo(low + 5, 9);
  });

  it("implied return recovers the rate that prices the shares", () => {
    const input = { ...base, growth1: 0.08, growth2: 0.04, exitMultiple: 15 };
    const price = dcf({ ...input, desiredReturn: 0.12 }).fairValue;
    expect(impliedReturn(input, price)).toBeCloseTo(0.12, 6);
    expect(impliedReturn(input, 0)).toBeNull();
    expect(impliedReturn(input, 1e9)).toBeNull();
  });

  it("rejects inputs that cannot be valued", () => {
    expect(dcfErrors({ ...base, perShare: -1 })).toHaveLength(1);
    expect(dcfErrors({ ...base, years: 0 })).toHaveLength(1);
    expect(dcfErrors({ ...base, growth1: Number.NaN })).toHaveLength(1);
    expect(() => dcf({ ...base, perShare: 0 })).toThrow();
  });
});

const bar = (close: number) => ({ high: close, low: close, close });

describe("dip finder", () => {
  it("measures the fall from the high and the 200-day average", () => {
    // 250 days at 100, then a slide to 70.
    const t = trendRead([...Array.from({ length: 250 }, () => bar(100)), ...[95, 90, 85, 80, 75, 70].map(bar)])!;
    expect(t.price).toBe(70);
    expect(t.high52w).toBe(100);
    expect(t.offHighPct).toBeCloseTo(-30, 9);
    expect(t.vs200Pct!).toBeLessThan(-28);
    expect(t.rangePos).toBe(0);
    expect(dipLevel(t)).toBe("deep");
  });

  it("near the high is not a dip, and short history gives nulls", () => {
    const t = trendRead(Array.from({ length: 30 }, (_, i) => bar(100 + i)))!;
    expect(dipLevel(t)).toBe("none");
    expect(t.vs200Pct).toBeNull();
    expect(trendRead([bar(1)])).toBeNull();
  });

  it("vs200 needs 200 closes", () => {
    expect(vs200(Array(199).fill(10))).toBeNull();
    expect(vs200(Array(200).fill(10), 11)).toBeCloseTo(10, 9);
  });
});

describe("insider mapping", () => {
  it("classifies trades and sorts newest first", () => {
    const r = mapInsiders("X", {
      insiderTransactions: {
        transactions: [
          { startDate: new Date("2026-01-05"), filerName: "A", filerRelation: "Director", transactionText: "Sale at price 10.00 per share.", shares: 100, value: 1000 },
          { startDate: new Date("2026-02-01"), filerName: "B", transactionText: "Purchase at price 9.00 per share.", shares: 50, value: 450 },
          { startDate: new Date("2026-01-20"), filerName: "C", transactionText: "Stock Gift at price 0.00 per share.", shares: 5 },
          { filerName: "no date" },
        ],
      },
      netSharePurchaseActivity: { buyInfoShares: 50, sellInfoShares: 100, netInfoShares: -50, buyInfoCount: 1, sellInfoCount: 1 },
    });
    expect(r.trades.map((t) => [t.name, t.kind])).toEqual([
      ["B", "buy"],
      ["C", "other"],
      ["A", "sell"],
    ]);
    expect(r.sixMonths?.netShares).toBe(-50);
    expect(mapInsiders("X", {}).trades).toEqual([]);
  });
});

describe("alerts and holdings", () => {
  let aId = 0;
  beforeAll(async () => {
    await useTestDb();
    const db = await getDb();
    const now = new Date().toISOString();
    const rows = await db
      .insert(stocks)
      .values([
        { ticker: "AAA", name: "AAA Inc", sector: "Tech", addedAt: now, sortOrder: 1 },
        { ticker: "BBB", name: "BBB Inc", sector: "Energy", addedAt: now, sortOrder: 2 },
      ])
      .returning();
    aId = rows[0].id;
    await db.insert(quotes).values([
      { stockId: rows[0].id, price: 100, changePct: 25, fetchedAt: now },
      { stockId: rows[1].id, price: 50, changePct: 0, fetchedAt: now },
    ]);
    const day = (i: number) => new Date(Date.now() - (260 - i) * 86400_000).toISOString().slice(0, 10);
    await db.insert(candles).values(Array.from({ length: 260 }, (_, i) => ({ stockId: rows[0].id, date: day(i), open: 80, high: i === 100 ? 200 : 80, low: 80, close: 80, volume: 1 })));
  });

  it("marks an alert triggered once the stored price passes it, and keeps the date", async () => {
    await createAlert(aId, { direction: "above", price: 90, note: "  breakout  " });
    await createAlert(aId, { direction: "below", price: 90 });
    const list = await listAlerts();
    const above = list.find((a) => a.direction === "above")!;
    const below = list.find((a) => a.direction === "below")!;
    expect(above.triggeredAt).not.toBeNull();
    expect(above.note).toBe("breakout");
    expect(below.triggeredAt).toBeNull();
    expect(below.distancePct).toBeCloseTo(-10, 9);
    expect((await listAlerts()).find((a) => a.id === above.id)!.triggeredAt).toBe(above.triggeredAt);
    await expect(createAlert(aId, { direction: "sideways", price: 1 })).rejects.toThrow();
    await expect(createAlert(aId, { direction: "above", price: -1 })).rejects.toThrow();
  });

  it("values holdings, weights and sectors", async () => {
    await saveHolding(await stockIdFor("aaa"), { shares: 3, avgCost: 50 });
    await saveHolding(await stockIdFor("BBB"), { shares: 2 });
    const v = await holdingsView();
    expect(v.totals.value).toBe(400);
    expect(v.totals.positions).toBe(2);
    const a = v.rows.find((r) => r.ticker === "AAA")!;
    expect(a.gain).toBe(150);
    expect(a.gainPct).toBe(100);
    expect(a.weightPct).toBe(75);
    // Up 25% today: yesterday 240, today 300.
    expect(a.dayChange).toBeCloseTo(60, 9);
    // Gain covers only the position with a cost.
    expect(v.totals.cost).toBe(150);
    expect(v.totals.gain).toBe(150);
    expect(v.sectors).toEqual([
      { sector: "Tech", value: 300, weightPct: 75 },
      { sector: "Energy", value: 100, weightPct: 25 },
    ]);
    await saveHolding(await stockIdFor("BBB"), { shares: 0 });
    expect((await holdingsView()).totals.positions).toBe(1);
    await expect(saveHolding(aId, { shares: -1 })).rejects.toThrow();
    await expect(stockIdFor("ZZZ")).rejects.toThrow();
  });

  it("dip finder and the 200-day figure read stored candles", async () => {
    const dips = await dipFinder();
    const a = dips.find((d) => d.stock.ticker === "AAA")!;
    expect(a.trend!.high52w).toBe(200);
    expect(a.trend!.offHighPct).toBeCloseTo(-60, 9);
    expect(dips[0].stock.ticker).toBe("AAA");
    expect(dips.find((d) => d.stock.ticker === "BBB")!.trend).toBeNull();
    const items = await portfolio();
    expect(items.find((i) => i.stock.ticker === "AAA")!.vs200Pct).toBeCloseTo(25, 9);
    expect(items.find((i) => i.stock.ticker === "BBB")!.vs200Pct).toBeNull();
  });

  it("removing a stock removes its alerts and holding", async () => {
    await removeStock("AAA");
    expect(await listAlerts()).toEqual([]);
    expect((await holdingsView()).rows.map((r) => r.ticker)).toEqual(["BBB"]);
  });
});
