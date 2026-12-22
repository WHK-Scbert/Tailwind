// Edit the factor list (spec 3.4): add, rename, remove (deactivate, so history stays linked).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, handleError, isUniqueViolation, readJson } from "@/lib/api";
import { getDb } from "@/lib/db";
import { factors } from "@/lib/db/schema";
import { allFactors } from "@/lib/queries";
import { requireOwner } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), name: z.string().trim().min(1).max(40), description: z.string().max(200).optional() }),
  z.object({ action: z.literal("rename"), id: z.number().int(), name: z.string().trim().min(1).max(40), description: z.string().max(200).optional() }),
  z.object({ action: z.literal("remove"), id: z.number().int() }),
  z.object({ action: z.literal("restore"), id: z.number().int() }),
]);

export async function GET() {
  try {
    return NextResponse.json({ factors: await allFactors() });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return apiError("bad_request", parsed.error.issues.map((i) => i.message).join("; "), 400);
  const b = parsed.data;
  try {
    // Factors are shared by every account's scores.
    await requireOwner();
    const db = await getDb();
    if (b.action === "add") {
      const clash = (await allFactors()).find((f) => f.name.toLowerCase() === b.name.toLowerCase());
      if (clash) {
        await db.update(factors).set({ active: true, description: b.description ?? clash.description }).where(eq(factors.id, clash.id));
      } else await db.insert(factors).values({ name: b.name, description: b.description ?? null, active: true });
    } else if (b.action === "rename") {
      await db.update(factors).set({ name: b.name, ...(b.description !== undefined ? { description: b.description } : {}) }).where(eq(factors.id, b.id));
    } else {
      await db.update(factors).set({ active: b.action === "restore" }).where(eq(factors.id, b.id));
    }
    return NextResponse.json({ factors: await allFactors() });
  } catch (e) {
    if (isUniqueViolation(e)) return apiError("bad_request", "A factor with that name already exists.", 409);
    return handleError(e);
  }
}
