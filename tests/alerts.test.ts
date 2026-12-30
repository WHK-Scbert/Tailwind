// Price alerts that fire send email and push once, by the channels each account chose.
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, useTestDb } from "../lib/db";
import { priceAlerts, pushSubscriptions, quotes, stocks, users } from "../lib/db/schema";
import { checkAlerts } from "../lib/alerts/check";
import { claimAlerts, crossed } from "../lib/alerts/claim";
import { getNotifySettings, saveNotifySettings, savePushSubscription, removePushSubscription, type Notifier } from "../lib/alerts/notify";
import { alertEmail, alertPush, alertSubject } from "../lib/alerts/message";
import type { FiredAlert } from "../lib/alerts/types";

let aapl = 0;
let btc = 0;

beforeAll(async () => {
  await useTestDb();
  const db = await getDb();
  const now = new Date().toISOString();
  await db.insert(users).values([
    { id: 1, email: "one@example.com", name: "One", passwordHash: "x", createdAt: now },
    { id: 2, email: "two@example.com", name: "Two", passwordHash: "x", createdAt: now },
  ]);
  const rows = await db
    .insert(stocks)
    .values([
      { ticker: "AAPL", name: "Apple", addedAt: now, sortOrder: 0 },
      { ticker: "BTC-USD", name: "Bitcoin", addedAt: now, sortOrder: 1 },
    ])
    .returning();
  aapl = rows[0].id;
  btc = rows[1].id;
  await db.insert(quotes).values([
    { stockId: aapl, price: 200, changePct: 1, fetchedAt: now },
    { stockId: btc, price: 90000, changePct: -2, fetchedAt: now },
  ]);
});

function recorder() {
  const calls: { userId: number; tickers: string[]; email: string | null; push: boolean }[] = [];
  const notifier: Notifier = async (userId, list, ch) => {
    calls.push({ userId, tickers: list.map((a) => a.ticker), email: ch.email, push: ch.push });
    return { email: Boolean(ch.email), pushes: ch.push ? 1 : 0 };
  };
  return { calls, notifier };
}

describe("price alert checks", () => {
  it("knows when a level is reached", () => {
    expect(crossed("above", 100, 100)).toBe(true);
    expect(crossed("above", 100, 99.99)).toBe(false);
    expect(crossed("below", 100, 100)).toBe(true);
    expect(crossed("below", 100, 100.01)).toBe(false);
  });

  it("fires each reached alert once and sends it by the account's channels", async () => {
    const db = await getDb();
    const now = new Date().toISOString();
    await saveNotifySettings(2, { email: false, push: true });
    await db.insert(priceAlerts).values([
      { stockId: aapl, direction: "above", price: 190, note: "breakout", createdAt: now, userId: 1 },
      { stockId: aapl, direction: "above", price: 250, note: null, createdAt: now, userId: 1 },
      { stockId: btc, direction: "below", price: 95000, note: null, createdAt: now, userId: 1 },
      { stockId: btc, direction: "below", price: 95000, note: null, createdAt: now, userId: 2 },
      { stockId: aapl, direction: "below", price: 300, note: null, createdAt: now, userId: 0 },
    ]);

    const first = recorder();
    const r = await checkAlerts({ notifier: first.notifier });
    expect(r.fired).toBe(4);
    expect(r.waiting).toBe(1);
    expect(r.delivery).toEqual({ emails: 1, pushes: 1, errors: [] });
    const byUser = Object.fromEntries(first.calls.map((c) => [c.userId, c]));
    // Account 1: email on by default, push off. Both its alerts go in one message.
    expect(byUser[1]).toEqual({ userId: 1, tickers: ["AAPL", "BTC-USD"], email: "one@example.com", push: false });
    expect(byUser[2]).toEqual({ userId: 2, tickers: ["BTC-USD"], email: null, push: true });
    // Account 0 (data from before accounts) is marked but has nobody to tell.
    expect(byUser[0]).toBeUndefined();

    const second = recorder();
    const again = await checkAlerts({ notifier: second.notifier });
    expect(again.fired).toBe(0);
    expect(second.calls).toHaveLength(0);

    const waiting = await db.select().from(priceAlerts).where(eq(priceAlerts.price, 250));
    expect(waiting[0].triggeredAt).toBeNull();
  });

  it("never claims an alert twice", async () => {
    const db = await getDb();
    const [row] = await db.insert(priceAlerts).values({ stockId: aapl, direction: "above", price: 1, note: null, createdAt: new Date().toISOString(), userId: 1 }).returning();
    const prices = new Map([[aapl, { price: 200 }]]);
    const [a, b] = await Promise.all([claimAlerts([row.id], prices), claimAlerts([row.id], prices)]);
    expect(a.length + b.length).toBe(1);
    expect((a[0] ?? b[0]).price).toBe(200);
  });

  it("reports a failed send without firing the alert again", async () => {
    const db = await getDb();
    await db.insert(priceAlerts).values({ stockId: aapl, direction: "above", price: 2, note: null, createdAt: new Date().toISOString(), userId: 1 });
    const r = await checkAlerts({
      notifier: async () => {
        throw new Error("mail server down");
      },
    });
    expect(r.fired).toBe(1);
    expect(r.delivery.errors[0]).toContain("mail server down");
    expect((await checkAlerts({ notifier: recorder().notifier })).fired).toBe(0);
  });
});

describe("notification settings", () => {
  it("stores channels and browsers per account", async () => {
    await saveNotifySettings(1, { email: false });
    let s = await getNotifySettings(1);
    expect(s).toMatchObject({ email: false, push: false, address: "one@example.com", pushDevices: 0 });
    const sub = { endpoint: "https://push.example.com/abc123456789", keys: { p256dh: "BKey", auth: "auth" } };
    await savePushSubscription(1, sub);
    await savePushSubscription(1, sub); // the same browser again replaces its row
    s = await getNotifySettings(1);
    expect(s.pushDevices).toBe(1);
    await removePushSubscription(2, sub.endpoint); // another account cannot remove it
    expect((await getNotifySettings(1)).pushDevices).toBe(1);
    await removePushSubscription(1, sub.endpoint);
    expect(await (await getDb()).select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("refuses a malformed subscription", async () => {
    await expect(savePushSubscription(1, { endpoint: "http://x", keys: { p256dh: "a", auth: "b" } })).rejects.toThrow("valid push subscription");
    await expect(savePushSubscription(1, null)).rejects.toThrow();
  });
});

describe("alert messages", () => {
  const a: FiredAlert = { id: 7, userId: 1, ticker: "AAPL", direction: "above", level: 190, price: 201.5, note: "<b>breakout</b>" };
  const b: FiredAlert = { id: 8, userId: 1, ticker: "TSLA", direction: "below", level: 300, price: 299, note: null };

  it("says what happened", () => {
    expect(alertSubject([a])).toBe("AAPL is above 190.00");
    expect(alertSubject([a, b])).toBe("2 price alerts fired: AAPL, TSLA");
    const m = alertEmail([a], "https://t.example.com/radar");
    expect(m.text).toContain("AAPL rose to 201.50, at or above your level of 190.00.");
    expect(m.text).toContain("https://t.example.com/radar");
    // The note is the person's own text: escaped in HTML.
    expect(m.html).toContain("&lt;b&gt;breakout&lt;/b&gt;");
    expect(m.html).not.toContain("<b>breakout");
    expect(alertPush([b])).toMatchObject({ title: "TSLA is below 300.00", url: "/radar", tag: "alert-8" });
  });
});
