"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Fetch JSON whenever `url` changes. Pass null to skip. */
export function useJson<T>(url: string | null) {
  const [state, setState] = useState<{ url: string | null; data?: T; error?: string }>({ url: null });
  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    getJson<T>(url, ctrl.signal).then(
      (data) => setState({ url, data }),
      (err) => {
        if (!ctrl.signal.aborted) setState({ url, error: err.message });
      },
    );
    return () => ctrl.abort();
  }, [url]);
  const current: { data?: T; error?: string } = state.url === url ? state : {};
  return { data: current.data, error: current.error, loading: !!url && !current.data && !current.error };
}

/**
 * POST to one of the Claude endpoints and read its NDJSON event stream,
 * calling `onText` with the accumulated text after every delta.
 */
export async function streamClaude(
  url: string,
  body: unknown,
  onText: (full: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line) as { t: "text" | "error" | "done"; v?: string };
      if (event.t === "text") {
        text += event.v ?? "";
        onText(text);
      } else if (event.t === "error") {
        throw new Error(event.v ?? "Claude request failed.");
      } else if (event.t === "done") {
        finished = true;
      }
    }
  }
  if (!finished) throw new Error("The connection closed before the response finished.");
  return text;
}

/* ---------- Watchlist (localStorage) ---------- */

const KEY = "tailwind.watchlist";
const EMPTY: string[] = [];
let cachedRaw: string | null = null;
let cachedList: string[] = EMPTY;
const listeners = new Set<() => void>();

function read(): string[] {
  const raw = localStorage.getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const parsed = JSON.parse(raw ?? "[]");
      cachedList = Array.isArray(parsed) ? parsed.filter((s) => typeof s === "string") : EMPTY;
    } catch {
      cachedList = EMPTY;
    }
  }
  return cachedList;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

export function useWatchlist() {
  const symbols = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((symbol: string) => {
    const current = read();
    const next = current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol];
    localStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((fn) => fn());
  }, []);
  return { symbols, toggle };
}

export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
