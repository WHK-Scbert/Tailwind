// Who is making this request. Server only.
import { headers } from "next/headers";
import { USER_HEADER } from "./session";

export class AuthRequiredError extends Error {
  constructor() {
    super("Sign in to continue.");
    this.name = "AuthRequiredError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Only the site owner can do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * The signed-in account id, from the header proxy.ts sets after checking the session cookie.
 * Returns null on a request with no session (a public page).
 * Returns 0 outside a request: tests, scripts and scheduled jobs. Account 0 is "everything":
 * it sees every stock, and it owns the data stored before accounts existed.
 */
export async function userIdOrNull(): Promise<number | null> {
  let h: Awaited<ReturnType<typeof headers>>;
  try {
    h = await headers();
  } catch {
    return 0;
  }
  const n = Number(h.get(USER_HEADER));
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** The signed-in account id (0 outside a request). Throws on a request with no session. */
export async function uid(): Promise<number> {
  const u = await userIdOrNull();
  if (u === null) throw new AuthRequiredError();
  return u;
}
