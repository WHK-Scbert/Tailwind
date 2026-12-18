import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { planRun } from "@/lib/team/engine";
import { samplePlan } from "@/lib/team/sample";
import { readTeamBody, teamJsonError } from "@/lib/team/request";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The lead agent turns the goal into one assignment per agent. */
export async function POST(req: Request) {
  try {
    const { team, goal, sample } = await readTeamBody(req);
    if (sample) return NextResponse.json(samplePlan(team, goal));
    return NextResponse.json(await planRun(team, goal, req.signal));
  } catch (e) {
    return teamJsonError(e) ?? handleError(e);
  }
}
