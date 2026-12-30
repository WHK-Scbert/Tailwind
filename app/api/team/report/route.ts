import { handleError } from "@/lib/api";
import { getLocale } from "@/lib/i18n/server";
import { writeReport } from "@/lib/team/engine";
import { sampleReport } from "@/lib/team/sample";
import { ndjson, readReports, readTeamBody, teamJsonError } from "@/lib/team/request";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The lead agent writes the final briefing from all reports, streamed as it is written. */
export async function POST(req: Request) {
  try {
    const { team, goal, raw, sample } = await readTeamBody(req);
    const reports = readReports(team, raw.reports);
    const locale = await getLocale();
    return ndjson(async (emit) => {
      if (sample) return sampleReport(team, goal, emit, req.signal);
      const result = await writeReport(team, goal, reports, { signal: req.signal, onText: (delta) => emit({ type: "text", delta }) }, locale);
      emit({ type: "done", text: result.text, sources: [], costUsd: result.costUsd });
    });
  } catch (e) {
    return teamJsonError(e) ?? handleError(e);
  }
}
