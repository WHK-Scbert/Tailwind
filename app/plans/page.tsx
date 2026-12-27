// Plans. Public: a visitor compares plans; a signed-in account sees its usage and changes plan here.
import type { Metadata } from "next";
import { eq, sql } from "drizzle-orm";
import { AccountsTable, OwnerCodeForm } from "@/components/AccountPanels";
import { PlanCards } from "@/components/PlanCards";
import { billingConfigured } from "@/lib/billing/stripe";
import { aiUsedToday, currentAccount } from "@/lib/auth/users";
import { getDb } from "@/lib/db";
import { userStocks } from "@/lib/db/schema";
import { BuyAiPack } from "@/components/BuyAiPack";
import { PLANS, canBuyAiPack } from "@/lib/plans";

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
      </header>

      {account && plan && usage && (
        <section className="card p-5" aria-labelledby="usage-h">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-h" className="eyebrow">
              Your account
            </h2>
            <p className="text-sm text-fg2">
              {account.email} · <span className="font-medium text-fg">{plan.name} plan</span>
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
        </section>
      )}

      <PlanCards billing={billing} account={account ? { plan: account.plan, requestedPlan: account.requestedPlan, subscribed: account.subscribed } : null} />

      {account?.plan === "owner" && <AccountsTable />}
      {account && account.plan !== "owner" && <OwnerCodeForm />}
    </div>
  );
}
