// The AI cap: the owner is never stopped; other accounts stop hard unless they have bought requests.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const who = vi.hoisted(() => ({ id: 0 }));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (!who.id) throw new Error("outside a request");
    return new Headers({ "x-tw-user": String(who.id) });
  },
}));

import { getDb, useTestDb } from "../lib/db";
import { aiUsage, users } from "../lib/db/schema";
import { assertBudget } from "../lib/ai/budget";
import { PlanLimitError, accountById, aiUsedToday, createUser, grantAiPack } from "../lib/auth/users";
import { PLANS, canBuyAiPack } from "../lib/plans";
import { getSettings } from "../lib/settings";

const ids = { owner: 0, pro: 0, free: 0 };

async function make(name: keyof typeof ids, plan: string) {
  const a = await createUser({ email: `${name}-cap@example.com`, password: "test-only-password-1", name });
  await (await getDb()).update(users).set({ plan }).where(eq(users.id, a.id));
  ids[name] = a.id;
}
const credits = async (id: number) => (await accountById(id))?.aiCredits;

beforeAll(async () => {
  await useTestDb();
  await make("owner", "owner");
  await make("pro", "pro");
  await make("free", "free");
});

describe("AI cap", () => {
  it("only Plus and Pro may buy extra requests", () => {
    expect(canBuyAiPack("free")).toBe(false);
    expect(canBuyAiPack("plus")).toBe(true);
    expect(canBuyAiPack("pro")).toBe(true);
    expect(canBuyAiPack("owner")).toBe(false);
  });

  it("stops a free account at its daily allowance", async () => {
    who.id = ids.free;
    for (let i = 0; i < PLANS.free.aiPerDay; i++) await assertBudget();
    await expect(assertBudget()).rejects.toBeInstanceOf(PlanLimitError);
  });

  it("adds a paid pack once per checkout session", async () => {
    expect(await grantAiPack("cs_test_one", ids.pro, 3)).toBe(true);
    expect(await grantAiPack("cs_test_one", ids.pro, 3)).toBe(false);
    expect(await credits(ids.pro)).toBe(3);
    expect(await grantAiPack("cs_test_bad", 0, 3)).toBe(false);
    expect(await grantAiPack("cs_test_bad", ids.pro, -1)).toBe(false);
  });

  it("past the site budget: the owner runs without being asked, others spend bought requests, then stop", async () => {
    const cap = (await getSettings()).monthlyBudgetUsd;
    await (await getDb()).insert(aiUsage).values({ job: "test", model: "test", estCostUsd: cap + 1, runAt: new Date().toISOString() });

    who.id = ids.owner;
    await expect(assertBudget()).resolves.toBeUndefined();
    await expect(assertBudget(false)).resolves.toBeUndefined();

    who.id = ids.pro;
    const usedBefore = await aiUsedToday(ids.pro);
    for (let i = 0; i < 3; i++) await assertBudget();
    expect(await credits(ids.pro)).toBe(0);
    // Bought requests do not use up the day's allowance.
    expect(await aiUsedToday(ids.pro)).toBe(usedBefore);
    const stopped = await assertBudget().catch((e) => e);
    expect(stopped).toBeInstanceOf(PlanLimitError);
    expect(String(stopped.message)).toContain("Buy more AI requests");
    expect(await credits(ids.pro)).toBe(0);
  });
});
