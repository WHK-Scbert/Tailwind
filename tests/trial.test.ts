// The free trial, yearly prices and the refund window.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";

const who = vi.hoisted(() => ({ id: 0 }));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (!who.id) throw new Error("outside a request");
    return new Headers({ "x-tw-user": String(who.id) });
  },
}));

import { getDb, useTestDb } from "../lib/db";
import { users } from "../lib/db/schema";
import { accountById, createUser, currentPlan, inRefundWindow, requestPlan, requestRefund, startTrial, trialActive } from "../lib/auth/users";
import { planOfPrice } from "../lib/billing/stripe";
import { PLANS, REFUND_DAYS, TRIAL, monthsFree, yearlyPerMonth } from "../lib/plans";

const DAY = 86400_000;
const password = "test-only-password-1";

beforeAll(async () => {
  await useTestDb();
  // On a local install the first account becomes the owner; take that seat first.
  await createUser({ email: "owner-trial@example.com", password });
});

describe("prices", () => {
  it("yearly plans are two months free", () => {
    expect(PLANS.plus.yearlyUsd).toBe(120);
    expect(PLANS.pro.yearlyUsd).toBe(290);
    expect(monthsFree(PLANS.plus)).toBe(2);
    expect(monthsFree(PLANS.pro)).toBe(2);
    expect(monthsFree(PLANS.free)).toBe(0);
    expect(yearlyPerMonth(PLANS.plus)).toBe(10);
    expect(yearlyPerMonth(PLANS.pro)).toBe(24.17);
  });

  it("knows which plan and period a Stripe price is for", () => {
    const price = (p: Partial<Stripe.Price>) => ({ id: "price_x", lookup_key: null, metadata: {}, recurring: { interval: "month" }, ...p }) as unknown as Stripe.Price;
    expect(planOfPrice(price({ lookup_key: "tailwind_plus_monthly" }), {})).toEqual({ plan: "plus", interval: "month" });
    expect(planOfPrice(price({ lookup_key: "tailwind_pro_yearly", recurring: { interval: "year" } as Stripe.Price.Recurring }), {})).toEqual({ plan: "pro", interval: "year" });
    expect(planOfPrice(price({ id: "price_env" }), { STRIPE_PRICE_PLUS_YEARLY: "price_env" })).toEqual({ plan: "plus", interval: "year" });
    expect(planOfPrice(price({ metadata: { plan: "pro" }, recurring: { interval: "year" } as Stripe.Price.Recurring }), {})).toEqual({ plan: "pro", interval: "year" });
    expect(planOfPrice(price({ lookup_key: "someone_else" }), {})).toBeNull();
    expect(planOfPrice(undefined, {})).toBeNull();
  });
});

describe("free trial", () => {
  it("is active only on Free and before it ends", () => {
    const now = Date.now();
    const later = new Date(now + DAY).toISOString();
    expect(trialActive({ plan: "free", trialEndsAt: later }, now)).toBe(true);
    expect(trialActive({ plan: "free", trialEndsAt: new Date(now - 1).toISOString() }, now)).toBe(false);
    expect(trialActive({ plan: "free", trialEndsAt: null }, now)).toBe(false);
    expect(trialActive({ plan: "pro", trialEndsAt: later }, now)).toBe(false);
  });

  it("gives a new account the trial plan for a week, once", async () => {
    const a = await createUser({ email: "trial@example.com", password });
    expect(a.plan).toBe("free");
    expect(a.trialAvailable).toBe(true);
    const t = await startTrial(a.id);
    expect(t?.plan).toBe(TRIAL.plan);
    expect(t?.onTrial).toBe(true);
    expect(t?.trialAvailable).toBe(false);
    const days = (Date.parse(t!.trialEndsAt!) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(TRIAL.days - 0.01);
    expect(days).toBeLessThanOrEqual(TRIAL.days);

    // A second start changes nothing.
    const again = await startTrial(a.id, Date.now() + 30 * DAY);
    expect(again?.trialEndsAt).toBe(t?.trialEndsAt);

    who.id = a.id;
    expect((await currentPlan()).id).toBe(TRIAL.plan);
    who.id = 0;
  });

  it("falls back to Free when it ends", async () => {
    const a = await createUser({ email: "trial-ended@example.com", password });
    await startTrial(a.id, Date.now() - (TRIAL.days + 1) * DAY);
    const after = await accountById(a.id);
    expect(after?.plan).toBe("free");
    expect(after?.onTrial).toBe(false);
    expect(after?.trialAvailable).toBe(false);
  });

  it("ends when the account chooses Free", async () => {
    const a = await createUser({ email: "trial-quit@example.com", password });
    await startTrial(a.id);
    who.id = a.id;
    const after = await requestPlan("free");
    who.id = 0;
    expect(after.plan).toBe("free");
    expect(after.onTrial).toBe(false);
  });

  it("is not given to an account that has paid", async () => {
    const a = await createUser({ email: "trial-paid@example.com", password });
    await (await getDb()).update(users).set({ stripeCustomerId: "cus_test" }).where(eq(users.id, a.id));
    const t = await startTrial(a.id);
    expect(t?.onTrial).toBe(false);
    expect(t?.plan).toBe("free");
  });
});

describe("refunds", () => {
  it("are open for the first 30 days of a subscription", () => {
    const now = Date.now();
    expect(inRefundWindow(new Date(now - (REFUND_DAYS - 1) * DAY).toISOString(), now)).toBe(true);
    expect(inRefundWindow(new Date(now - (REFUND_DAYS + 1) * DAY).toISOString(), now)).toBe(false);
    expect(inRefundWindow(null, now)).toBe(false);
  });

  it("can be asked for once, inside the window", async () => {
    const a = await createUser({ email: "refund@example.com", password });
    const db = await getDb();
    who.id = a.id;
    await expect(requestRefund()).rejects.toThrow(/first 30 days/);

    await db
      .update(users)
      .set({ plan: "plus", stripeCustomerId: "cus_r", stripeSubscriptionId: "sub_r", subscribedAt: new Date(Date.now() - 3 * DAY).toISOString() })
      .where(eq(users.id, a.id));
    expect((await accountById(a.id))?.refundable).toBe(true);
    const asked = await requestRefund();
    expect(asked.refundRequestedAt).toBeTruthy();
    expect(asked.refundable).toBe(false);

    const late = await createUser({ email: "refund-late@example.com", password });
    await db
      .update(users)
      .set({ plan: "plus", stripeCustomerId: "cus_l", stripeSubscriptionId: "sub_l", subscribedAt: new Date(Date.now() - 40 * DAY).toISOString() })
      .where(eq(users.id, late.id));
    who.id = late.id;
    await expect(requestRefund()).rejects.toThrow(/first 30 days/);
    who.id = 0;
  });
});
