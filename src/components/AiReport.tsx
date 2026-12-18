"use client";

import { useEffect, useRef, useState } from "react";
import { getJson, streamClaude } from "@/lib/client";
import { Markdown } from "./Markdown";
import { Card } from "./ui";

export function AiReport({ symbol, onReport }: { symbol: string; onReport: (report: string) => void }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const touched = useRef(false);

  useEffect(() => () => abort.current?.abort(), []);

  // Show the last saved report for this stock, if the server keeps them.
  useEffect(() => {
    const ctrl = new AbortController();
    getJson<{ reports: { content: string; createdAt: string }[] }>(
      `/api/reports?symbol=${encodeURIComponent(symbol)}`,
      ctrl.signal,
    ).then(
      ({ reports }) => {
        const latest = reports[0];
        if (!latest || touched.current) return;
        setText(latest.content);
        setSavedAt(latest.createdAt);
        setStatus("done");
        onReport(latest.content);
      },
      () => {}, // No saved report is not worth an error message.
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onReport is a state setter; load once per symbol.
  }, [symbol]);

  const run = async () => {
    touched.current = true;
    setSavedAt(null);
    abort.current?.abort();
    const ctrl = (abort.current = new AbortController());
    setText("");
    setError("");
    setStatus("running");
    try {
      const full = await streamClaude("/api/analyze", { symbol }, setText, ctrl.signal);
      setStatus("done");
      onReport(full);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof Error ? err.message : "Analysis failed.");
      setStatus("error");
    }
  };

  const stop = () => {
    abort.current?.abort();
    setStatus(text ? "done" : "idle");
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Spark /> AI analysis
        </span>
      }
      action={
        status === "running" ? (
          <button onClick={stop} className="rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:text-fg">
            Stop
          </button>
        ) : (
          status !== "idle" && (
            <button onClick={run} className="rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:text-fg">
              Regenerate
            </button>
          )
        )
      }
    >
      <div className="p-4">
        {status === "idle" && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted">
              Claude reads the quote, fundamentals, technical indicators, analyst consensus and headlines on this page and
              writes a full report: verdict, valuation, growth, balance sheet, technicals, catalysts and risks.
            </p>
            <button onClick={run} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:brightness-110">
              Analyze {symbol} with Claude
            </button>
          </div>
        )}
        {status === "running" && !text && (
          <p className="animate-pulse text-sm text-muted">Claude is reading the data and thinking… this can take a minute.</p>
        )}
        {savedAt && (
          <p className="mb-3 text-xs text-muted">
            Saved report from {new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.
            Regenerate for a fresh read.
          </p>
        )}
        {text && <Markdown>{text}</Markdown>}
        {status === "error" && (
          <p role="alert" className="mt-3 rounded-lg border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}

export function Spark() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--color-accent)" aria-hidden>
      <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" />
    </svg>
  );
}
