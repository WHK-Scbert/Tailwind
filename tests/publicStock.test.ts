// Public stock pages: stored data only, never the analysis beyond its opening, and the sign-in wall lets only /stock/<ticker> through.
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../lib/data/composite", () => ({
  dataMode: () => "live",
  getProvider: () => {
    throw new Error("a public page must not call a data provider");
  },
}));

import { NextRequest } from "next/server";
import { getDb, useTestDb } from "../lib/db";
import { analyses, candles, stockScores, stocks } from "../lib/db/schema";
import { putDoc } from "../lib/data/docCache";
import { FUNDAMENTALS_DOC } from "../lib/data/fundamentals";
import { publicStock, publicTickers, relatedTickers } from "../lib/publicStock";
import { proxy } from "../proxy";

beforeAll(async () => {
  await useTestDb();
  const db = await getDb();
  const now = new Date().toISOString();
  const [a] = await db.insert(stocks).values({ ticker: "PUBA", name: "Public A Inc", sector: "Technology", addedAt: now, sortOrder: 0 }).returning();
  const [b] = await db.insert(stocks).values({ ticker: "PUBB", name: "Public B Inc", sector: "Technology", addedAt: now, sortOrder: 1 }).returning();
  await db.insert(stocks).values({ ticker: "PUBC", name: "Public C Inc", sector: "Energy", addedAt: now, sortOrder: 2 });
  const day = Date.now() - 60 * 86400_000;
  const rows = Array.from({ length: 40 }, (_, i) => {
    const date = new Date(day + i * 86400_000).toISOString().slice(0, 10);
    const close = 100 + i;
    return { stockId: a.id, date, open: close - 1, high: close + 2, low: close - 2, close, volume: 1_000_000 };
  });
  await db.insert(candles).values(rows);
  await db.insert(candles).values(rows.slice(0, 5).map((r) => ({ ...r, stockId: b.id })));
  await db.insert(stockScores).values({
    stockId: a.id, runAt: now, outlook: 3, marketExposure: 2, technical: 4, news: 1, earnings: 2,
    confidence: "high", oneLineReason: "Demand is pushing it", model: "test", inputHash: "x",
  });
  await db.insert(analyses).values({
    stockId: a.id, runAt: now, model: "test",
    contentJson: JSON.stringify({ thesis_today: "The opening paragraph.", factor_links: [{ factor: "Rates", effect: "x" }], bull_points: ["SECRET BULL"], bear_points: ["SECRET BEAR", "two"], watch_next: [] }),
  });
  await putDoc(FUNDAMENTALS_DOC, "PUBA", {
    ticker: "PUBA", source: "yahoo", fetchedAt: now, currency: "USD",
    valuation: { marketCap: 2.5e12, trailingPE: 31.2, forwardPE: 28 },
    growth: { revenueGrowth: 0.12 }, margins: { profitMargin: 0.25 }, returns: { dividendYield: null },
  });
});

describe("publicStock", () => {
  it("returns null for a ticker that isn't stored", async () => {
    expect(await publicStock("NOPE")).toBeNull();
    expect(await publicStock("not a ticker")).toBeNull();
  });

  it("shows price, score, key figures and only the opening of the analysis", async () => {
    const p = (await publicStock("puba"))!;
    expect(p.ticker).toBe("PUBA");
    expect(p.price).toBe(139);
    expect(p.bars).toHaveLength(40);
    expect(p.score?.outlook).toBe(3);
    expect(p.analysis).toMatchObject({ thesis: "The opening paragraph.", bull: 1, bear: 2, watch: 0, factors: 1 });
    expect(JSON.stringify(p)).not.toContain("SECRET");
    const stats = Object.fromEntries(p.stats.map((s) => [s.label, s.value]));
    expect(stats["Market cap"]).toBe("$2.50T");
    expect(stats["P/E (trailing)"]).toBe("31.2");
    expect(stats["52-week high"]).toBe("$141.00");
  });

  it("lists in the sitemap only stocks with enough history", async () => {
    expect((await publicTickers()).map((t) => t.ticker)).toEqual(["PUBA"]);
  });

  it("links to other stocks, same sector first", async () => {
    expect((await relatedTickers("PUBA", "Technology")).map((t) => t.ticker)).toEqual(["PUBB", "PUBC"]);
  });
});

describe("sign-in wall", () => {
  const visit = (path: string) => proxy(new NextRequest(`http://localhost${path}`));
  it("lets a visitor open a stock page", () => {
    expect(visit("/stock/AAPL").headers.get("location")).toBeNull();
    expect(visit("/sitemap.xml").headers.get("location")).toBeNull();
  });
  it("keeps deeper paths and the stock API behind sign-in", () => {
    expect(visit("/stock/AAPL/edit").headers.get("location")).toContain("/login");
    expect(visit("/api/stocks/AAPL").status).toBe(401);
  });
});
