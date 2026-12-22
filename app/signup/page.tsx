import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = { title: "Create account · Tailwind" };

export default function SignupPage() {
  return (
    <AuthShell title="Create your account" sub={`Free to start: ${PLANS.free.stocks} stocks and ${PLANS.free.aiPerDay} AI requests a day. No card needed.`}>
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
