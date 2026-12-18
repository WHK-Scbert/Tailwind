import { describe, expect, it } from "vitest";
import { assertTeamAccess, TEAM_PASSWORD_HEADER, TeamAccessError, teamLock } from "../lib/team/access";
import { finalText, sourcesOf } from "@/lib/team/engine";
import { DEFAULT_TEAM, LIMITS, sanitizeTeam } from "@/lib/team/types";

type Blocks = Parameters<typeof finalText>[0];

describe("sanitizeTeam", () => {
  it("accepts the built-in team unchanged in shape", () => {
    const t = sanitizeTeam(DEFAULT_TEAM)!;
    expect(t.agents.map((a) => a.id)).toEqual(DEFAULT_TEAM.agents.map((a) => a.id));
    expect(t.maxFollowUps).toBe(DEFAULT_TEAM.maxFollowUps);
  });

  it("rejects input with no usable agents", () => {
    expect(sanitizeTeam(null)).toBeNull();
    expect(sanitizeTeam({ name: "x" })).toBeNull();
    expect(sanitizeTeam({ agents: [] })).toBeNull();
    expect(sanitizeTeam({ agents: ["nope", 3] })).toBeNull();
  });

  it("caps the number of agents, field lengths and follow-up rounds", () => {
    const agents = Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, name: "n".repeat(500), description: "d".repeat(5000), model: "opus", webSearch: true }));
    const t = sanitizeTeam({ agents, maxFollowUps: 99, ceoBrief: "b".repeat(9000) })!;
    expect(t.agents).toHaveLength(LIMITS.maxAgents);
    expect(t.agents[0].name).toHaveLength(LIMITS.nameChars);
    expect(t.agents[0].description).toHaveLength(LIMITS.descriptionChars);
    expect(t.ceoBrief).toHaveLength(LIMITS.briefChars);
    expect(t.maxFollowUps).toBe(LIMITS.maxFollowUps);
  });

  it("makes agent ids unique and safe, and falls back to Opus for unknown models", () => {
    const t = sanitizeTeam({ agents: [{ id: "a b<c>", model: "gpt" }, { id: "abc" }, { id: "abc" }] })!;
    expect(new Set(t.agents.map((a) => a.id)).size).toBe(3);
    expect(t.agents.every((a) => /^[A-Za-z0-9_-]+$/.test(a.id))).toBe(true);
    expect(t.agents[0].model).toBe("opus");
    expect(t.agents[1].webSearch).toBe(true);
  });
});

describe("reading an agent's turn", () => {
  const content = [
    { type: "text", text: "Let me look.", citations: null },
    { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "jobs report" } },
    {
      type: "web_search_tool_result",
      tool_use_id: "s1",
      content: [
        { type: "web_search_result", url: "https://a.example/one", title: "One" },
        { type: "web_search_result", url: "https://b.example/two", title: "Two" },
      ],
    },
    { type: "thinking", thinking: "", signature: "x" },
    { type: "text", text: "Payrolls rose. ", citations: [{ type: "web_search_result_location", url: "https://b.example/two", title: "Two", cited_text: "..." }] },
    { type: "text", text: "Unemployment held.", citations: null },
  ] as unknown as Blocks;

  it("keeps only the text written after the last tool result", () => {
    expect(finalText(content)).toBe("Payrolls rose. Unemployment held.");
  });

  it("prefers cited pages over everything the search returned", () => {
    expect(sourcesOf(content)).toEqual([{ url: "https://b.example/two", title: "Two" }]);
  });

  it("falls back to search results when nothing is cited, and drops non-http links", () => {
    const uncited = [
      { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "javascript:alert(1)", title: "bad" }, { type: "web_search_result", url: "https://ok.example", title: "ok" }] },
      { type: "text", text: "Done.", citations: null },
    ] as unknown as Blocks;
    expect(sourcesOf(uncited)).toEqual([{ url: "https://ok.example", title: "ok" }]);
  });

  it("treats a failed search (error object instead of a list) as no sources", () => {
    const failed = [{ type: "web_search_tool_result", tool_use_id: "s1", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } }, { type: "text", text: "x", citations: null }] as unknown as Blocks;
    expect(sourcesOf(failed)).toEqual([]);
  });
});

describe("agent team password", () => {
  const req = (pw?: string) => new Request("http://x/api/team/plan", { method: "POST", headers: pw === undefined ? {} : { [TEAM_PASSWORD_HEADER]: pw } });
  it("asks nothing locally when no password is set", () => {
    expect(teamLock({})).toBe("open");
    expect(() => assertTeamAccess(req(), {})).not.toThrow();
  });
  it("stays locked on Vercel until a password is set", () => {
    expect(teamLock({ VERCEL: "1" })).toBe("unset");
    expect(() => assertTeamAccess(req("anything"), { VERCEL: "1" })).toThrow(TeamAccessError);
  });
  it("accepts only the right password", () => {
    const env = { TEAM_PASSWORD: "correct horse", VERCEL: "1" };
    expect(teamLock(env)).toBe("password");
    expect(() => assertTeamAccess(req("correct horse"), env)).not.toThrow();
    expect(() => assertTeamAccess(req("correct"), env)).toThrow(TeamAccessError);
    expect(() => assertTeamAccess(req(""), env)).toThrow(TeamAccessError);
    expect(() => assertTeamAccess(req(), env)).toThrow(TeamAccessError);
  });
});
