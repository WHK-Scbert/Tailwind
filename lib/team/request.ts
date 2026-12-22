// Request parsing and NDJSON streaming shared by the /api/team routes.
import Anthropic from "@anthropic-ai/sdk";
import { assertBudget } from "../ai/budget";
import { AiNotConfiguredError, aiConfigured } from "../ai/client";
import { BadRequestError } from "../errors";
import { assertTeamAccess, TeamAccessError } from "./access";
import { requireAgentTeam } from "../auth/users";
import { TeamRefusalError, type TeamReports } from "./engine";
import { sampleMode } from "./sample";
import { LIMITS, sanitizeTeam, type StreamEvent, type TeamSpec } from "./types";

export interface TeamBody {
  team: TeamSpec;
  goal: string;
  confirm: boolean;
  /** Offline demo: answer with labelled sample output instead of calling Claude. */
  sample: boolean;
  raw: Record<string, unknown>;
}

/** Validates the parts every team request shares, and checks Claude is set up and within budget. */
export async function readTeamBody(req: Request): Promise<TeamBody> {
  await requireAgentTeam();
  assertTeamAccess(req);
  let raw: Record<string, unknown>;
  try {
    raw = (await req.json()) as Record<string, unknown>;
  } catch {
    throw new BadRequestError("Request body must be JSON.");
  }
  if (!raw || typeof raw !== "object") throw new BadRequestError("Request body must be a JSON object.");
  const team = sanitizeTeam(raw.team);
  if (!team) throw new BadRequestError(`A team needs between 1 and ${LIMITS.maxAgents} agents.`);
  const goal = typeof raw.goal === "string" ? raw.goal.trim() : "";
  if (!goal) throw new BadRequestError("Give the team a goal.");
  if (goal.length > LIMITS.goalChars) throw new BadRequestError(`The goal is longer than ${LIMITS.goalChars} characters.`);
  const sample = sampleMode();
  if (!sample && !aiConfigured()) throw new AiNotConfiguredError();
  const confirm = raw.confirm === true;
  if (!sample) await assertBudget(confirm);
  return { team, goal, confirm, sample, raw };
}

export function readReports(team: TeamSpec, raw: unknown): TeamReports {
  const out: TeamReports = {};
  if (!raw || typeof raw !== "object") return out;
  for (const a of team.agents) {
    const rounds = (raw as Record<string, unknown>)[a.id];
    if (!Array.isArray(rounds)) continue;
    out[a.id] = rounds.slice(0, LIMITS.maxFollowUps + 1).flatMap((r) => {
      if (!r || typeof r !== "object") return [];
      const o = r as Record<string, unknown>;
      return [
        {
          command: typeof o.command === "string" ? o.command.slice(0, LIMITS.commandChars) : "",
          output: typeof o.output === "string" ? o.output.slice(0, LIMITS.outputChars) : "",
          failed: o.failed === true,
        },
      ];
    });
  }
  return out;
}

function errorEvent(e: unknown): StreamEvent {
  if (e instanceof TeamRefusalError) return { type: "error", error: e.message, kind: "refusal" };
  if (e instanceof Anthropic.AuthenticationError) return { type: "error", error: "Claude rejected the API key. Check ANTHROPIC_API_KEY.", kind: "config" };
  if (e instanceof Anthropic.RateLimitError) return { type: "error", error: "Claude's rate limit was reached. Wait a minute and run again.", kind: "rate_limited" };
  if (e instanceof Anthropic.APIUserAbortError) return { type: "error", error: "Stopped.", kind: "aborted" };
  if (e instanceof Anthropic.APIError) return { type: "error", error: `Claude API error${e.status ? ` ${e.status}` : ""}: ${e.message}`, kind: "provider" };
  return { type: "error", error: (e as Error)?.message ?? "Unexpected error", kind: "server" };
}

/** Runs `work` and streams what it emits as one JSON object per line. */
export function ndjson(work: (emit: (e: StreamEvent) => void) => Promise<void>) {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: StreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        } catch {
          open = false; // the browser went away
        }
      };
      try {
        await work(emit);
      } catch (e) {
        if (!(e instanceof Anthropic.APIUserAbortError)) console.error(e);
        emit(errorEvent(e));
      }
      open = false;
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}

/** JSON routes: turn Claude errors into the same shape the UI already understands. */
export function teamJsonError(e: unknown): Response | null {
  if (e instanceof TeamAccessError) return Response.json({ error: e.message, kind: "team_password" }, { status: 401 });
  if (e instanceof BadRequestError || e instanceof AiNotConfiguredError) return null; // handled by handleError
  const ev = errorEvent(e);
  if (ev.type !== "error" || ev.kind === "server") return null;
  const status = ev.kind === "rate_limited" ? 429 : ev.kind === "config" ? 503 : ev.kind === "refusal" ? 422 : 502;
  return Response.json({ error: ev.error, kind: ev.kind }, { status });
}
