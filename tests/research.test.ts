import { describe, expect, it } from "vitest";
import { readValue, signValue } from "../lib/auth/session";
import { PLANS } from "../lib/plans";
import { mergeSources } from "../lib/research/engine";

describe("signed run tickets", () => {
  it("round-trips a value", () => {
    const t = signValue({ u: 7, t: "AAPL", e: 123 });
    expect(readValue<{ u: number; t: string; e: number }>(t)).toEqual({ u: 7, t: "AAPL", e: 123 });
  });

  it("rejects an altered body or signature", () => {
    const t = signValue({ u: 7, t: "AAPL", e: 123 });
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ u: 1, t: "AAPL", e: 123 })).toString("base64url");
    expect(readValue(`${forged}.${sig}`)).toBeNull();
    expect(readValue(`${body}.${sig.slice(0, -2)}xx`)).toBeNull();
    expect(readValue(body)).toBeNull();
    expect(readValue(42)).toBeNull();
  });
});

describe("deep research", () => {
  it("merges sources without repeats and drops non-web links", () => {
    const note = (sources: { url: string; title: string }[]) => ({ topicId: "t", title: "T", text: "x", sources });
    const out = mergeSources([
      note([{ url: "https://a.example/1", title: "A" }, { url: "javascript:alert(1)", title: "bad" }]),
      note([{ url: "https://a.example/1", title: "A again" }, { url: "https://b.example/2", title: "" }]),
    ]);
    expect(out).toEqual([
      { url: "https://a.example/1", title: "A" },
      { url: "https://b.example/2", title: "https://b.example/2" },
    ]);
  });

  it("is a paid-plan feature", () => {
    expect(PLANS.free.deepResearch).toBe(false);
    expect(PLANS.plus.deepResearch).toBe(true);
    expect(PLANS.pro.deepResearch).toBe(true);
  });
});
