// Accounts: sign up, sign in, plans and the daily Claude allowance. Server only.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { holdings, priceAlerts, stocks, teamDocs, userStocks, userUsage, users, creditPurchases } from "../db/schema";
import { BadRequestError } from "../errors";
import { nyToday } from "../market/hours";
import { PLANS, REFUND_DAYS, TRIAL, canBuyAiPack, isPlanId, planOf, type BillingInterval, type Plan, type PlanId } from "../plans";
import { getRaw, setRaw } from "../settings";
import { AuthRequiredError, ForbiddenError, uid, userIdOrNull } from "./current";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export class PlanLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanLimitError";
  }
}

export type UserRow = typeof users.$inferSelect;

/** What the browser may know about an account. */
export interface Account {
  id: number;
  email: string;
  name: string;
  plan: PlanId;
  requestedPlan: PlanId | null;
  createdAt: string;
  /** True while a Stripe subscription pays for this account's plan. */
  subscribed: boolean;
  /** Bought AI requests left. */
  aiCredits: number;
  /** True while the free trial gives this account the trial plan. `plan` is then the trial plan. */
  onTrial: boolean;
  /** When the trial ends or ended. Null if the account never started one. */
  trialEndsAt: string | null;
  /** True for a Free account that has never had a trial or a subscription. */
  trialAvailable: boolean;
  /** How the subscription is billed. Null without one. */
  billingInterval: BillingInterval | null;
  /** True while the subscription is young enough for a full refund and no refund was asked for yet. */
  refundable: boolean;
  /** When the account asked for its money back. */
  refundRequestedAt: string | null;
}

const DAY_MS = 86400_000;

/** True while the account is on Free and inside its free trial. */
export function trialActive(u: Pick<UserRow, "plan" | "trialEndsAt">, now = Date.now()): boolean {
  return u.plan === "free" && Boolean(u.trialEndsAt) && Date.parse(u.trialEndsAt!) > now;
}

/** True while a subscription started less than REFUND_DAYS ago. */
export function inRefundWindow(subscribedAt: string | null, now = Date.now()): boolean {
  return Boolean(subscribedAt) && now - Date.parse(subscribedAt!) < REFUND_DAYS * DAY_MS;
}

const toAccount = (u: UserRow): Account => {
  const onTrial = trialActive(u);
  const subscribed = Boolean(u.stripeSubscriptionId);
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    plan: onTrial ? TRIAL.plan : planOf(u.plan).id,
    requestedPlan: isPlanId(u.requestedPlan) ? u.requestedPlan : null,
    createdAt: u.createdAt,
    subscribed,
    aiCredits: u.aiCredits ?? 0,
    onTrial,
    trialEndsAt: u.trialEndsAt ?? null,
    trialAvailable: u.plan === "free" && !u.trialEndsAt && !u.stripeCustomerId,
    billingInterval: u.billingInterval === "month" || u.billingInterval === "year" ? u.billingInterval : null,
    refundable: subscribed && !u.refundRequestedAt && inRefundWindow(u.subscribedAt),
    refundRequestedAt: u.refundRequestedAt ?? null,
  };
};

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;
/** New accounts allowed in any 24 hours, across the site. Sign-up has no email check, so this caps a flood. */
const SIGNUPS_PER_DAY = 300;
const LOCK_AFTER = 8;
const LOCK_MINUTES = 15;
const LEGACY_FLAG = "legacy_data_owner";

export function normalizeEmail(raw: unknown): string {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) throw new BadRequestError("Enter a valid email address.");
  return email;
}

function checkPassword(raw: unknown): string {
  if (typeof raw !== "string" || raw.length < PASSWORD_MIN) throw new BadRequestError(`Use a password of at least ${PASSWORD_MIN} characters.`);
  if (raw.length > PASSWORD_MAX) throw new BadRequestError("That password is too long.");
  return raw;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64");
  const got = await scrypt(password, Buffer.from(salt, "base64"), want.length);
  return timingSafeEqual(got, want);
}

/** True when sign-ups need no owner code to become the owner: a local install with no APP_PASSWORD. */
const localInstall = () => !process.env.VERCEL && !process.env.APP_PASSWORD;

