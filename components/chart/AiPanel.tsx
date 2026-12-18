"use client";
// "Analyze with AI" side panel of the chart. Sends the chart context (timeframe, studies, drawings)
// to the server, which computes the technical snapshot and streams Claude's analysis back.
import { useEffect, useRef, useState } from "react";
import { splitLevels, type AiLevel, type ChartContext } from "@/lib/chart/context";
import { CHAT_MAX_USER_CHARS, trimChatHistory, type ChatMessage } from "@/lib/chatInput";
import { Markdown } from "../Markdown";
import { ErrorState, type ApiErr } from "../States";
import { Icon, ICON_BTN } from "./icons";

const FIRST_PROMPT = "Analyze this chart.";
const FOLLOW_UPS = ["What would invalidate this view?", "Assess the lines I drew", "Explain the latest BOS / CHoCH", "Where would a stop make sense?"];

type StreamEvent = { t: "text" | "error" | "done"; v?: string };

interface Props {
  ticker: string;
  timeframeLabel: string;
  getContext: () => ChartContext;
  onPlotLevels: (levels: AiLevel[]) => void;
  onClose: () => void;
}

export function AiPanel({ ticker, timeframeLabel, getContext, onPlotLevels, onClose }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  /** Text streamed so far for the reply in progress; null when idle. */
  const [pending, setPending] = useState<string | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [plotted, setPlotted] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, pending, err]);

  const ask = async (history: ChatMessage[], confirm = false) => {
    setErr(null);
    setPending("");
    const ctrl = (abort.current = new AbortController());
    let text = "";
    let failure: ApiErr | null = null;
    try {
      const res = await fetch(`/api/stocks/${encodeURIComponent(ticker)}/chart-analysis`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: trimChatHistory(history), context: getContext(), confirm }),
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
        if (!finished && !failure) failure = { error: "The connection closed before the analysis finished.", kind: "network" };
      }
    } catch (e) {
      if (!ctrl.signal.aborted) failure = { error: (e as Error).message, kind: "network" };
    }
    if (text) setMessages([...history, { role: "assistant", content: text }]);
    if (failure) setErr(failure);
    setPending(null);
  };

  const send = (content: string) => {
    content = content.trim().slice(0, CHAT_MAX_USER_CHARS);
    if (!content || pending !== null) return;
    const history: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(history);
    setDraft("");
    void ask(history);
  };

  const retry = (confirm = false) => {
    const lastUser = messages.findLastIndex((m) => m.role === "user");
    if (lastUser < 0 || pending !== null) return;
    const history = messages.slice(0, lastUser + 1);
    setMessages(history);
    void ask(history, confirm);
  };

  const reset = () => {
    abort.current?.abort();
    setMessages([]);
    setErr(null);
    setPlotted(null);
  };

  const busy = pending !== null;
  const started = messages.length > 0 || busy;
  return (
    <aside className="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-l border-line bg-surface sm:w-[380px] lg:static lg:z-auto" aria-label={`AI analysis of the ${ticker} chart`}>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Icon name="spark" /> AI analysis
        </h3>
        <div className="flex items-center gap-1">
          {started && (
            <button className="rounded px-2 py-1 text-xs text-fg2 hover:text-fg" onClick={reset}>
              New analysis
            </button>
          )}
          <button className={ICON_BTN} onClick={onClose} aria-label="Close AI analysis" title="Close">
            <Icon name="close" />
          </button>
        </div>
      </div>
      <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3" aria-live="polite">
        {!started && (
          <div className="my-auto space-y-3 text-sm">
            <p>
              Claude reads the <strong>{timeframeLabel.toLowerCase()}</strong> chart of <span className="num">{ticker}</span>: recent bars, your indicators, market structure (BOS / CHoCH), the volume profile and every line you drew.
            </p>
            <p className="text-fg2">You get a bias, the key levels, a bullish and a bearish scenario, and levels you can plot on the chart with one click.</p>
            <button className="btn btn-primary w-full justify-center" onClick={() => send(FIRST_PROMPT)}>
              <Icon name="spark" /> Analyze this chart
            </button>
          </div>
        )}
        {messages.map((m, i) => (
          <Bubble
            key={i}
            msg={m}
            plotted={plotted === i}
            onPlot={(levels) => {
              onPlotLevels(levels);
              setPlotted(i);
            }}
          />
        ))}
        {busy && (pending ? <Bubble msg={{ role: "assistant", content: pending }} streaming /> : <p className="animate-pulse text-sm text-fg2">Reading the chart…</p>)}
        {err && <ErrorState err={err} onRetry={() => retry()} onConfirm={() => retry(true)} />}
        {messages.length > 0 && !busy && !err && (
          <div className="flex flex-wrap gap-1.5">
            {FOLLOW_UPS.map((s) => (
              <button key={s} className="btn rounded-full px-2.5 py-1 text-xs" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      {started && (
        <form
          className="flex gap-2 border-t border-line p-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <input className="input min-w-0 flex-1 text-sm" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={CHAT_MAX_USER_CHARS} placeholder="Ask about this chart…" aria-label="Ask a follow-up question about this chart" />
          {busy ? (
            <button type="button" className="btn" onClick={() => abort.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>
              Send
            </button>
          )}
        </form>
      )}
      <p className="border-t border-line px-3 py-2 text-[11px] leading-snug text-fg2">Education, not financial advice. Each request is a Claude API call and counts toward your monthly budget.</p>
    </aside>
  );
}

function Bubble({ msg, streaming, plotted, onPlot }: { msg: ChatMessage; streaming?: boolean; plotted?: boolean; onPlot?: (levels: AiLevel[]) => void }) {
  if (msg.role === "user") {
    if (msg.content === FIRST_PROMPT) return null;
    return (
      <div className="ml-8 max-w-[85%] self-end whitespace-pre-wrap rounded-[10px] rounded-br-sm border border-line bg-raised px-3 py-2 text-sm">{msg.content}</div>
    );
  }
  const { text, levels } = splitLevels(msg.content);
  return (
    <div className="max-w-full self-start">
      <Markdown>{text}</Markdown>
      {!streaming && levels.length > 0 && onPlot && (
        <button className="btn mt-2 text-xs" onClick={() => onPlot(levels)} disabled={plotted}>
          <Icon name="hline" /> {plotted ? `${levels.length} levels plotted` : `Plot ${levels.length} levels on the chart`}
        </button>
      )}
    </div>
  );
}
