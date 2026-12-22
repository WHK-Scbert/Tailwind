// Accounts, sessions and plans, against an in-memory Postgres.
import { beforeAll, describe, expect, it } from "vitest";
import { useTestDb } from "../lib/db";
import { makeSession, readSession, SESSION_DAYS } from "../lib/auth/session";
import { accountById, createUser, hashPassword, passwordMatches, signIn } from "../lib/auth/users";
import { uid } from "../lib/auth/current";
import { PLANS, PUBLIC_PLANS, planOf } from "../lib/plans";

beforeAll(async () => {
  await useTestDb();
});

describe("session cookie", () => {
  it("round-trips an account id", () => {
    expect(readSession(makeSession(42))).toBe(42);
  });
  it("rejects a missing, altered or forged value", () => {
    const good = makeSession(42);
    const [body, sig] = good.split(".");
    const other = Buffer.from(JSON.stringify({ u: 1, e: Date.now() + 1e9 })).toString("base64url");
    expect(readSession(undefined)).toBeNull();
    expect(readSession("")).toBeNull();
    expect(readSession("nonsense")).toBeNull();
    expect(readSession(`${other}.${sig}`)).toBeNull();
    expect(readSession(`${body}.${sig.slice(0, -2)}xx`)).toBeNull();
    expect(readSession(body)).toBeNull();
  });
  it("expires", () => {
    const now = Date.now();
    const s = makeSession(7, now);
    expect(readSession(s, now + (SESSION_DAYS - 1) * 86400_000)).toBe(7);
    expect(readSession(s, now + (SESSION_DAYS + 1) * 86400_000)).toBeNull();
  });
});

describe("passwords", () => {
  it("stores a salted hash and checks it", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).not.toBe(b);
    expect(a).not.toContain("correct horse");
    expect(await passwordMatches("correct horse battery", a)).toBe(true);
    expect(await passwordMatches("wrong", a)).toBe(false);
    expect(await passwordMatches("x", "not-a-hash")).toBe(false);
  });
});

describe("accounts", () => {
  const password = "test-only-password-1";

  it("outside a request the account is 0 (everything)", async () => {
    expect(await uid()).toBe(0);
  });

  it("signs up, then signs in, with the email case ignored", async () => {
    const a = await createUser({ email: "  Person@Example.com ", password, name: "Pat" });
    expect(a.email).toBe("person@example.com");
    expect(a.name).toBe("Pat");
    const again = await signIn({ email: "PERSON@example.com", password });
    expect(again.id).toBe(a.id);
    expect((await accountById(a.id))?.email).toBe("person@example.com");
  });

  it("refuses a second account with the same email", async () => {
    await expect(createUser({ email: "person@example.com", password })).rejects.toThrow(/already an account/);
  });

  it("refuses bad input", async () => {
    await expect(createUser({ email: "not-an-email", password })).rejects.toThrow(/valid email/);
    await expect(createUser({ email: "short@example.com", password: "1234567" })).rejects.toThrow(/at least 8/);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await signIn({ email: "person@example.com", password: "wrong-password" }).catch((e: Error) => e.message);
    const unknown = await signIn({ email: "nobody@example.com", password }).catch((e: Error) => e.message);
    expect(wrong).toBe(unknown);
  });

  it("locks sign-in after repeated wrong passwords", async () => {
    await createUser({ email: "locked@example.com", password });
    for (let i = 0; i < 8; i++) await signIn({ email: "locked@example.com", password: "wrong-password" }).catch(() => null);
    await expect(signIn({ email: "locked@example.com", password })).rejects.toThrow(/Too many/);
  });
});

describe("plans", () => {
  it("start at a free tier and grow", () => {
    expect(PUBLIC_PLANS.map((p) => p.id)).toEqual(["free", "plus", "pro"]);
    expect(PLANS.free.priceUsd).toBe(0);
    expect(PLANS.free.stocks).toBeLessThan(PLANS.plus.stocks);
    expect(PLANS.plus.aiPerDay).toBeLessThan(PLANS.pro.aiPerDay);
    expect(PLANS.free.agentTeam).toBe(false);
    expect(PLANS.pro.agentTeam).toBe(true);
  });
  it("an unknown plan name falls back to free", () => {
    expect(planOf("gold").id).toBe("free");
    expect(planOf(null).id).toBe("free");
  });
});
