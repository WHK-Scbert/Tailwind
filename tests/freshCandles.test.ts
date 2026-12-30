// Stored candles must catch up on their own: without the scheduler nothing else adds new days.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const getDailyCandles = vi.fn();
vi.mock("../lib/data/composite", () => ({ getProvider: () => ({ name: "mock", getDailyCandles }) }));

import { getDb, useTestDb } from "../lib/db";
import { candles, stocks } from "../lib/db/schema";
import { ensureFreshCandles, expectedLastBar } from "../lib/data/cache";

beforeAll(async () => {
  await useTestDb();
});

const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, volume: 1 });

describe("expectedLastBar", () => {
  it("expects today's bar once the market has opened on a weekday", () => {
    expect(expectedLastBar("AAPL", new Date("2026-12-29T15:00:00Z"))).toBe("2026-12-29"); // Tue 10:00 ET
  });
  it("expects the previous weekday before the open and at weekends", () => {
    expect(expectedLastBar("AAPL", new Date("2026-12-29T13:00:00Z"))).toBe("2026-12-28"); // Tue 08:00 ET
    expect(expectedLastBar("AAPL", new Date("2026-12-28T13:00:00Z"))).toBe("2026-12-25"); // Mon 08:00 ET
    expect(expectedLastBar("AAPL", new Date("2026-12-27T18:00:00Z"))).toBe("2026-12-25"); // Sunday
  });
  it("expects today for a cryptocurrency", () => {
    expect(expectedLastBar("BTC-USD", new Date("2026-12-27T18:00:00Z"))).toBe("2026-12-27");
  });
});

describe("ensureFreshCandles", () => {
  it("fills the missing days once, then waits before asking the provider again", async () => {
    const db = await getDb();
    const [st] = await db.insert(stocks).values({ ticker: "STUCK", name: "Stuck Inc", addedAt: new Date().toISOString(), sortOrder: 0 }).returning();
    await db.insert(candles).values([bar("2020-12-16", 10), bar("2020-12-17", 11)].map((c) => ({ stockId: st.id, ...c })));
    const today = new Date().toISOString().slice(0, 10);
    getDailyCandles.mockResolvedValue([bar("2020-12-17", 11), bar(today, 12)]);

    expect(await ensureFreshCandles(st.id, "STUCK")).toBe(true);
    const rows = await db.select().from(candles).where(eq(candles.stockId, st.id)).orderBy(candles.date);
    expect(rows.at(-1)).toMatchObject({ date: today, close: 12 });

    // Still behind (provider gave nothing new), but checked a moment ago: no second call.
    await db.delete(candles).where(eq(candles.date, today));
    getDailyCandles.mockClear();
    expect(await ensureFreshCandles(st.id, "STUCK")).toBe(false);
    expect(getDailyCandles).not.toHaveBeenCalled();
  });

  it("keeps the stored candles when the provider fails", async () => {
    const db = await getDb();
    const [st] = await db.insert(stocks).values({ ticker: "DOWN", name: "Down Inc", addedAt: new Date().toISOString(), sortOrder: 1 }).returning();
    await db.insert(candles).values({ stockId: st.id, ...bar("2020-12-17", 5) });
    getDailyCandles.mockRejectedValue(new Error("rate limited"));
    expect(await ensureFreshCandles(st.id, "DOWN")).toBe(false);
    expect(await db.select().from(candles).where(eq(candles.stockId, st.id))).toHaveLength(1);
  });
});