export async function createUser(input: { email?: unknown; password?: unknown; name?: unknown }): Promise<Account> {
  const email = normalizeEmail(input.email);
  const password = checkPassword(input.password);
  const name = (typeof input.name === "string" ? input.name.trim() : "").slice(0, 60) || email.split("@")[0];
  const db = await getDb();
  const since = new Date(Date.now() - 86400_000).toISOString();
  const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(users).where(gte(users.createdAt, since));
  if (n >= SIGNUPS_PER_DAY) throw new BadRequestError("Sign-ups are paused for today. Try again tomorrow.");
  const [{ total }] = await db.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(users);
  const [row] = await db
    .insert(users)
    .values({ email, name, passwordHash: await hashPassword(password), plan: "free", createdAt: new Date().toISOString(), lastLoginAt: new Date().toISOString() })
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (!row) throw new BadRequestError("There is already an account with that email. Sign in instead.");
  // On your own computer the first account runs the place.
  if (total === 0 && localInstall()) return makeOwner(row.id);
  return toAccount(row);
}

export async function signIn(input: { email?: unknown; password?: unknown }): Promise<Account> {
  const wrong = new BadRequestError("That email and password do not match.");
  let email: string;
  try {
    email = normalizeEmail(input.email);
  } catch {
    throw wrong;
  }
  const password = typeof input.password === "string" ? input.password.slice(0, PASSWORD_MAX) : "";
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (!u) {
    // Spend the same time as a real check, so the reply does not reveal which emails have accounts.
    await hashPassword(password);
    throw wrong;
  }
  if (u.lockedUntil && u.lockedUntil > new Date().toISOString()) throw new BadRequestError(`Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.`);
  if (!(await passwordMatches(password, u.passwordHash))) {
    const failed = u.failedLogins + 1;
    const lock = failed >= LOCK_AFTER;
    await db
      .update(users)
      .set({ failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : u.lockedUntil })
      .where(eq(users.id, u.id));
    throw wrong;
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date().toISOString() }).where(eq(users.id, u.id));
  return toAccount(u);
}

export async function accountById(id: number): Promise<Account | null> {
  if (!id) return null;
  const [u] = await (await getDb()).select().from(users).where(eq(users.id, id));
  return u ? toAccount(u) : null;
}

/** The signed-in account, or null on a public page and outside a request. */
export async function currentAccount(): Promise<Account | null> {
  const id = await userIdOrNull();
  return id ? accountById(id) : null;
}

/** The plan in force for this request. Outside a request (jobs, tests): no limits. */
export async function currentPlan(): Promise<Plan> {
  const id = await uid();
  if (!id) return PLANS.owner;
  const a = await accountById(id);
  if (!a) throw new AuthRequiredError();
  return PLANS[a.plan];
}

export async function isOwner(): Promise<boolean> {
  return (await currentPlan()).id === "owner";
}

export async function requireOwner(): Promise<void> {
  if (!(await isOwner())) throw new ForbiddenError();
}

// ---------- plan limits ----------

export async function aiUsedToday(userId: number): Promise<number> {
  const [row] = await (await getDb())
    .select({ n: userUsage.aiCount })
    .from(userUsage)
    .where(and(eq(userUsage.userId, userId), eq(userUsage.day, nyToday())));
  return row?.n ?? 0;
}

/**
 * Pay for one Claude request from the signed-in account. The day's allowance is used first; when it
 * is used up, or when the site is past its monthly AI budget (`sitePaused`), one bought request is
 * used instead. With neither, throws PlanLimitError: a hard stop. The owner is never stopped.
 * Does nothing outside a request.
 */
export async function chargeAiRequest(opts: { sitePaused?: boolean } = {}): Promise<void> {
  const id = await uid();
  if (!id) return;
  const plan = await currentPlan();
  const day = nyToday();
  const db = await getDb();
  if (!opts.sitePaused || plan.id === "owner") {
    const [row] = await db
      .insert(userUsage)
      .values({ userId: id, day, aiCount: 1 })
      .onConflictDoUpdate({ target: [userUsage.userId, userUsage.day], set: { aiCount: sql`${userUsage.aiCount} + 1` } })
      .returning({ n: userUsage.aiCount });
    if (plan.id === "owner" || (row?.n ?? 1) <= plan.aiPerDay) return;
  }
  // One statement, so two requests at once cannot spend the same bought request.
  const [paid] = await db
    .update(users)
    .set({ aiCredits: sql`${users.aiCredits} - 1` })
    .where(and(eq(users.id, id), sql`${users.aiCredits} > 0`))
    .returning({ left: users.aiCredits });
  if (paid) return;
  const more = canBuyAiPack(plan.id) ? "Buy more AI requests on the Plans page to keep going." : "See Plans for a higher limit.";
  if (opts.sitePaused) throw new PlanLimitError(`AI features are paused for the rest of this month: the site has reached its monthly AI budget. ${more}`);
  throw new PlanLimitError(`You have used today's ${plan.aiPerDay} AI requests on the ${plan.name} plan. They reset at midnight New York time. ${more}`);
}

