// Stripe billing for the Plus and Pro plans: Checkout for the first payment, the customer
// portal for cards and cancelling, and a webhook that keeps `users.plan` in step with the
// subscription. Stripe is the source of truth: the plan only changes when Stripe says so.
// Keys come from the environment (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET). Server only.
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { getDb } from "../db";
import { users } from "../db/schema";
import { BadRequestError } from "../errors";
import { AI_PACK, PLANS, canBuyAiPack, planOf, type BillingInterval, type PlanId } from "../plans";
import { grantAiPack } from "../auth/users";

export type PaidPlan = "plus" | "pro";
const PAID: readonly PaidPlan[] = ["plus", "pro"];
export const isPaidPlan = (v: unknown): v is PaidPlan => PAID.includes(v as PaidPlan);

/** Tags our Checkout Sessions in the Stripe Dashboard. */
const INTEGRATION_ID = "tailwind-plans-qhzvkmtr";
const INTERVALS: readonly BillingInterval[] = ["month", "year"];
const lookupKey = (plan: PaidPlan, interval: BillingInterval) => `tailwind_${plan}_${interval === "year" ? "yearly" : "monthly"}`;
/** STRIPE_PRICE_PLUS and STRIPE_PRICE_PRO are the monthly prices; STRIPE_PRICE_PLUS_YEARLY and STRIPE_PRICE_PRO_YEARLY the yearly ones. */
const priceEnv = (plan: PaidPlan, interval: BillingInterval) => process.env[`STRIPE_PRICE_${plan.toUpperCase()}${interval === "year" ? "_YEARLY" : ""}`];

export class BillingNotConfiguredError extends Error {
  constructor() {
    super("Online payment is not set up on this site.");
    this.name = "BillingNotConfiguredError";
  }
}

export function billingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
}

let client: Stripe | null = null;
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new BillingNotConfiguredError();
  client ??= new Stripe(key, { maxNetworkRetries: 2 });
  return client;
}

const priceIds = new Map<string, string>();

/**
 * The monthly or yearly price for a plan. Uses the STRIPE_PRICE_* variables when set; otherwise
 * finds the price by its lookup key and creates it the first time. Both prices of a plan share one product.
 */
export async function priceFor(plan: PaidPlan, interval: BillingInterval = "month"): Promise<string> {
  const fromEnv = priceEnv(plan, interval);
  if (fromEnv) return fromEnv;
  const key = lookupKey(plan, interval);
  const cached = priceIds.get(key);
  if (cached) return cached;
  const stripe = getStripe();
  const found = await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 });
  let id = found.data[0]?.id;
  if (!id) {
    const p = PLANS[plan];
    const amount = interval === "year" ? p.yearlyUsd : p.priceUsd;
    if (!amount) throw new BadRequestError(`${p.name} has no ${interval === "year" ? "yearly" : "monthly"} price.`);
    // Reuse the plan's product when the other interval already made one.
    const sibling = await stripe.prices.list({ lookup_keys: INTERVALS.filter((i) => i !== interval).map((i) => lookupKey(plan, i)), limit: 1 });
    const siblingProduct = sibling.data[0]?.product;
    const product = typeof siblingProduct === "string" ? siblingProduct : siblingProduct?.id;
    const price = await stripe.prices.create({
      currency: "usd",
      unit_amount: Math.round(amount * 100),
      recurring: { interval },
      lookup_key: key,
      ...(product ? { product } : { product_data: { name: `Tailwind ${p.name}` } }),
      metadata: { plan, interval },
    });
    id = price.id;
  }
  priceIds.set(key, id);
  return id;
}

/** Which plan a Stripe price pays for, and how often. Null for a price that is not one of ours. */
export function planOfPrice(price: Stripe.Price | undefined, env: Record<string, string | undefined> = process.env): { plan: PaidPlan; interval: BillingInterval } | null {
  if (!price) return null;
  const interval: BillingInterval = price.recurring?.interval === "year" ? "year" : "month";
  for (const plan of PAID) {
    for (const i of INTERVALS) {
      const fromEnv = env[`STRIPE_PRICE_${plan.toUpperCase()}${i === "year" ? "_YEARLY" : ""}`];
      if (price.lookup_key === lookupKey(plan, i) || (fromEnv && price.id === fromEnv)) return { plan, interval: i };
    }
    if (price.metadata?.plan === plan) return { plan, interval };
  }
  return null;
}

