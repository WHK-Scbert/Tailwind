"use client";
// Where fired price alerts are sent: email to the account's address, and push messages to browsers.
import { useEffect, useState } from "react";
import type { NotifySettingsView } from "@/lib/alerts/types";
import { api, type ApiErr } from "./States";

type BrowserPush = "checking" | "unsupported" | "blocked" | "off" | "on";

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

export function AlertNotifications({ initial }: { initial: NotifySettingsView }) {
  const [s, setS] = useState(initial);
  const [here, setHere] = useState<BrowserPush>("checking");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setHere("unsupported");
      if (Notification.permission === "denied") return setHere("blocked");
      const sub = await currentSubscription().catch(() => null);
      if (live) setHere(sub ? "on" : "off");
    })();
    return () => {
      live = false;
    };
  }, []);

  const save = async (patch: { email?: boolean; push?: boolean }) => {
    setErr(null);
    const r = await api<NotifySettingsView>("/api/alerts/notify", { method: "PUT", body: JSON.stringify(patch) });
    if (r.ok) setS(r.data);
    else setErr(r.err);
  };

  const pushOn = async () => {
    if (!s.pushKey) return;
    setBusy(true);
    setErr(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setHere(perm === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(s.pushKey) }));
      const r = await api<NotifySettingsView>("/api/alerts/push", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON() }) });
      if (!r.ok) return setErr(r.err);
      setS(r.data);
      setHere("on");
    } catch (e) {
      setErr({ error: `This browser would not turn on push messages: ${(e as Error).message}`, kind: "server" });
    } finally {
      setBusy(false);
    }
  };

  const pushOff = async () => {
    setBusy(true);
    setErr(null);
    try {
      const sub = await currentSubscription();
      if (sub) {
        const r = await api<NotifySettingsView>("/api/alerts/push", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
        if (r.ok) setS(r.data);
      }
      setHere("off");
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setErr(null);
    setNote(null);
    const r = await api<{ emails: number; pushes: number; errors: string[] }>("/api/alerts/test", { method: "POST" });
    setBusy(false);
    if (!r.ok) return setErr(r.err);
    const sent = [r.data.emails ? "an email" : "", r.data.pushes ? `${r.data.pushes} push message${r.data.pushes > 1 ? "s" : ""}` : ""].filter(Boolean);
    setNote(r.data.errors.length ? `Sending failed: ${r.data.errors.join("; ")}` : sent.length ? `Sent ${sent.join(" and ")}.` : "Nothing was sent: turn on email or push above first.");
  };

  const pushHint: Record<BrowserPush, string> = {
    checking: "",
    unsupported: "This browser cannot receive push messages. On iPhone or iPad, add Tailwind to the Home Screen and open it from there.",
    blocked: "Notifications are blocked for this site. Allow them in the browser's site settings, then reload.",
    off: "Not on in this browser.",
    on: "On in this browser.",
  };

  return (
    <div className="card space-y-3 p-5">
      <h3 className="text-sm font-semibold">Tell me when an alert fires</h3>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={s.email && s.emailReady} disabled={!s.emailReady || !s.address} onChange={(e) => save({ email: e.target.checked })} />
        <span>
          Email{s.address && <span className="text-fg2"> to {s.address}</span>}
          {!s.emailReady && <span className="block text-xs text-fg3">Email is not set up on this site yet (RESEND_API_KEY).</span>}
        </span>
      </label>
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={s.push && Boolean(s.pushKey)} disabled={!s.pushKey} onChange={(e) => (e.target.checked && here === "off" ? pushOn() : save({ push: e.target.checked }))} />
          <span>
            Push messages to my browsers
            {s.pushDevices > 0 && <span className="text-fg2"> · {s.pushDevices} browser{s.pushDevices > 1 ? "s" : ""}</span>}
            <span className="block text-xs text-fg3">{s.pushKey ? pushHint[here] : "Push messages are not set up on this site yet (VAPID keys)."}</span>
          </span>
        </label>
        {s.pushKey && (here === "off" || here === "on") && (
          <button className="btn btn-ghost" disabled={busy} onClick={here === "on" ? pushOff : pushOn}>
            {here === "on" ? "Turn off in this browser" : "Turn on in this browser"}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={busy || (!s.emailReady && !s.pushKey)} onClick={test}>
          Send a test
        </button>
        {note && <p className="text-xs text-fg2">{note}</p>}
      </div>
      {err && (
        <p role="alert" className="text-sm" style={{ color: "var(--neg-mid)" }}>
          {err.error}
        </p>
      )}
      <p className="text-xs text-fg3">Each alert fires once, the first time a checked price reaches its level.</p>
    </div>
  );
}
