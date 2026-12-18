// Saved agent teams and past runs.
//   GET                       { durable, teams, runs }   runs newest first
//   PUT    { kind, doc }      insert or replace one team or run
//   DELETE ?kind=team&id=...  remove one
import { NextResponse } from "next/server";
import { BadRequestError, handleError } from "@/lib/api";
import { MAX_DOC_BYTES, deleteTeamDoc, docId, docKind, listTeamStore, saveTeamDoc, teamStoreIsDurable } from "@/lib/team/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Without a lasting database the browser stays in charge, so there is nothing useful to send.
    if (!teamStoreIsDurable()) return NextResponse.json({ durable: false, teams: [], runs: [] });
    return NextResponse.json({ durable: true, ...(await listTeamStore()) });
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(req: Request) {
  try {
    const text = await req.text();
    if (Buffer.byteLength(text) > MAX_DOC_BYTES + 1000) throw new BadRequestError("That is too large to save.");
    let body: { kind?: unknown; doc?: unknown };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      throw new BadRequestError("Request body must be JSON.");
    }
    if (!body || typeof body !== "object") throw new BadRequestError("Send { kind, doc }.");
    const id = await saveTeamDoc(docKind(body.kind), body.doc);
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    await deleteTeamDoc(docKind(q.get("kind")), docId(q.get("id")));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