/** Adds a paid pack of AI requests to an account, once per Stripe Checkout Session. Returns false if it was already added. */
export async function grantAiPack(sessionId: string, userId: number, credits: number): Promise<boolean> {
  if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(credits) || credits <= 0 || credits > 100000) return false;
  return (await getDb()).transaction(async (tx) => {
    const [fresh] = await tx.insert(creditPurchases).values({ sessionId, userId, credits, createdAt: new Date().toISOString() }).onConflictDoNothing().returning({ id: creditPurchases.sessionId });
    if (!fresh) return false;
    await tx.update(users).set({ aiCredits: sql`${users.aiCredits} + ${credits}` }).where(eq(users.id, userId));
    return true;
  });
}

/** Throws when the signed-in account's watchlist is full. */
export async function assertStockRoom(): Promise<void> {
  const id = await uid();
  if (!id) return;
  const plan = await currentPlan();
  const [{ n }] = await (await getDb()).select({ n: sql<number>`count(*)`.mapWith(Number) }).from(userStocks).where(eq(userStocks.userId, id));
  if (n >= plan.stocks) throw new PlanLimitError(`The ${plan.name} plan holds ${plan.stocks} stocks. Remove one, or see Plans for more room.`);
}

export async function requireAgentTeam(): Promise<void> {
  const plan = await currentPlan();
  if (!plan.agentTeam) throw new PlanLimitError(`Agent teams are part of the Pro plan. You are on ${plan.name}.`);
}

export async function requireChartTools(what: string): Promise<void> {
  const plan = await currentPlan();
  if (!plan.chartTools) throw new PlanLimitError(`${what} is part of the Plus and Pro plans. You are on ${plan.name}.`);
}

export async function requireDeepResearch(): Promise<void> {
  const plan = await currentPlan();
  if (!plan.deepResearch) throw new PlanLimitError(`Deep research is part of the Plus and Pro plans. You are on ${plan.name}.`);
}

// ---------- plan changes ----------

/**
 * Starts the free trial: the trial plan for TRIAL.days, no card. Only a Free account that has never
 * had a trial or paid starts one; anything else is left as it is. Returns the account either way.
 */
export async function startTrial(userId: number, now = Date.now()): Promise<Account | null> {
  const db = await getDb();
  await db
    .update(users)
    .set({ trialEndsAt: new Date(now + TRIAL.days * DAY_MS).toISOString() })
    .where(and(eq(users.id, userId), eq(users.plan, "free"), isNull(users.trialEndsAt), isNull(users.stripeCustomerId)));
  return accountById(userId);
}

/** Records that the signed-in account wants its money back. The owner refunds it in the Stripe Dashboard. */
export async function requestRefund(): Promise<Account> {
  const id = await uid();
  if (!id) throw new AuthRequiredError();
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.id, id));
  if (!u) throw new AuthRequiredError();
  if (u.refundRequestedAt) return toAccount(u);
  if (!u.stripeSubscriptionId || !inRefundWindow(u.subscribedAt)) throw new BadRequestError(`Refunds are for the first ${REFUND_DAYS} days of a paid plan.`);
  const [row] = await db.update(users).set({ refundRequestedAt: new Date().toISOString() }).where(eq(users.id, id)).returning();
  return toAccount(row);
}

export async function requestPlan(plan: unknown): Promise<Account> {
  const id = await uid();
  if (!id) throw new AuthRequiredError();
  if (!isPlanId(plan) || plan === "owner") throw new BadRequestError("Choose Free, Plus or Pro.");
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.id, id));
  if (!u) throw new AuthRequiredError();
  // Moving down, or back to the current plan, needs nobody's approval.
  const down = (PLANS[plan].priceUsd ?? 0) <= (planOf(u.plan).priceUsd ?? Infinity);
  // A paid subscription is changed or cancelled through Stripe, so the charge and the plan stay in step.
  if (u.stripeSubscriptionId && plan !== u.plan) throw new BadRequestError("Your plan is paid by subscription. Open Manage billing to change or cancel it.");
  const set: Partial<UserRow> = down && u.plan !== "owner" ? { plan, requestedPlan: null } : { requestedPlan: plan === u.plan ? null : plan };
  // Choosing Free during the trial ends the trial.
  if (plan === "free" && trialActive(u)) set.trialEndsAt = new Date().toISOString();
  const [row] = await db.update(users).set(set).where(eq(users.id, id)).returning();
  return toAccount(row);
}

