import { describe, expect, it } from "vitest";
import { replyLanguageInstruction } from "@/lib/i18n/ai";
import { LOCALES, LOCALE_INFO, fmt, pickLocale } from "@/lib/i18n/config";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { PLAN_IDS } from "@/lib/plans";

/** Every key path in a dictionary, with arrays counted by length so a list cannot lose an item. */
function shape(v: unknown, path = ""): string[] {
  if (typeof v === "string") return [path];
  if (Array.isArray(v)) return [`${path}[${v.length}]`, ...v.flatMap((x, i) => shape(x, `${path}[${i}]`))];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => shape(x, path ? `${path}.${k}` : k));
  return [`${path}:${typeof v}`];
}

describe("pickLocale", () => {
  it("prefers the saved choice", () => {
    expect(pickLocale("th", "en-US,en;q=0.9")).toBe("th");
    expect(pickLocale("en", "th-TH")).toBe("en");
  });
  it("falls back to the browser's languages, by weight", () => {
    expect(pickLocale(undefined, "th-TH,th;q=0.9,en;q=0.8")).toBe("th");
    expect(pickLocale(undefined, "fr-FR,th;q=0.5,en;q=0.7")).toBe("en");
    expect(pickLocale(undefined, "fr-FR,th;q=0.5")).toBe("th");
  });
  it("ignores unknown values and defaults to English", () => {
    expect(pickLocale("xx", null)).toBe("en");
    expect(pickLocale(null, "de,fr")).toBe("en");
    expect(pickLocale(null, "th;q=0")).toBe("en");
  });
});

describe("fmt", () => {
  it("fills placeholders and leaves unknown ones", () => {
    expect(fmt("{n} of {max}", { n: 3 })).toBe("3 of {max}");
    expect(fmt("${n} ต่อเดือน", { n: 12 })).toBe("$12 ต่อเดือน");
  });
});

describe("dictionaries", () => {
  const english = shape(DICTIONARIES.en).filter((p) => !p.startsWith("nav.links") && !p.startsWith("stock.tabs"));
  for (const locale of LOCALES) {
    it(`${locale} has every English string and lists of the same length`, () => {
      const mine = shape(DICTIONARIES[locale]);
      expect(english.filter((p) => !mine.includes(p))).toEqual([]);
      expect(Object.keys(DICTIONARIES[locale].nav.links).sort()).toEqual(Object.keys(DICTIONARIES.en.nav.links).sort());
      expect(Object.keys(DICTIONARIES[locale].stock.tabs).sort()).toEqual(Object.keys(DICTIONARIES.en.stock.tabs).sort());
      for (const id of PLAN_IDS) expect(DICTIONARIES[locale].planInfo[id].features.length).toBeGreaterThan(0);
    });
    it(`${locale} keeps every {placeholder} of the English text`, () => {
      const walk = (en: unknown, other: unknown, path: string): string[] => {
        if (typeof en === "string") {
          const want = (en.match(/\{\w+\}/g) ?? []).sort().join();
          const got = (typeof other === "string" ? other.match(/\{\w+\}/g) ?? [] : []).sort().join();
          return want === got ? [] : [path];
        }
        if (en && typeof en === "object") return Object.entries(en).flatMap(([k, x]) => walk(x, (other as Record<string, unknown>)?.[k], `${path}.${k}`));
        return [];
      };
      expect(walk(DICTIONARIES.en, DICTIONARIES[locale], locale)).toEqual([]);
    });
  }
});

describe("replyLanguageInstruction", () => {
  it("adds nothing for English and names the language otherwise", () => {
    expect(replyLanguageInstruction("en")).toBe("");
    expect(replyLanguageInstruction("th")).toContain("Thai");
    expect(LOCALE_INFO.th.intl).toContain("gregory");
  });
});

describe("stock chat language", () => {
  async function systemFor(locale: "en" | "th") {
    const { streamChatReply } = await import("@/lib/ai/chat");
    let params: { system: { text: string; cache_control?: unknown }[] } | null = null;
    const client = {
      messages: {
        stream(p: typeof params) {
          params = p;
          return { on() {}, finalMessage: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [] }) };
        },
      },
    };
    const res = streamChatReply({ client: client as never, snapshot: "{}", messages: [{ role: "user", content: "hi" }], locale });
    await res.text();
    return params!.system;
  }
  it("adds the language after the cached data only when it is not English", async () => {
    expect(await systemFor("en")).toHaveLength(2);
    const th = await systemFor("th");
    expect(th).toHaveLength(3);
    expect(th[1].cache_control).toBeTruthy();
    expect(th[2].text).toContain("Thai");
  });
});
