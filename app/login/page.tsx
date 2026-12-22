import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";

export const metadata: Metadata = { title: "Sign in · Tailwind" };

export default function LoginPage() {
  return (
    <AuthShell title="Welcome back" sub="Sign in to your watchlist, charts and research.">
      <AuthForm mode="login" />
    </AuthShell>
  );
}
