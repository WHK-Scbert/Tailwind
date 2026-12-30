"use client";
// Sign-in and sign-up form. On success the server sets the session cookie and the page reloads into the app.
import Link from "next/link";
import { useState } from "react";
import { useI18n } from "./I18nProvider";

/** Only paths on this site: "/chart", never "//other.example" or a full URL. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { d } = useI18n();
  const t = d.auth;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signup ? { name, email, password } : { email, password }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? t.errGeneric);
        setBusy(false);
        return;
      }
      // A full load, so the header and every page see the new session.
      window.location.assign(safeNext(new URLSearchParams(window.location.search).get("next")));
    } catch {
      setError(t.errNetwork);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {signup && (
        <label className="block text-sm">
          <span className="text-fg2">{t.name}</span>
          <input className="input mt-1.5 w-full" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder={t.optional} />
        </label>
      )}
      <label className="block text-sm">
        <span className="text-fg2">{t.email}</span>
        <input className="input mt-1.5 w-full" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" />
      </label>
      <label className="block text-sm">
        <span className="text-fg2">{t.password}</span>
        <input
          className="input mt-1.5 w-full"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={signup ? "new-password" : "current-password"}
        />
        {signup && <span className="mt-1.5 block text-xs text-fg3">{t.passwordHint}</span>}
      </label>
      {error && (
        <p role="alert" className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: "color-mix(in srgb, var(--neg-mid) 45%, transparent)", background: "color-mix(in srgb, var(--neg-mid) 8%, transparent)", color: "var(--neg-pale)" }}>
          {error}
        </p>
      )}
      <button className="btn btn-primary w-full !py-2.5" disabled={busy || !email || password.length < (signup ? 8 : 1)}>
        {busy ? d.common.oneMoment : signup ? t.createFree : t.signIn}
      </button>
      <p className="text-center text-sm text-fg2">
        {signup ? (
          <>
            {t.haveAccount} <Link href="/login">{t.signIn}</Link>
          </>
        ) : (
          <>
            {t.newHere} <Link href="/signup">{t.createFreeAccount}</Link>
          </>
        )}
      </p>
    </form>
  );
}
