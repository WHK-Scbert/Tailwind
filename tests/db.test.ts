// Runs the real queries against an in-memory Postgres (PGlite), the same SQL Neon runs.
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, resolveLocalDbPath, useTestDb } from "../lib/db";
import { candles, quotes, stocks } from "../lib/db/schema";
import { DEFAULT_FACTORS, seedDefaults } from "../lib/db/seed";
import { logUsage } from "../lib/ai/client";
import { monthToDateUsd, usageSummary } from "../lib/ai/budget";
import { getStockByTicker } from "../lib/data/cache";
import { removeStock } from "../lib/portfolio";
import { activeFactors, exposuresFor, lastDataUpdate, portfolio, saveExposures } from "../lib/queries";
import { getRaw, getSettings, setRaw, setSetting } from "../lib/settings";
import { deleteTeamDoc, listTeamStore, saveTeamDoc } from "../lib/team/store";
import { DEFAULT_TEAM, type RunState } from "../lib/team/types";

beforeAll(async () => {
  await useTestDb();
});

async function addStock(ticker: string, sortOrder: number) {
  const db = await getDb();
  const [row] = await db.insert(stocks).values({ ticker, name: `${ticker} Inc`, addedAt: new Date().toISOString(), sortOrder }).returning();
  return row;
}

describe("database", () => {
  it("seeds defaults once and keeps edits", async () => {
    expect((await activeFactors()).map((f) => f.name)).toEqual(DEFAULT_FACTORS.map((f) => f.name));
    await setSetting("monthlyBudgetUsd", 42);
    await seedDefaults(await getDb());
    expect((await getSettings()).monthlyBudgetUsd).toBe(42);
    expect(await activeFactors()).toHaveLength(DEFAULT_FACTORS.length);
  });

  it("stores raw settings as JSON", async () => {
    expect(await getRaw("nope")).toBeNull();
    await setRaw("k", { a: [1, 2] });
    await setRaw("k", { a: [3] });
    expect(await getRaw("k")).toEqual({ a: [3] });
  });

  it("returns usage aggregates as numbers", async () => {
    await logUsage("chat", "claude-opus-5-5", { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0 });
    await logUsage("chat", "claude-opus-5-5", { inputTokens: 2000, outputTokens: 100, cacheReadTokens: 10, cacheWriteTokens: 0, webSearches: 0 });
    const u = await usageSummary();
    expect(u.rowCount).toBe(2);
    expect(u.byJob).toHaveLength(1);
    expect(u.byJob[0].runs).toBe(2);
    expect(u.byJob[0].inputTokens).toBe(3000);
    expect(u.byJob[0].cacheReadTokens).toBe(10);
    expect(typeof u.byJob[0].costUsd).toBe("number");
    expect(u.byDay[0].outputTokens).toBe(600);
    const mtd = await monthToDateUsd();
    expect(mtd).toBeGreaterThan(0);
    expect(mtd).toBeCloseTo(u.byJob[0].costUsd, 10);
  });

  it("replaces exposures and reads the portfolio", async () => {
    const a = await addStock("AAA", 2);
    const b = await addStock("BBB", 1);
    await saveExposures(a.id, [
      { factor: "tech", weight: 0.4 },
      { factor: "AI", weight: 2 },
      { factor: "AI", weight: 0.9, reason: "last one wins" },
      { factor: "No such factor", weight: 1 },
      { factor: "Energy", weight: 0 },
    ]);
    expect((await exposuresFor(a.id)).map((e) => [e.factor, e.weight, e.reason])).toEqual([
      ["AI", 0.9, "last one wins"],
      ["Tech", 0.4, null],
    ]);
    await saveExposures(a.id, [{ factor: "Energy", weight: 0.5 }]);
    expect((await exposuresFor(a.id)).map((e) => e.factor)).toEqual(["Energy"]);

    const db = await getDb();
    await db.insert(quotes).values([
      { stockId: a.id, price: 10, changePct: 1, fetchedAt: "2026-01-01T00:00:00.000Z" },
      { stockId: a.id, price: 11, changePct: 2, fetchedAt: "2026-01-02T00:00:00.000Z" },
    ]);
    const today = new Date().toISOString().slice(0, 10);
    await db.insert(candles).values({ stockId: a.id, date: today, open: 1, high: 2, low: 1, close: 1.5, volume: 3_000_000_000 });
    const items = await portfolio();
    expect(items.map((i) => i.stock.ticker)).toEqual(["BBB", "AAA"]);
    expect(items[1].quote?.price).toBe(11);
    expect(items[1].spark).toEqual([1.5]);
    expect(items[0].quote).toBeNull();
    expect(await lastDataUpdate()).toBe("2026-01-02T00:00:00.000Z");
    expect(b.id).not.toBe(a.id);
  });

  it("removes a stock with everything attached to it", async () => {
    const a = (await getStockByTicker("aaa"))!;
    expect(await removeStock("AAA")).toBe(true);
    expect(await removeStock("AAA")).toBe(false);
    const db = await getDb();
    expect(await db.select().from(quotes).where(eq(quotes.stockId, a.id))).toHaveLength(0);
    expect(await exposuresFor(a.id)).toHaveLength(0);
    expect((await portfolio()).map((i) => i.stock.ticker)).toEqual(["BBB"]);
  });

  it("keeps teams and runs", async () => {
    const team = { ...DEFAULT_TEAM, id: "team-1", name: "Mine", builtin: true };
    await saveTeamDoc("team", team);
    await saveTeamDoc("team", { ...team, name: "Renamed" });
    const run = (id: string, startedAt: string): RunState => ({
      id,
      teamId: team.id,
      teamName: team.name,
      team,
      goal: `goal ${id}`,
      startedAt,
      phase: "done",
      round: 1,
      approach: "",
      rounds: {},
      reviews: [],
      report: "The briefing.",
      costUsd: 0.5,
    });
    await saveTeamDoc("run", run("run-old", "2026-01-01T00:00:00.000Z"));
    await saveTeamDoc("run", run("run-new", "2026-02-01T00:00:00.000Z"));
    const store = await listTeamStore();
    expect(store.teams.map((t) => [t.id, t.name, t.builtin])).toEqual([["team-1", "Renamed", false]]);
    expect(store.runs.map((r) => r.id)).toEqual(["run-new", "run-old"]);
    expect(store.runs[0].report).toBe("The briefing.");
    await deleteTeamDoc("team", "team-1");
    expect((await listTeamStore()).teams).toHaveLength(0);
    await expect(saveTeamDoc("run", { id: "bad id!", team })).rejects.toThrow(/id must be/);
    await expect(saveTeamDoc("team", { id: "x", agents: [] })).rejects.toThrow(/no usable agents/);
  });
});

describe("resolveLocalDbPath", () => {
  it("maps an old SQLite path to a PGlite folder", () => {
    expect(resolveLocalDbPath("file:./data/market-pulse.db")).toMatch(/data[\\/]market-pulse\.pglite$/);
    expect(resolveLocalDbPath(":memory:")).toBe(":memory:");
    expect(resolveLocalDbPath("")).toMatch(/market-pulse\.pglite$/);
  });
});
