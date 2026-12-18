import { BadRequestError, handleError } from "@/lib/api";
import { runAgent } from "@/lib/team/engine";
import { ndjson, readReports, readTeamBody, teamJsonError } from "@/lib/team/request";
import { sampleAgent } from "@/lib/team/sample";
import { LIMITS } from "@/lib/team/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Runs one agent on one assignment and streams its progress and report. */
export async function POST(req: Request) {
  try {
    const { team, goal, raw, sample } = await readTeamBody(req);
    const agentId = typeof raw.agentId === "string" ? raw.agentId : "";
    if (!team.agents.some((a) => a.id === agentId)) throw new BadRequestError("Unknown agent.");
    const command = typeof raw.command === "string" ? raw.command.trim() : "";
    if (!command) throw new BadRequestError("The agent needs an assignment.");
    if (command.length > LIMITS.commandChars) throw new BadRequestError(`The assignment is longer than ${LIMITS.commandChars} characters.`);
    const previous = (readReports(team, { [agentId]: raw.previous })[agentId] ?? []).filter((p) => !p.failed && p.output);

    return ndjson(async (emit) => {
      if (sample) return sampleAgent(team, agentId, command, previous.length > 0, emit, req.signal);
      const result = await runAgent(
        { team, agentId, goal, command, previous },
        { signal: req.signal, onText: (delta) => emit({ type: "text", delta }), onActivity: (label) => emit({ type: "activity", label }) },
      );
      emit({ type: "done", text: result.text, sources: result.sources, costUsd: result.costUsd });
    });
  } catch (e) {
    return teamJsonError(e) ?? handleError(e);
  }
}