async function userRow(userId: number) {
  const [u] = await (await getDb()).select().from(users).where(eq(users.id, userId));
  if (!u) throw new BadRequestError("No such account.");
  return u;
}

async function customerFor(u: { id: number; email: string; name: string; stripeCustomerId: string | null }): Promise<string> {
  if (u.stripeCustomerId) return u.stripeCustomerId;
  const customer = await getStripe().customers.create({ email: u.email, name: u.name, metadata: { user_id: String(u.id) } }, { idempotencyKey: `tw-customer-${u.id}` });
  await (await getDb()).update(users).set({ stripeCustomerId: customer.id }).where(eq(users.id, u.id));
  return customer.id;
}

const LIVE = new Set<Stripe.Subscription.Status>(["active", "trialing", "past_due"]);

/**
 * Starts or changes a paid plan. With no subscription yet: a Checkout page to pay on.
 * With one already running: the subscription moves to the new price and Stripe prorates.
 */
export async function startPlan(userId: number, plan: PaidPlan, origin: string, interval: BillingInterval = "month"): Promise<{ url: string } | { changed: true }> {
  const stripe = getStripe();
  const u = await userRow(userId);
  if (u.plan === "owner") throw new BadRequestError("The owner account has every feature already.");
  const price = await priceFor(plan, interval);

  if (u.stripeSubscriptionId) {
    const sub = await stripe.subscriptions.retrieve(u.stripeSubscriptionId).catch(() => null);
    if (sub && LIVE.has(sub.status)) {
      const item = sub.items.data[0];
      if (item.price.id !== price) {
        await stripe.subscriptions.update(sub.id, { items: [{ id: item.id, price }], cancel_at_period_end: false, metadata: { user_id: String(u.id), plan, interval } });
      }
      await syncSubscription(sub.id);
      return { changed: true };
    }
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(u),
    line_items: [{ price, quantity: 1 }],
    client_reference_id: String(u.id),
    subscription_data: { metadata: { user_id: String(u.id), plan, interval } },
    integration_identifier: INTEGRATION_ID,
    success_url: `${origin}/plans?paid=1`,
    cancel_url: `${origin}/plans`,
  });
  if (!session.url) throw new Error("Stripe returned no checkout page.");
  return { url: session.url };
}

const PACK_KEY = `tailwind_ai_pack_${AI_PACK.requests}`;
let packPriceId: string | null = null;

/** The one-time price of an AI request pack. Uses STRIPE_PRICE_AI_PACK when set; otherwise finds it by lookup key and creates it the first time. */
async function packPrice(): Promise<string> {
  if (process.env.STRIPE_PRICE_AI_PACK) return process.env.STRIPE_PRICE_AI_PACK;
  if (packPriceId) return packPriceId;
  const stripe = getStripe();
  const found = await stripe.prices.list({ lookup_keys: [PACK_KEY], active: true, limit: 1 });
  packPriceId =
    found.data[0]?.id ??
    (
      await stripe.prices.create({
        currency: "usd",
        unit_amount: Math.round(AI_PACK.priceUsd * 100),
        lookup_key: PACK_KEY,
        product_data: { name: `Tailwind ${AI_PACK.requests} AI requests` },
        metadata: { kind: "ai_pack", requests: String(AI_PACK.requests) },
      })
    ).id;
  return packPriceId;
}

