import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";
import { PLANS, TRIAL } from "@/lib/plans";

export const metadata: Metadata = { title: "Create account · Tailwind" };

export default function SignupPage() {
  return (
    <AuthShell title="Create your account" sub={`Your first ${TRIAL.days} days include ${PLANS[TRIAL.plan].name} free: ${PLANS[TRIAL.plan].stocks} stocks, ${PLANS[TRIAL.plan].aiPerDay} AI requests a day and deep research. No card needed. After that you stay on Free unless you subscribe.`}>
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
