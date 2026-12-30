// Sends a fired price alert by email (Resend) and browser push (Web Push with VAPID keys),
// and stores each account's choice of channels. Server only.
import { eq, inArray } from "drizzle-orm";
import { sendNotification, type WebPushError } from "web-push";
import { getDb } from "../db";
import { alertSettings, pushSubscriptions, users } from "../db/schema";
import { BadRequestError } from "../errors";
import { alertEmail, alertPush } from "./message";
import type { FiredAlert, NotifySettingsView } from "./types";

// ---------- configuration ----------

/** The public address of the site, for links in emails. */
export function siteUrl(): string | null {
  const raw = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return raw ? raw.replace(/\/+$/, "") : null;
}

export const emailReady = () => Boolean(process.env.RESEND_API_KEY);

function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || siteUrl() || "mailto:alerts@example.com" };
}

export const pushKey = () => vapid()?.publicKey ?? null;

// ---------- per-account settings ----------

const DEFAULTS = { email: true, push: false };

async function settingsFor(userIds: number[]) {
  const map = new Map<number, { email: boolean; push: boolean }>();
  if (!userIds.length) return map;
  const rows = await (await getDb()).select().from(alertSettings).where(inArray(alertSettings.userId, userIds));
  for (const r of rows) map.set(r.userId, { email: r.email, push: r.push });
  return map;
}

export async function getNotifySettings(userId: number): Promise<NotifySettingsView> {
  const db = await getDb();
  const [s, [u], devices] = await Promise.all([
    settingsFor([userId]),
    db.select({ email: users.email }).from(users).where(eq(users.id, userId)),
    db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)),
  ]);
  return { ...(s.get(userId) ?? DEFAULTS), address: u?.email ?? null, emailReady: emailReady(), pushKey: pushKey(), pushDevices: devices.length };
}

export async function saveNotifySettings(userId: number, input: { email?: unknown; push?: unknown }) {
  const cur = (await settingsFor([userId])).get(userId) ?? DEFAULTS;
  const next = {
    email: typeof input.email === "boolean" ? input.email : cur.email,
    push: typeof input.push === "boolean" ? input.push : cur.push,
  };
  const updatedAt = new Date().toISOString();
  await (await getDb())
    .insert(alertSettings)
    .values({ userId, ...next, updatedAt })
    .onConflictDoUpdate({ target: alertSettings.userId, set: { ...next, updatedAt } });
}

/** Stores a browser's push subscription for this account. A browser moves to the account that subscribed last. */
export async function savePushSubscription(userId: number, sub: unknown) {
  const s = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = typeof s?.endpoint === "string" ? s.endpoint : "";
  const p256dh = typeof s?.keys?.p256dh === "string" ? s.keys.p256dh : "";
  const auth = typeof s?.keys?.auth === "string" ? s.keys.auth : "";
  if (!/^https:\/\/\S{10,2000}$/.test(endpoint) || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
    throw new BadRequestError("That is not a valid push subscription.");
  }
  const db = await getDb();
  const devices = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  if (devices.length >= 20) throw new BadRequestError("Push is already on in 20 browsers. Turn it off in one first.");
  const createdAt = new Date().toISOString();
  await db
    .insert(pushSubscriptions)
    .values({ userId, endpoint, p256dh, auth, createdAt })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh, auth, createdAt } });
}

export async function removePushSubscription(userId: number, endpoint: string) {
  const db = await getDb();
  const rows = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
  if (rows[0]?.userId === userId) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, rows[0].id));
}

// ---------- senders ----------

async function sendEmail(to: string, list: FiredAlert[]) {
  const radar = siteUrl();
  const msg = alertEmail(list, radar ? `${radar}/radar` : null);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.ALERT_EMAIL_FROM || "Tailwind <onboarding@resend.dev>", to: [to], subject: msg.subject, text: msg.text, html: msg.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`email service answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/** Sends to every browser of the account. Drops a subscription the push service says has expired. */
async function sendPush(userId: number, list: FiredAlert[]): Promise<number> {
  const keys = vapid();
  if (!keys) return 0;
  const db = await getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  const payload = JSON.stringify(alertPush(list));
  const gone: number[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { vapidDetails: keys, TTL: 6 * 3600, urgency: "high", timeout: 10_000 });
        sent++;
      } catch (e) {
        const code = (e as WebPushError).statusCode;
        if (code === 404 || code === 410) gone.push(s.id);
        else console.error(`[alerts] push to account ${userId} failed: ${(e as Error).message}`);
      }
    }),
  );
  if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone));
  return sent;
}

export interface Delivery {
  emails: number;
  pushes: number;
  errors: string[];
}

export type Notifier = (userId: number, list: FiredAlert[], channels: { email: string | null; push: boolean }) => Promise<{ email: boolean; pushes: number }>;

const realNotifier: Notifier = async (userId, list, ch) => {
  const [email, pushes] = await Promise.allSettled([ch.email ? sendEmail(ch.email, list).then(() => true) : Promise.resolve(false), ch.push ? sendPush(userId, list) : Promise.resolve(0)]);
  // Report a failed email, but only after the push messages went out.
  if (email.status === "rejected") throw email.reason;
  if (pushes.status === "rejected") throw pushes.reason;
  return { email: email.value, pushes: pushes.value };
};

/**
 * Tells each account about its alerts that just fired, by the channels it chose.
 * Account 0 (data from before accounts existed) has no address, so it gets nothing.
 * A failed send is logged and reported; it never undoes the "triggered" mark, so nobody is told twice.
 */
export async function deliver(fired: FiredAlert[], notifier: Notifier = realNotifier): Promise<Delivery> {
  const out: Delivery = { emails: 0, pushes: 0, errors: [] };
  const byUser = new Map<number, FiredAlert[]>();
  for (const a of fired) {
    if (!a.userId) continue;
    let l = byUser.get(a.userId);
    if (!l) byUser.set(a.userId, (l = []));
    l.push(a);
  }
  if (!byUser.size) return out;
  const ids = [...byUser.keys()];
  const [prefs, addrs] = await Promise.all([settingsFor(ids), (await getDb()).select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, ids))]);
  const addrBy = new Map(addrs.map((u) => [u.id, u.email]));
  const canEmail = notifier !== realNotifier || emailReady();
  const canPush = notifier !== realNotifier || vapid() !== null;
  await Promise.all(
    [...byUser].map(async ([userId, list]) => {
      const p = prefs.get(userId) ?? DEFAULTS;
      const channels = { email: p.email && canEmail ? (addrBy.get(userId) ?? null) : null, push: p.push && canPush };
      if (!channels.email && !channels.push) return;
      try {
        const r = await notifier(userId, list, channels);
        if (r.email) out.emails++;
        out.pushes += r.pushes;
      } catch (e) {
        const msg = `account ${userId}: ${(e as Error).message}`;
        console.error(`[alerts] ${msg}`);
        out.errors.push(msg);
      }
    }),
  );
  return out;
}

/** A sample message to the signed-in account, so the person can check that email and push arrive. */
export async function sendTest(userId: number): Promise<Delivery> {
  const sample: FiredAlert = { id: 0, userId, ticker: "TEST", direction: "above", level: 100, price: 100.5, note: "This is a test from Tailwind. Real alerts look like this." };
  return deliver([sample]);
}