/** A Checkout page to buy one pack of extra AI requests. The pack is added by the webhook once Stripe says it is paid. */
export async function startAiPack(userId: number, origin: string): Promise<{ url: string }> {
  const u = await userRow(userId);
  if (!canBuyAiPack(planOf(u.plan).id)) throw new BadRequestError("Extra AI requests are for the Plus and Pro plans.");
  const meta = { user_id: String(u.id), kind: "ai_pack", requests: String(AI_PACK.requests) };
  const session = await getStripe().checkout.sessions.create({
    mode: "payment",
    customer: await customerFor(u),
    line_items: [{ price: await packPrice(), quantity: 1 }],
    client_reference_id: String(u.id),
    metadata: meta,
    payment_intent_data: { metadata: meta },
    integration_identifier: INTEGRATION_ID,
    success_url: `${origin}/plans?pack=1`,
    cancel_url: `${origin}/plans`,
  });
  if (!session.url) throw new Error("Stripe returned no checkout page.");
  return { url: session.url };
}

/** Stripe's own page for changing the card, seeing invoices and cancelling. */
export async function portalUrl(userId: number, origin: string): Promise<string> {
  const u = await userRow(userId);
  if (!u.stripeCustomerId) throw new BadRequestError("This account has no payments yet.");
  const session = await getStripe().billingPortal.sessions.create({ customer: u.stripeCustomerId, return_url: `${origin}/plans` });
  return session.url;
}

/**
 * Reads the subscription from Stripe and sets the account's plan to match. Reading it fresh makes
 * this safe to run for any event, in any order, any number of times. The owner plan is never touched.
 */
export async function syncSubscription(subscriptionId: string): Promise<void> {
  const sub = await getStripe().subscriptions.retrieve(subscriptionId);
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const db = await getDb();
  const metaId = Number(sub.metadata?.user_id);
  const [u] = Number.isInteger(metaId) && metaId > 0 ? await db.select().from(users).where(eq(users.id, metaId)) : await db.select().from(users).where(eq(users.stripeCustomerId, customerId));
  if (!u) {
    console.warn(`Stripe subscription ${sub.id} matches no account.`);
    return;
  }
  // An older, ended subscription must not undo a newer one.
  if (u.stripeSubscriptionId && u.stripeSubscriptionId !== sub.id && !LIVE.has(sub.status)) return;

  const live = LIVE.has(sub.status);
  const paid = live ? planOfPrice(sub.items.data[0]?.price) : null;
  const set: {
    stripeCustomerId: string;
    stripeSubscriptionId: string | null;
    billingInterval: BillingInterval | null;
    subscribedAt?: string;
    plan?: PlanId;
    requestedPlan?: null;
  } = {
    stripeCustomerId: customerId,
    stripeSubscriptionId: live ? sub.id : null,
    billingInterval: paid?.interval ?? null,
  };
  // The refund window counts from the start of this subscription.
  if (live) set.subscribedAt = new Date(sub.start_date * 1000).toISOString();
  if (u.plan !== "owner") {
    if (paid) Object.assign(set, { plan: paid.plan, requestedPlan: null });
    // Ended or never paid: back to Free. "incomplete" is a first payment still in progress.
    else if (sub.status !== "incomplete" && u.stripeSubscriptionId === sub.id) set.plan = "free";
  }
  await db.update(users).set(set).where(eq(users.id, u.id));
}

/** Handles one verified webhook event. Returns false for event types this site does not act on. */
export async function handleStripeEvent(event: Stripe.Event): Promise<boolean> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object;
      if (s.mode === "payment" && s.metadata?.kind === "ai_pack") {
        // Only a paid session adds the pack; a delayed payment method arrives later as async_payment_succeeded.
        if (s.payment_status === "paid") await grantAiPack(s.id, Number(s.metadata.user_id), Number(s.metadata.requests));
        return true;
      }
      if (s.mode !== "subscription" || !s.subscription) return true;
      if (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") return true;
      await syncSubscription(typeof s.subscription === "string" ? s.subscription : s.subscription.id);
      return true;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await syncSubscription(event.data.object.id);
      return true;
    case "invoice.payment_failed":
      // Stripe retries the card and then ends the subscription, which arrives as an event above.
      console.warn(`Stripe: payment failed for customer ${String(event.data.object.customer)}.`);
      return true;
    case "charge.dispute.created":
      console.warn(`Stripe: a payment was disputed (${event.data.object.id}). Answer it in the Stripe Dashboard.`);
      return true;
    default:
      return false;
  }
}
