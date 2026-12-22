"use client";
// Deep research on one stock: Claude plans the angles, one researcher per angle searches the web,
// and a report writer combines their notes. The browser drives the run, one request per step.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ResearchNote, ResearchSource, ResearchTopic, StoredResearch } from "@/lib/research/types";
import type { StreamEvent } from "@/lib/team/types";
import { Markdown } from "./Markdown";
import { api, ErrorState, Skeleton, type ApiErr } from "./States";

type TopicState = "waiting" | "working" | "done" | "failed";
interface TopicRow {
  topic: ResearchTopic;
  state: TopicState;
  activity: string;
  sources: number;
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

class StepError extends Error {
  constructor(public err: ApiErr) {
    super(err.error);
  }
}

/** POSTs one step and reads its line-by-line stream until the "done" event. */
async function streamStep(url: string, body: object, signal: AbortSignal, onEvent: (e: StreamEvent) => void) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) throw new StepError((await res.json().catch(() => ({ error: `Request failed (${res.status}).` }))) as ApiErr);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let done: Extract<StreamEvent, { type: "done" }> | null = null;
  const handle = (line: string) => {
    if (!line.trim()) return;
    const ev = JSON.parse(line) as StreamEvent;
    if (ev.type === "error") throw new StepError({ error: ev.error, kind: ev.kind });
    if (ev.type === "done") done = ev;
    onEvent(ev);
  };
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    lines.forEach(handle);
  }
  handle(buf);
  if (!done) throw new StepError({ error: "The server stopped before this step finished. Run the research again.", kind: "timeout" });
  return done as Extract<StreamEvent, { type: "done" }>;
}

