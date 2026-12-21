"use client";
// "Ask Claude" tab: a chat about this stock. The server grounds every answer in the data the
// app holds for the stock; this panel only sends the conversation and renders the stream.
import { useEffect, useRef, useState } from "react";
import { CHAT_MAX_USER_CHARS, trimChatHistory, type ChatMessage } from "@/lib/chatInput";
import { Markdown } from "./Markdown";
import { ErrorState, type ApiErr } from "./States";

const SUGGESTIONS = ["Is it expensive right now?", "What are the biggest risks?", "Explain the technical setup", "Bull vs bear case in 5 bullets"];

type StreamEvent = { t: "text" | "error" | "done"; v?: string };

export function ChatPanel({ ticker, claudeConfigured }: { ticker: string; claudeConfigured: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  /** Text streamed so far for the reply in progress; null when idle. */
  const [pending, setPending] = useState<string | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, pending, err]);

  /** Send `history` (which ends with the user's question) and stream the reply. */
  const ask = async (history: ChatMessage[], confirm = false) => {
    setErr(null);
    setPending("");
    const ctrl = (abort.current = new AbortController());
    let text = "";
    let failure: ApiErr | null = null;
    try {
      const res = await fetch(`/api/stocks/${encodeURIComponent(ticker)}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: trimChatHistory(history), confirm }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        failure = (await res.json().catch(() => ({ error: `Request failed (HTTP ${res.status}).` }))) as ApiErr;
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finished = false;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const ev = JSON.parse(line) as StreamEvent;
            if (ev.t === "text") {
              text += ev.v ?? "";
              setPending(text);
            } else if (ev.t === "error") {
              failure = { error: ev.v ?? "Claude request failed.", kind: "claude" };
            } else if (ev.t === "done") finished = true;
          }
        }
        if (!finished && !failure) failure = { error: "The connection closed before the answer finished.", kind: "network" };
      }
    } catch (e) {
      if (!ctrl.signal.aborted) failure = { error: (e as Error).message, kind: "network" };
    }
    // Keep whatever arrived (also after Stop), so a partial answer is not lost.
    if (text) setMessages([...history, { role: "assistant", content: text }]);
    if (failure) setErr(failure);
    setPending(null);
  };

  const send = (content: string) => {
    content = content.trim().slice(0, CHAT_MAX_USER_CHARS);
    if (!content || pending !== null || !claudeConfigured) return;
    const history: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(history);
    setDraft("");
    void ask(history);
  };

  /** Ask again for the last user message (after an error, or to confirm going over budget). */
  const retry = (confirm = false) => {
    const lastUser = messages.findLastIndex((m) => m.role === "user");
    if (lastUser < 0 || pending !== null) return;
    const history = messages.slice(0, lastUser + 1);
    setMessages(history);
    void ask(history, confirm);
  };

  const clear = () => {
    abort.current?.abort();
    setMessages([]);
    setErr(null);
  };

  const busy = pending !== null;
  return (
    <section className="card mx-auto flex max-w-4xl flex-col overflow-hidden" aria-label={`Ask Claude about ${ticker}`}>
      <div className="flex items-center justify-between gap-2 border-b border-hair px-5 py-3.5">
        <h3 className="flex items-center gap-2.5 text-sm font-semibold">
          <Spark />
          Ask Claude about <span className="num">{ticker}</span>
        </h3>
        {messages.length > 0 && (
          <button className="text-xs text-fg2 hover:text-fg" onClick={clear}>
            Clear chat
          </button>
        )}
      </div>
      <div ref={scroller} className="flex h-[30rem] flex-col gap-4 overflow-y-auto p-5" aria-live="polite">
        {!claudeConfigured && (
          <div role="alert" className="rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)", background: "color-mix(in srgb, var(--warn) 7%, transparent)" }}>
            <p className="font-medium">Claude is not configured</p>
            <p className="mt-1 text-fg2">
              Add <code className="num">ANTHROPIC_API_KEY</code> to <code className="num">.env.local</code> (or your hosting environment) and restart to use the chat.
            </p>
          </div>
        )}
        {messages.length === 0 && !busy && (
          <div className="m-auto max-w-xl space-y-4 text-center">
            <p className="serif text-3xl">What do you want to know?</p>
            <p className="text-sm text-fg2">
              Ask anything about this stock. Claude answers from the data on this page: quote, scores, technicals, earnings, news and fundamentals.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="btn rounded-full text-xs" disabled={!claudeConfigured} onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <Bubble key={i} msg={m} />
        ))}
        {busy && (pending ? <Bubble msg={{ role: "assistant", content: pending }} /> : <p className="animate-pulse text-sm text-fg2">Thinking…</p>)}
        {err && <ErrorState err={err} onRetry={() => retry()} onConfirm={() => retry(true)} />}
      </div>
      <form
        className="flex gap-2 border-t border-hair p-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <input
          className="input min-w-0 flex-1 py-2.5 text-sm"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={CHAT_MAX_USER_CHARS}
          placeholder={claudeConfigured ? "Ask a question…" : "Claude is not configured"}
          aria-label={`Ask Claude a question about ${ticker}`}
          disabled={!claudeConfigured}
        />
        {busy ? (
          <button type="button" className="btn" onClick={() => abort.current?.abort()}>
            Stop
          </button>
        ) : (
          <button type="submit" className="btn btn-primary" disabled={!draft.trim() || !claudeConfigured}>
            Send
          </button>
        )}
      </form>
      <p className="border-t border-hair px-5 py-2.5 text-xs text-fg3">Analysis for education, not personal financial advice. Each question is a Claude API call and counts toward your monthly budget.</p>
    </section>
  );
}

function Spark() {
  return (
    <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: "linear-gradient(135deg, rgb(var(--glow) / 0.3), rgba(94,234,212,0.2))", boxShadow: "inset 0 0 0 1px rgb(var(--ink) / 0.14)" }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--text)">
        <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" />
      </svg>
    </span>
  );
}

function Bubble({ msg }: { msg: ChatMessage }) {
  if (msg.role === "user") {
    return (
      <div className="ml-8 max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md px-4 py-2.5 text-sm" style={{ background: "color-mix(in srgb, var(--accent) 22%, transparent)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent)" }}>
        {msg.content}
      </div>
    );
  }
  return (
    <div className="flex max-w-full gap-3 self-start">
      <Spark />
      <div className="min-w-0 pt-0.5">
        <Markdown>{msg.content}</Markdown>
      </div>
    </div>
  );
}
