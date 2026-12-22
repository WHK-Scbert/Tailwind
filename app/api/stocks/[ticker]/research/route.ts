// Deep research on one stock. The browser drives the run, one request per step:
//   GET                                   the stored report, if any
//   POST { step: "plan", confirm }        checks plan and budget, returns the angles and a run ticket
//   POST { step: "topic", ticket, topic } one researcher; streams activity, then its notes
//   POST { step: "report", ticket, notes, costUsd }   the report writer; streams the report and stores it
// Only the plan step counts against the daily allowance. The later steps need the ticket it issues.
import { NextResponse } from "next/server";
import { assertBudget } from "@/lib/ai/budget";
import { aiConfigured, AiNotConfiguredError } from "@/lib/ai/client";
import { BadRequestError, handleError, notFound, readJson, tickerParam } from "@/lib/api";
import { uid } from "@/lib/auth/current";
import { readValue, signValue } from "@/lib/auth/session";
import { requireDeepResearch } from "@/lib/auth/users";
import { planResearch, runResearcher, storedResearch, writeResearchReport, type ResearchStock } from "@/lib/research/engine";
import { samplePlan, sampleReport, sampleResearcher } from "@/lib/research/sample";
import { RESEARCH_LIMITS, type ResearchNote, type ResearchTopic } from "@/lib/research/types";
import { ndjson, teamJsonError } from "@/lib/team/request";
import { sampleMode } from "@/lib/team/sample";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

interface Ticket {
  u: number;
  t: string;
  e: number;
}

type Params = { params: Promise<{ ticker: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    return NextResponse.json({ research: await storedResearch(stock.ticker) });
  } catch (e) {
    return handleError(e);
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function readTopic(raw: unknown): ResearchTopic {
  const o = (raw ?? {}) as Record<string, unknown>;
  const topic = {
    id: str(o.id, 20),
    title: str(o.title, 80),
    objective: str(o.objective, 600),
    questions: Array.isArray(o.questions) ? o.questions.slice(0, 6).map((q) => str(q, 300)).filter(Boolean) : [],
    sources: str(o.sources, 400),
  };
  if (!topic.id || !topic.title || !topic.objective) throw new BadRequestError("The research angle is incomplete.");
  return topic;
}

function readNotes(raw: unknown): ResearchNote[] {
  if (!Array.isArray(raw)) throw new BadRequestError("Send the researchers' notes.");
  const notes = raw.slice(0, RESEARCH_LIMITS.maxTopics).map((n) => {
    const o = (n ?? {}) as Record<string, unknown>;
    return {
      topicId: str(o.topicId, 20),
      title: str(o.title, 80),
      text: str(o.text, RESEARCH_LIMITS.noteChars),
      sources: Array.isArray(o.sources)
        ? o.sources.slice(0, 15).map((s) => ({ url: str((s as Record<string, unknown>)?.url, 600), title: str((s as Record<string, unknown>)?.title, 200) })).filter((s) => /^https?:\/\//i.test(s.url))
        : [],
    };
  });
  const usable = notes.filter((n) => n.title && n.text);
  if (usable.length < 2) throw new BadRequestError("Too few researchers finished to write a report. Run the research again.");
  return usable;
}

export async function POST(req: Request, { params }: Params) {
  const { ticker, stock: row } = await tickerParam(params);
  if (!row) return notFound(ticker);
  const stock: ResearchStock = { ticker: row.ticker, name: row.name, sector: row.sector, industry: row.industry };
  const body = await readJson<Record<string, unknown>>(req);
  try {
    const user = await uid();
    const sample = sampleMode();
    if (!sample && !aiConfigured()) throw new AiNotConfiguredError();

    if (body.step === "plan") {
      await requireDeepResearch();
      if (!sample) await assertBudget(body.confirm === true);
      const ticket = signValue({ u: user, t: stock.ticker, e: Date.now() + RESEARCH_LIMITS.ticketMinutes * 60_000 } satisfies Ticket);
      if (sample) return NextResponse.json({ topics: samplePlan(stock), ticket, costUsd: 0 });
      const plan = await planResearch(stock, req.signal);
      return NextResponse.json({ topics: plan.topics, ticket, costUsd: plan.costUsd });
    }

    const ticket = readValue<Ticket>(body.ticket);
    if (!ticket || ticket.u !== user || ticket.t !== stock.ticker || ticket.e < Date.now()) {
      throw new BadRequestError("This research run has expired. Start it again.");
    }

    if (body.step === "topic") {
      const topic = readTopic(body.topic);
      return ndjson(async (emit) => {
        if (sample) {
          const note = await sampleResearcher(topic, emit);
          return emit({ type: "done", text: note.text, sources: note.sources, costUsd: 0 });
        }
        const note = await runResearcher(stock, topic, { signal: req.signal, onActivity: (label) => emit({ type: "activity", label }) });
        emit({ type: "done", text: note.text, sources: note.sources, costUsd: note.costUsd });
      });
    }

    if (body.step === "report") {
      const notes = readNotes(body.notes);
      const prior = typeof body.costUsd === "number" && body.costUsd >= 0 && body.costUsd < 100 ? body.costUsd : 0;
      return ndjson(async (emit) => {
        const doc = sample
          ? await sampleReport(stock, notes, emit)
          : await writeResearchReport(stock, notes, prior, { signal: req.signal, onText: (delta) => emit({ type: "text", delta }) });
        emit({ type: "done", text: doc.report, sources: doc.sources, costUsd: doc.costUsd });
      });
    }

    throw new BadRequestError('Send step "plan", "topic" or "report".');
  } catch (e) {
    return teamJsonError(e) ?? handleError(e);
  }
}