export function ResearchPanel({ ticker, name, claudeConfigured, allowed }: { ticker: string; name: string; claudeConfigured: boolean; allowed: boolean }) {
  const [doc, setDoc] = useState<StoredResearch | null | undefined>(undefined);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [phase, setPhase] = useState<"idle" | "planning" | "researching" | "writing">("idle");
  const [rows, setRows] = useState<TopicRow[]>([]);
  const [draft, setDraft] = useState("");
  const abort = useRef<AbortController | null>(null);
  const url = `/api/stocks/${encodeURIComponent(ticker)}/research`;
  const busy = phase !== "idle";

  useEffect(() => {
    api<{ research: StoredResearch | null }>(url).then((r) => (r.ok ? setDoc(r.data.research) : (setDoc(null), setErr(r.err))));
    return () => abort.current?.abort();
  }, [url]);

  const run = useCallback(
    async (confirm = false) => {
      const ctl = new AbortController();
      abort.current = ctl;
      setErr(null);
      setRows([]);
      setDraft("");
      setPhase("planning");
      try {
        const plan = await api<{ topics: ResearchTopic[]; ticket: string; costUsd: number }>(url, { method: "POST", body: JSON.stringify({ step: "plan", confirm }), signal: ctl.signal });
        if (!plan.ok) throw new StepError(plan.err);
        const { topics, ticket } = plan.data;
        let cost = plan.data.costUsd;
        setRows(topics.map((topic) => ({ topic, state: "waiting", activity: "", sources: 0 })));
        setPhase("researching");
        const patch = (id: string, p: Partial<TopicRow>) => setRows((rs) => rs.map((r) => (r.topic.id === id ? { ...r, ...p } : r)));

        // All researchers at once, as in the skill this follows. One failing does not stop the rest.
        const notes = (
          await Promise.all(
            topics.map(async (topic): Promise<ResearchNote | null> => {
              patch(topic.id, { state: "working", activity: "Starting…" });
              try {
                const done = await streamStep(url, { step: "topic", ticket, topic }, ctl.signal, (e) => e.type === "activity" && patch(topic.id, { activity: e.label }));
                cost += done.costUsd;
                patch(topic.id, { state: "done", activity: "", sources: done.sources.length });
                return { topicId: topic.id, title: topic.title, text: done.text, sources: done.sources as ResearchSource[] };
              } catch (e) {
                if (ctl.signal.aborted) throw e;
                patch(topic.id, { state: "failed", activity: e instanceof StepError ? e.err.error : "Failed." });
                return null;
              }
            }),
          )
        ).filter((n): n is ResearchNote => n !== null);
        if (notes.length < 2) throw new StepError({ error: "Too few researchers finished to write a report. Run the research again.", kind: "server" });

        setPhase("writing");
        await streamStep(url, { step: "report", ticket, notes, costUsd: cost }, ctl.signal, (e) => e.type === "text" && setDraft((d) => d + e.delta));
        const fresh = await api<{ research: StoredResearch | null }>(url);
        if (fresh.ok) setDoc(fresh.data.research);
      } catch (e) {
        if (!ctl.signal.aborted) setErr(e instanceof StepError ? e.err : { error: (e as Error).message, kind: "network" });
      } finally {
        setPhase("idle");
      }
    },
    [url],
  );

  const stop = () => {
    abort.current?.abort();
    setPhase("idle");
  };

  return (
    <section className="card p-5" aria-label="Deep research" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="eyebrow">Deep research, by Claude</h3>
          {doc && !busy && (
            <p className="mt-1 text-xs text-fg3">
              Written {doc.runAt.slice(0, 10)} · {doc.topics.length} angles · {doc.sources.length} {doc.sources.length === 1 ? "source" : "sources"} · {doc.model}
              {doc.costUsd > 0 ? ` · cost $${doc.costUsd.toFixed(2)}` : ""}
            </p>
          )}
        </div>
        {allowed && claudeConfigured && doc !== undefined && (
          busy ? (
            <button className="btn" onClick={stop}>
              Stop
            </button>
          ) : (
            <button className={doc ? "btn" : "btn btn-primary"} style={doc ? undefined : { color: "var(--on-accent)" }} onClick={() => run()}>
              {doc ? "Research again" : "Start deep research"}
            </button>
          )
        )}
      </div>

      {err && (
        <div className="mt-3">
          <ErrorState err={err} onRetry={() => run()} onConfirm={() => run(true)} />
        </div>
      )}

      {doc === undefined && <Skeleton className="mt-3" />}

      {doc === null && !busy && !err && (
        <div className="mt-2 max-w-3xl text-sm text-fg2">
          <p>
            Claude splits {name} into four or five research angles, sends a researcher to the web for each one, then writes a single report with numbered sources. A run
            takes three to six minutes and counts as one AI request.
          </p>
          {!allowed && (
            <p className="mt-3">
              Deep research is part of the Plus and Pro plans.{" "}
              <a href="/plans" style={{ color: "var(--accent)" }}>
                See plans
              </a>
            </p>
          )}
          {allowed && !claudeConfigured && <p className="mt-3">Claude is not set up on this site yet.</p>}
        </div>
      )}

      {busy && (
        <div className="mt-4">
          <p className="text-sm text-fg2" aria-live="polite">
            {phase === "planning" ? "Planning the research angles…" : phase === "researching" ? "Researchers are searching and reading. Keep this tab open." : "Writing the report from the researchers' notes…"}
          </p>
          {phase === "planning" && <Skeleton className="mt-3" lines={4} />}
          {rows.length > 0 && (
            <ul className="mt-3 divide-y" style={{ borderColor: "var(--border)" }}>
              {rows.map((r) => (
                <li key={r.topic.id} className="flex items-baseline gap-3 py-2 text-sm" style={{ borderColor: "var(--border)" }}>
                  <span
                    aria-hidden
                    className={`mt-1 h-2 w-2 shrink-0 self-start rounded-full ${r.state === "working" ? "animate-pulse" : ""}`}
                    style={{ background: r.state === "done" ? "var(--pos-mid)" : r.state === "failed" ? "var(--neg-mid)" : r.state === "working" ? "var(--accent)" : "var(--text-3)" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{r.topic.title}</span>
                    <span className="block truncate text-xs text-fg3">
                      {r.state === "done" ? `Notes in · ${r.sources} ${r.sources === 1 ? "source" : "sources"}` : r.state === "waiting" ? "Waiting" : r.activity}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {draft && (
            <div className="mt-4 border-t pt-4" style={{ borderColor: "var(--border)" }}>
              <Markdown>{draft}</Markdown>
            </div>
          )}
        </div>
      )}

      {doc && !busy && (
        <div className="mt-4">
          {doc.sample && <p className="mb-3 text-xs text-fg3">Demo placeholder. Nothing below was researched.</p>}
          <Markdown>{doc.report}</Markdown>
          {doc.sources.length > 0 && (
            <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--border)" }}>
              <h4 className="eyebrow">Sources</h4>
              <ol className="mt-2 space-y-1 text-sm">
                {doc.sources.map((s, i) => (
                  <li key={s.url} className="flex gap-2">
                    <span className="num w-7 shrink-0 text-right text-fg3">[{i + 1}]</span>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate hover:underline">
                      {s.title} <span className="text-fg3">· {host(s.url)}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <p className="mt-4 text-xs text-fg3">Research summary for your own analysis. It is not investment advice.</p>
        </div>
      )}
    </section>
  );
}
