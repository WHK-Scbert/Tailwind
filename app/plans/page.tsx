// Plans. Public: a visitor compares plans; a signed-in account sees its usage and changes plan here.
import type { Metadata } from "next";
import { eq, sql } from "drizzle-orm";
import { AccountsTable, OwnerCodeForm, RefundRequest } from "@/components/AccountPanels";
import { PlanCards } from "@/components/PlanCards";
import { billingConfigured } from "@/lib/billing/stripe";
import { aiUsedToday, currentAccount } from "@/lib/auth/users";
import { getDb } from "@/lib/db";
import { userStocks } from "@/lib/db/schema";
import { BuyAiPack } from "@/components/BuyAiPack";
import { AI_PACK, PLANS, REFUND_DAYS, TRIAL, canBuyAiPack, trialDaysLeft } from "@/lib/plans";

export const metadata: Metadata = { title: "Plans · Tailwind" };
export const dynamic = "force-dynamic";

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const unlimited = limit >= 100000;
  const pct = unlimited ? 0 : Math.min(100, (used / limit) * 100);
  return (
    <div>
      <p className="flex items-baseline justify-between text-sm">
        <span className="text-fg2">{label}</span>
        <span className="num">
          {used} {unlimited ? "· no limit" : `of ${limit}`}
        </span>
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "rgb(var(--ink) / 0.08)" }} role="img" aria-label={`${label}: ${used}${unlimited ? "" : ` of ${limit}`}`}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct >= 100 ? "var(--warn)" : "linear-gradient(90deg, var(--accent), var(--accent-2))" }} />
      </div>
    </div>
  );
}

const trialPlan = PLANS[TRIAL.plan];

/** Answers to what people ask before they pay. Kept to what the site really does. */
const FAQ: { q: string; a: string }[] = [
  {
    q: "How does the free trial work?",
    a: `Every new account gets ${trialPlan.name} free for ${TRIAL.days} days. You don't add a card, so nothing can be charged. When the ${TRIAL.days} days are up your account moves to Free on its own, unless you subscribed.`,
  },
  {
    q: "What happens to my stocks when the trial ends?",
    a: `They stay on your watchlist, with their scores and research. On Free you can't add more until you're under ${PLANS.free.stocks} stocks, and the ${trialPlan.name} tools close until you subscribe.`,
  },
  {
    q: "How much do I save with yearly billing?",
    a: `Two months. ${PLANS.plus.name} is $${PLANS.plus.yearlyUsd} a year instead of $${(PLANS.plus.priceUsd ?? 0) * 12}, and ${PLANS.pro.name} is $${PLANS.pro.yearlyUsd} instead of $${(PLANS.pro.priceUsd ?? 0) * 12}. You can switch between monthly and yearly at any time, and the difference is prorated.`,
  },
  {
    q: "Can I get my money back?",
    a: `Yes. Ask within ${REFUND_DAYS} days of your first payment, from this page, and you get a full refund, monthly or yearly. Your account moves to Free.`,
  },
  {
    q: "How do I cancel?",
    a: "Open Manage billing on this page and cancel. You keep the plan until the end of the period you paid for, and it doesn't renew.",
  },
  {
    q: "What counts as an AI request?",
    a: `Each thing you ask Claude to do on the spot, such as an analysis, a chat reply, a chart read or a deep research report. Scores and data refreshed overnight don't count. The allowance resets at midnight New York time, and ${PLANS.plus.name} and ${PLANS.pro.name} can buy ${AI_PACK.requests} extra requests for $${AI_PACK.priceUsd} if a day runs out.`,
  },
  {
    q: "Is my payment safe?",
    a: "Payments go through Stripe. Your card details go to Stripe directly and never reach Tailwind.",
  },
];

export default async function PlansPage() {
  const account = await currentAccount();
  let usage: { ai: number; stocks: number } | null = null;
  if (account) {
    const [[{ n }], ai] = await Promise.all([
      (await getDb()).select({ n: sql<number>`count(*)`.mapWith(Number) }).from(userStocks).where(eq(userStocks.userId, account.id)),
      aiUsedToday(account.id),
    ]);
    usage = { ai, stocks: n };
  }
  const plan = account ? PLANS[account.plan] : null;
  const billing = billingConfigured();

  return (
    <div className="space-y-8">
      <header className="mx-auto max-w-2xl pt-4 text-center">
        <p className="eyebrow">Plans</p>
        <h1 className="serif mt-3 text-4xl sm:text-5xl">Start free. Grow when your watchlist does.</h1>
        <p className="mt-3 text-fg2">Every plan has the full chart workspace. Plans differ in how many stocks you follow and how much AI research you run each day.</p>
        <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
          <li>
            <span aria-hidden style={{ color: "var(--pos-mid)" }}>✓</span> {TRIAL.days}-day {trialPlan.name} trial, no card
          </li>
          <li>
            <span aria-hidden style={{ color: "var(--pos-mid)" }}>✓</span> 2 months free when you pay yearly
          </li>
          <li>
            <span aria-hidden style={{ color: "var(--pos-mid)" }}>✓</span> {REFUND_DAYS}-day money-back guarantee
          </li>
        </ul>
      </header>

      {account && plan && usage && (
        <section className="card p-5" aria-labelledby="usage-h">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-h" className="eyebrow">
              Your account
            </h2>
            <p className="text-sm text-fg2">
              {account.email} ·{" "}
              <span className="font-medium text-fg">
                {plan.name} {account.onTrial ? `free trial, ${trialDaysLeft(account.trialEndsAt)} days left` : "plan"}
                {account.billingInterval && !account.onTrial ? `, billed ${account.billingInterval === "year" ? "yearly" : "monthly"}` : ""}
              </span>
            </p>
          </div>
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            <Meter label="Stocks on your watchlist" used={usage.stocks} limit={plan.stocks} />
            <Meter label="AI requests today (resets midnight New York)" used={usage.ai} limit={plan.aiPerDay} />
          </div>
          {canBuyAiPack(account.plan) && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-hair pt-4">
              <p className="text-sm text-fg2">
                Extra AI requests: <span className="num font-medium text-fg">{account.aiCredits}</span> left. They are used after the day&apos;s allowance and do not expire.
              </p>
              {billing ? <BuyAiPack /> : <p className="text-sm text-fg3">Online payment is not set up yet.</p>}
            </div>
          )}
          {(account.refundable || account.refundRequestedAt) && (
            <div className="mt-5 border-t border-hair pt-4">
              <RefundRequest requestedAt={account.refundRequestedAt} />
            </div>
          )}
        </section>
      )}

      <PlanCards
        billing={billing}
        account={
          account
            ? {
                plan: account.plan,
                requestedPlan: account.requestedPlan,
                subscribed: account.subscribed,
                onTrial: account.onTrial,
                trialEndsAt: account.trialEndsAt,
                trialAvailable: account.trialAvailable,
                billingInterval: account.billingInterval,
              }
            : null
        }
      />

      <section aria-labelledby="faq-h" className="mx-auto max-w-3xl pt-4">
        <h2 id="faq-h" className="serif text-center text-3xl">
          Questions before you pay
        </h2>
        <div className="mt-6 divide-y divide-hair border-y border-hair">
          {FAQ.map((f) => (
            <details key={f.q} className="py-4">
              <summary className="cursor-pointer font-medium">{f.q}</summary>
              <p className="mt-2 pl-5 text-sm text-fg2">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {account?.plan === "owner" && <AccountsTable />}
      {account && account.plan !== "owner" && <OwnerCodeForm />}
    </div>
  );
}