/** The data stored before accounts existed (account 0) moves to the first owner. */
async function claimLegacyData(ownerId: number): Promise<void> {
  if (await getRaw<number>(LEGACY_FLAG)) return;
  const db = await getDb();
  await db.transaction(async (tx) => {
    const list = await tx.select({ id: stocks.id, sortOrder: stocks.sortOrder, addedAt: stocks.addedAt }).from(stocks).orderBy(asc(stocks.sortOrder), asc(stocks.id));
    if (list.length) {
      await tx
        .insert(userStocks)
        .values(list.map((s) => ({ userId: ownerId, stockId: s.id, sortOrder: s.sortOrder, addedAt: s.addedAt })))
        .onConflictDoNothing();
    }
    await tx.update(holdings).set({ userId: ownerId }).where(eq(holdings.userId, 0));
    await tx.update(priceAlerts).set({ userId: ownerId }).where(eq(priceAlerts.userId, 0));
    await tx.update(teamDocs).set({ userId: ownerId }).where(eq(teamDocs.userId, 0));
  });
  await setRaw(LEGACY_FLAG, ownerId);
}

/** True once the first owner has taken over the data stored before accounts existed. */
export async function legacyClaimed(): Promise<boolean> {
  return Boolean(await getRaw<number>(LEGACY_FLAG));
}

async function makeOwner(id: number): Promise<Account> {
  const [row] = await (await getDb()).update(users).set({ plan: "owner", requestedPlan: null }).where(eq(users.id, id)).returning();
  await claimLegacyData(id);
  return toAccount(row);
}

/**
 * The owner code is APP_PASSWORD, the password that used to guard the whole site.
 * Whoever enters it becomes an owner: no limits, and access to settings and accounts.
 */
export async function redeemOwnerCode(code: unknown): Promise<Account> {
  const id = await uid();
  if (!id) throw new AuthRequiredError();
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.id, id));
  if (!u) throw new AuthRequiredError();
  if (u.lockedUntil && u.lockedUntil > new Date().toISOString()) throw new BadRequestError(`Too many wrong codes. Try again in ${LOCK_MINUTES} minutes.`);
  const expected = process.env.APP_PASSWORD;
  const given = typeof code === "string" ? code : "";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  if (!expected || !given || !timingSafeEqual(digest(given), digest(expected))) {
    const failed = u.failedLogins + 1;
    const lock = failed >= LOCK_AFTER;
    await db
      .update(users)
      .set({ failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : u.lockedUntil })
      .where(eq(users.id, id));
    throw new BadRequestError("That code is not right.");
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, id));
  return makeOwner(id);
}

// ---------- owner: accounts ----------

export interface AccountRow extends Account {
  lastLoginAt: string | null;
  stocks: number;
  aiToday: number;
}

export async function listAccounts(): Promise<AccountRow[]> {
  await requireOwner();
  const db = await getDb();
  const day = nyToday();
  const [rows, counts, usage] = await Promise.all([
    db.select().from(users).orderBy(asc(users.id)).limit(500),
    db.select({ userId: userStocks.userId, n: sql<number>`count(*)`.mapWith(Number) }).from(userStocks).groupBy(userStocks.userId),
    db.select({ userId: userUsage.userId, n: userUsage.aiCount }).from(userUsage).where(eq(userUsage.day, day)),
  ]);
  const stockCount = new Map(counts.map((c) => [c.userId, c.n]));
  const used = new Map(usage.map((c) => [c.userId, c.n]));
  return rows.map((u) => ({ ...toAccount(u), lastLoginAt: u.lastLoginAt, stocks: stockCount.get(u.id) ?? 0, aiToday: used.get(u.id) ?? 0 }));
}

export async function setAccountPlan(userId: unknown, plan: unknown): Promise<void> {
  await requireOwner();
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0) throw new BadRequestError("Send the account id.");
  if (!isPlanId(plan)) throw new BadRequestError("Unknown plan.");
  if (id === (await uid()) && plan !== "owner") throw new BadRequestError("You cannot remove your own owner access.");
  const now = new Date().toISOString();
  // Setting Free by hand also ends a running trial, so the account really is on Free.
  const endTrial = plan === "free" ? { trialEndsAt: sql`case when ${users.trialEndsAt} > ${now} then ${now} else ${users.trialEndsAt} end` } : {};
  const [row] = await (await getDb())
    .update(users)
    .set({ plan, requestedPlan: null, ...endTrial })
    .where(eq(users.id, id))
    .returning({ id: users.id });
  if (!row) throw new BadRequestError("No such account.");
}
