// Edit the factor list (spec 3.4): add, rename, remove (deactivate, so history stays linked).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, handleError, readJson } from "@/lib/api";
import { getDb } from "@/lib/db";
import { factors } from "@/lib/db/schema";
import { allFactors } from "@/lib/queries";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), name: z.string().trim().min(1).max(40), description: z.string().max(200).optional() }),
  z.object({ action: z.literal("rename"), id: z.number().int(), name: z.string().trim().min(1).max(40), description: z.string().max(200).optional() }),
  z.object({ action: z.literal("remove"), id: z.number().int() }),
  z.object({ action: z.literal("restore"), id: z.number().int() }),
]);

export async function GET() {
  return NextResponse.json({ factors: allFactors() });
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return apiError("bad_request", parsed.error.issues.map((i) => i.message).join("; "), 400);
  const b = parsed.data;
  const db = getDb();
  try {
    if (b.action === "add") {
      const clash = allFactors().find((f) => f.name.toLowerCase() === b.name.toLowerCase());
      if (clash) {
        db.update(factors).set({ active: true, description: b.description ?? clash.description }).where(eq(factors.id, clash.id)).run();
      } else db.insert(factors).values({ name: b.name, description: b.description ?? null, active: true }).run();
    } else if (b.action === "rename") {
      db.update(factors).set({ name: b.name, ...(b.description !== undefined ? { description: b.description } : {}) }).where(eq(factors.id, b.id)).run();
    } else {
      db.update(factors).set({ active: b.action === "restore" }).where(eq(factors.id, b.id)).run();
    }
    return NextResponse.json({ factors: allFactors() });
  } catch (e) {
    if (String((e as Error).message).includes("UNIQUE")) return apiError("bad_request", "A factor with that name already exists.", 409);
    return handleError(e);
  }
}
