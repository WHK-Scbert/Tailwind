import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";
import { fmt } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";
import { PLANS } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).d.auth.signupMetaTitle };
}

export default async function SignupPage() {
  const { d } = await getI18n();
  return (
    <AuthShell title={d.auth.signupTitle} sub={fmt(d.auth.signupSub, { stocks: PLANS.free.stocks, ai: PLANS.free.aiPerDay })}>
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
