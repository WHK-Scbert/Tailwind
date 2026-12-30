import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).d.auth.loginMetaTitle };
}

export default async function LoginPage() {
  const { d } = await getI18n();
  return (
    <AuthShell title={d.auth.loginTitle} sub={d.auth.loginSub}>
      <AuthForm mode="login" />
    </AuthShell>
  );
}
