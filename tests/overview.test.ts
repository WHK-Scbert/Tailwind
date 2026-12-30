import { describe, expect, it } from "vitest";
import { breadthOf, heatColor, heatmapLayout, periodReturns, rollUp, squarify, type StockSnap } from "../lib/overview/compute";
import { byDay, calendarForPrompt, eventsBetween, timeLabel, upcomingEvents } from "../lib/overview/calendar";
import { SECTOR_OF, SECTORS, UNIVERSE, UNIVERSE_TICKERS } from "../lib/overview/universe";
import { sampleOverview } from "../lib/data/overview";

const snap = (ticker: string, changePct: number, extra: Partial<StockSnap> = {}): StockSnap => ({
  ticker,
  name: ticker,
  price: 100,
  changePct,
  marketCap: 1e11,
  avg50: 90,
  avg200: 110,
  high52: 101,
  low52: 60,
  ...extra,
});

describe("universe", () => {
  it("puts every stock in exactly one known sector", () => {
    expect(new Set(UNIVERSE_TICKERS).size).toBe(UNIVERSE_TICKERS.length);
    for (const s of SECTORS) expect(UNIVERSE[s.id]?.length).toBeGreaterThan(0);
    for (const t of UNIVERSE_TICKERS) expect(SECTORS.some((s) => s.id === SECTOR_OF[t])).toBe(true);
  });
});

describe("breadth", () => {
  it("counts advancers, decliners, trend and 52-week extremes", () => {
    const b = breadthOf([snap("AAPL", 1.2), snap("MSFT", -0.4, { price: 80, low52: 79 }), snap("NVDA", 0, { avg50: null, avg200: null })]);
    expect(b).toMatchObject({ total: 3, advancers: 1, decliners: 1, unchanged: 1, above50: 1, with50: 2, above200: 0, with200: 2, nearHigh: 2, nearLow: 1 });
  });

  it("weights a sector's move by market value", () => {
    const [tech] = rollUp([snap("AAPL", 2, { marketCap: 3e12 }), snap("AMD", -2, { marketCap: 1e12 })]);
    expect(tech.sectorId).toBe("tech");
    expect(tech.changePct).toBeCloseTo(1);
    expect(tech.stocks[0].ticker).toBe("AAPL");
  });
});

describe("periodReturns", () => {
  it("measures each period from the last close on or before its start", () => {
    const closes: [string, number][] = [
      ["2025-12-26", 90],
      ["2025-12-31", 100],
      ["2026-11-27", 110],
      ["2026-12-22", 118],
      ["2026-12-28", 119],
      ["2026-12-29", 120],
    ];
    const r = periodReturns(closes, "2026-12-29");
    expect(r.d1).toBeCloseTo((120 / 119 - 1) * 100);
    expect(r.w1).toBeCloseTo((120 / 118 - 1) * 100);
    expect(r.m1).toBeCloseTo((120 / 110 - 1) * 100);
    expect(r.ytd).toBeCloseTo(20);
    expect(r.y1).toBeCloseTo((120 / 90 - 1) * 100);
  });

  it("gives null when history does not reach back far enough", () => {
    const r = periodReturns([["2026-12-01", 10], ["2026-12-29", 11]], "2026-12-29");
    expect(r.ytd).toBeNull();
    expect(r.y1).toBeNull();
    expect(r.d1).toBeCloseTo(10);
  });
});

