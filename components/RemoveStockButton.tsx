"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./States";

export function RemoveStockButton({ ticker }: { ticker: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="text-right">
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          if (!confirm(`Remove ${ticker} and its stored history from Market Pulse?`)) return;
          setBusy(true);
          const r = await api(`/api/portfolio/${encodeURIComponent(ticker)}`, { method: "DELETE" });
          setBusy(false);
          if (r.ok) {
            router.push("/");
            router.refresh();
          } else setMsg(r.err.error);
        }}
      >
        Remove from portfolio
      </button>
      {msg && <p className="mt-1 text-xs" style={{ color: "var(--neg-pale)" }}>{msg}</p>}
    </div>
  );
}
