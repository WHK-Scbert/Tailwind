"use client";

import { useEffect, useRef, useState } from "react";
import { streamClaude } from "@/lib/client";
import { Spark } from "./AiReport";
import { Markdown } from "./Markdown";
import { Card } from "./ui";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = ["Is it expensive right now?", "What are the biggest risks?", "Explain the technical setup", "Bull vs bear case in 5 bullets"];

export function Chat({ symbol, report }: { symbol: string; report: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, pending]);

  const send = async (content: string) => {
    content = content.trim();
    if (!content || pending != null) return;
    const history: Msg[] = [...messages, { role: "user", content }];
    setMessages(history);
    setDraft("");
    setError("");
    setPending("");
    const ctrl = (abort.current = new AbortController());
    // If a report was generated, give Claude that context so follow-ups can refer to it.
    const context: Msg[] = report
      ? [
          { role: "user", content: "Write a full analysis report for this security." },
          { role: "assistant", content: report },
        ]
      : [];
    try {
      const reply = await streamClaude("/api/chat", { symbol, messages: [...context, ...history] }, setPending, ctrl.signal);
      setMessages([...history, { role: "assistant", content: reply }]);
    } catch (err) {
      if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Chat failed.");
    } finally {
      setPending(null);
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Spark /> Ask Claude about {symbol}
        </span>
      }
      action={
        messages.length > 0 && (
          <button
            onClick={() => {
              abort.current?.abort();
              setMessages([]);
              setError("");
            }}
            className="text-xs text-muted hover:text-fg"
          >
            Clear
          </button>
        )
      }
    >
      <div ref={scroller} className="flex h-[360px] flex-col gap-3 overflow-y-auto p-4">
        {messages.length === 0 && pending == null && (
          <div className="my-auto flex flex-col gap-2">
            <p className="text-sm text-muted">Ask anything about this stock. Claude answers from the data on this page.</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:border-accent hover:text-fg">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <Bubble key={i} msg={m} />
        ))}
        {pending != null &&
          (pending ? <Bubble msg={{ role: "assistant", content: pending }} /> : <p className="animate-pulse text-sm text-muted">Thinking…</p>)}
        {error && (
          <p role="alert" className="rounded-lg border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">
            {error}
          </p>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        className="flex gap-2 border-t border-line p-3"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask a question…"
          aria-label="Ask Claude a question"
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
        />
        <button
          type="submit"
          disabled={!draft.trim() || pending != null}
          className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-bg disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </Card>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  if (msg.role === "user") {
    return <div className="ml-8 self-end rounded-xl rounded-br-sm bg-accent/15 px-3 py-2 text-sm">{msg.content}</div>;
  }
  return (
    <div className="mr-4 self-start">
      <Markdown>{msg.content}</Markdown>
    </div>
  );
}
