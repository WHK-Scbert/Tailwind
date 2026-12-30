"use client";
// Header controls for a signed-in account: the plan (links to Plans) and Sign out.
import Link from "next/link";
import { useState } from "react";
import { fmt } from "@/lib/i18n/config";
import { useI18n } from "./I18nProvider";

export function AccountMenu({ name, planName }: { name: string; planName: string }) {
  const [busy, setBusy] = useState(false);
  const { d } = useI18n();
  async function signOut() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    window.location.assign("/");
  }
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Link href="/plans" className="pill whitespace-nowrap" style={{ "--tone": "var(--accent)" } as React.CSSProperties} title={fmt(d.shell.signedInAs, { name })}>
        {planName}
      </Link>
      <button className="btn btn-ghost !px-2 whitespace-nowrap" onClick={signOut} disabled={busy}>
        {d.shell.signOut}
      </button>
    </div>
  );
}
