import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { reviewRun } from "@/lib/team/engine";
import { readReports, readTeamBody, teamJsonError } from "@/lib/team/request";
import { sampleReview } from "@/lib/team/sample";
import { LIMITS } from "@/lib/team/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The lead agent reads every report and decides which agents need to go back for more. */
export async function POST(req: Request) {
  try {
    const { team, goal, raw, sample } = await readTeamBody(req);
    const round = Math.min(LIMITS.maxFollowUps + 1, Math.max(1, Number(raw.round) || 1));
    const followUpsLeft = Math.max(0, team.maxFollowUps - (round - 1));
    const reports = readReports(team, raw.reports);
    const result = sample ? sampleReview(team, reports, round, followUpsLeft) : await reviewRun(team, goal, reports, round, followUpsLeft, req.signal);
    return NextResponse.json(result);
  } catch (e) {
    return teamJsonError(e) ?? handleError(e);
  }
}
