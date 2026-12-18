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

/* ---------- Watchlist ---------- */
// Kept in the database when the server has one (see /api/watchlist), so it follows you across
// browsers. localStorage stays as the instant first paint, and as the only store without a database.

const KEY = "tailwind.watchlist";
const SYNCED_KEY = "tailwind.watchlist.synced";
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

function write(list: string[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  listeners.forEach((fn) => fn());
}

interface WatchlistResponse {
  enabled: boolean;
  symbols: string[];
}

async function send(method: "POST" | "DELETE", url: string, body?: unknown): Promise<WatchlistResponse> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as WatchlistResponse;
}

/** Resolves to true when the server keeps the watchlist. Runs once per page load. */
let serverSync: Promise<boolean> | null = null;

function syncWithServer(): Promise<boolean> {
  return (serverSync ??= (async () => {
    let server = await getJson<WatchlistResponse>("/api/watchlist");
    if (!server.enabled) return false;
    // First contact from this browser: carry its existing list over. After that the database wins,
    // so a symbol removed elsewhere is not resurrected from here.
    if (!localStorage.getItem(SYNCED_KEY)) {
      const localOnly = read().filter((s) => !server.symbols.includes(s));
      if (localOnly.length) server = await send("POST", "/api/watchlist", { symbols: localOnly });
      localStorage.setItem(SYNCED_KEY, "1");
    }
    write(server.symbols);
    return true;
  })().catch((err) => {
    console.error("Watchlist sync failed:", err);
    serverSync = null;
    return false;
  }));
}

/** Server writes run one at a time so quick toggles land in order. */
let queue: Promise<unknown> = Promise.resolve();

function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  void syncWithServer();
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

export function useWatchlist() {
  const symbols = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((symbol: string) => {
    const current = read();
    const add = !current.includes(symbol);
    write(add ? [...current, symbol] : current.filter((s) => s !== symbol));
    queue = queue.then(async () => {
      if (!(await syncWithServer())) return;
      try {
        const server = add
          ? await send("POST", "/api/watchlist", { symbols: [symbol] })
          : await send("DELETE", `/api/watchlist?symbol=${encodeURIComponent(symbol)}`);
        write(server.symbols);
      } catch (err) {
        // Put the list back to what the database has rather than showing a change that didn't save.
        console.error("Watchlist update failed:", err);
        const server = await getJson<WatchlistResponse>("/api/watchlist").catch(() => null);
        if (server?.enabled) write(server.symbols);
      }
    });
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