describe("squarify", () => {
  it("fills the box with areas in proportion to value", () => {
    const vals = [6, 6, 4, 3, 2, 2, 1];
    const out = squarify(vals, (v) => v, { x: 0, y: 0, w: 6, h: 4 });
    expect(out).toHaveLength(vals.length);
    const area = out.reduce((s, p) => s + p.w * p.h, 0);
    expect(area).toBeCloseTo(24);
    for (const p of out) {
      expect(p.w * p.h).toBeCloseTo(p.item);
      expect(p.x).toBeGreaterThanOrEqual(-1e-9);
      expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      expect(p.x + p.w).toBeLessThanOrEqual(6 + 1e-9);
      expect(p.y + p.h).toBeLessThanOrEqual(4 + 1e-9);
    }
  });

  it("drops empty values", () => {
    expect(squarify([0, -1, 5], (v) => v, { x: 0, y: 0, w: 1, h: 1 })).toHaveLength(1);
  });

  it("keeps every stock tile inside its sector", () => {
    const o = sampleOverview(new Date("2026-12-29T18:00:00Z"));
    const layout = heatmapLayout(rollUp(o.stocks), 1200, 620, 20);
    expect(layout.flatMap((s) => s.tiles)).toHaveLength(o.stocks.length);
    for (const s of layout) {
      for (const t of s.tiles) {
        expect(t.rect.x).toBeGreaterThanOrEqual(s.rect.x - 1e-6);
        expect(t.rect.y).toBeGreaterThanOrEqual(s.rect.y + 20 - 1e-6);
        expect(t.rect.x + t.rect.w).toBeLessThanOrEqual(s.rect.x + s.rect.w + 1e-6);
        expect(t.rect.y + t.rect.h).toBeLessThanOrEqual(s.rect.y + s.rect.h + 1e-6);
      }
    }
  });
});

describe("heatColor", () => {
  it("is grey at zero and full colour past the cap", () => {
    expect(heatColor(0)).toContain(" 0%");
    expect(heatColor(5)).toContain("#15803d 100%");
    expect(heatColor(-5)).toContain("#b91c1c 100%");
  });
});

describe("economic calendar", () => {
  it("has the January 2027 jobs report, CPI and Fed decision on their official dates", () => {
    const jan = eventsBetween("2027-01-01", "2027-01-31");
    const find = (name: string) => jan.filter((e) => e.name.startsWith(name));
    expect(find("Jobs report").map((e) => [e.date, e.time, e.period])).toEqual([["2027-01-08", "08:30", "December 2026"]]);
    expect(find("Consumer price index").map((e) => e.date)).toEqual(["2027-01-13"]);
    expect(find("Fed rate decision").map((e) => e.date)).toEqual(["2027-01-27"]);
    expect(find("GDP").map((e) => e.period)).toEqual(["Q4 2026, advance estimate"]);
    expect(find("Trade balance").map((e) => e.period)).toEqual(["November 2026"]);
    expect(jan.some((e) => e.kind === "holiday" && e.date === "2027-01-18")).toBe(true);
  });

  it("puts Fed minutes three weeks after a decision and skips the October strategy meeting", () => {
    const all = eventsBetween("2027-01-01", "2027-12-31");
    expect(all.some((e) => e.name === "Fed minutes" && e.date === "2027-02-17")).toBe(true);
    expect(all.some((e) => e.name.startsWith("Fed rate decision") && e.date === "2027-10-27")).toBe(false);
    expect(all.filter((e) => e.name.startsWith("Fed rate decision"))).toHaveLength(7);
  });

  it("moves jobless claims off Thanksgiving", () => {
    const claims = eventsBetween("2027-11-20", "2027-11-30").filter((e) => e.name === "Weekly jobless claims");
    expect(claims.map((e) => e.date)).toEqual(["2027-11-24"]);
  });

  it("lists upcoming events in order with extra rows merged in", () => {
    const ev = upcomingEvents("2026-12-30", 10, [{ date: "2027-01-06", time: "", name: "reports earnings", importance: "medium", kind: "earnings", ticker: "AAPL" }]);
    expect(ev[0]).toMatchObject({ date: "2026-12-30", name: "Fed minutes (December meeting)" });
    expect(ev.map((e) => e.date)).toEqual([...ev.map((e) => e.date)].sort());
    expect(ev.some((e) => e.ticker === "AAPL")).toBe(true);
    expect(byDay(ev)[0].date).toBe("2026-12-30");
    expect(calendarForPrompt(ev)).toContain("2027-01-08 8:30 AM ET: Jobs report");
  });

  it("formats times", () => {
    expect(timeLabel("08:30")).toBe("8:30 AM ET");
    expect(timeLabel("14:00")).toBe("2:00 PM ET");
    expect(timeLabel("12:00")).toBe("12:00 PM ET");
    expect(timeLabel("")).toBe("All day");
  });
});
