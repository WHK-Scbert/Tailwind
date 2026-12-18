import { describe, expect, it } from "vitest";
import { parseChatBody, trimChatHistory, CHAT_MAX_MESSAGES, CHAT_MAX_USER_CHARS } from "../lib/chatInput";
import { dataSourceLabel, resolveDataMode } from "../lib/data/composite";
import { fixtureFundamentals } from "../lib/data/fixture";
import { fundamentalsEmpty } from "../lib/data/fundamentals";
import { mapEarnings, mapFundamentals } from "../lib/data/yahoo";
import { BadRequestError } from "../lib/errors";

const KEYS = { FINNHUB_API_KEY: "f", TWELVEDATA_API_KEY: "t" };

describe("resolveDataMode", () => {
  it("defaults to Yahoo when nothing is set", () => {
    expect(resolveDataMode({})).toBe("yahoo");
  });
  it("uses the fixture only when asked, even if keys are present", () => {
    expect(resolveDataMode({ MARKET_DATA_PROVIDER: "fixture", ...KEYS })).toBe("fixture");
  });
  it("uses Finnhub + Twelve Data when both keys are present and nothing is set", () => {
    expect(resolveDataMode(KEYS)).toBe("finnhub");
  });
  it("needs both keys before switching away from Yahoo", () => {
    expect(resolveDataMode({ FINNHUB_API_KEY: "f" })).toBe("yahoo");
    expect(resolveDataMode({ TWELVEDATA_API_KEY: "t" })).toBe("yahoo");
  });
  it("honours an explicit finnhub or yahoo choice", () => {
    expect(resolveDataMode({ MARKET_DATA_PROVIDER: "finnhub" })).toBe("finnhub");
    expect(resolveDataMode({ MARKET_DATA_PROVIDER: "yahoo", ...KEYS })).toBe("yahoo");
  });
  it('keeps "live" working: keys → Finnhub, no keys → Yahoo', () => {
    expect(resolveDataMode({ MARKET_DATA_PROVIDER: "live", ...KEYS })).toBe("finnhub");
    expect(resolveDataMode({ MARKET_DATA_PROVIDER: "live" })).toBe("yahoo");
    expect(resolveDataMode({ MARKET_DATA_PROVIDER: " LIVE ", FINNHUB_API_KEY: "f" })).toBe("yahoo");
  });
  it("labels each source", () => {
    expect(dataSourceLabel("yahoo")).toMatch(/Yahoo/);
    expect(dataSourceLabel("finnhub")).toMatch(/Finnhub/);
    expect(dataSourceLabel("fixture")).toMatch(/sample/);
  });
});

describe("Yahoo mapping", () => {
  const summary = {
    price: { marketCap: 4.7e12, currency: "USD", regularMarketPrice: 328.73 },
    summaryDetail: { trailingPE: 36.4, dividendYield: 0.0033, beta: 1.07, fiftyTwoWeekLow: 243.42, fiftyTwoWeekHigh: 360.83 },
    defaultKeyStatistics: { forwardPE: 31.1, priceToBook: { raw: 42.6, fmt: "42.6" }, profitMargins: 0.276 },
    financialData: { recommendationKey: "buy", targetMeanPrice: 350.3, grossMargins: 0.488, totalRevenue: 4.78e11, financialCurrency: "USD" },
    recommendationTrend: { trend: [{ period: "0m", strongBuy: 6, buy: 20, hold: 12, sell: 3, strongSell: 3 }] },
  };
  it("maps quoteSummary modules to Fundamentals and leaves gaps as null", () => {
    const f = mapFundamentals("AAPL", summary, "2026-12-18T00:00:00.000Z");
    expect(f.source).toBe("yahoo");
    expect(f.valuation).toMatchObject({ marketCap: 4.7e12, trailingPE: 36.4, forwardPE: 31.1, priceToBook: 42.6, pegRatio: null });
    expect(f.margins).toMatchObject({ grossMargin: 0.488, profitMargin: 0.276, operatingMargin: null });
    expect(f.analyst).toMatchObject({ recommendation: "buy", targetMean: 350.3, currentPrice: 328.73 });
    expect(f.analyst.breakdown).toEqual({ strongBuy: 6, buy: 20, hold: 12, sell: 3, strongSell: 3 });
    expect(fundamentalsEmpty(f)).toBe(false);
  });
  it("treats an empty response as empty rather than failing", () => {
    const f = mapFundamentals("XYZ", {});
    expect(fundamentalsEmpty(f)).toBe(true);
    expect(f.analyst.recommendation).toBeNull();
  });
  it("merges EPS and revenue per quarter, oldest first", () => {
    const q = mapEarnings({
      earnings: {
        earningsChart: {
          quarterly: [
            { date: "3Q2026", actual: 2.1, estimate: 1.98, periodEndDate: "2026-09-30T00:00:00.000Z", reportedDate: "2026-11-02T21:30:00.000Z" },
            { date: "2Q2026", actual: 2.02, estimate: 1.89, periodEndDate: new Date("2026-06-30T00:00:00.000Z"), reportedDate: 1785443400 },
          ],
        },
        financialsChart: { quarterly: [{ date: "3Q2026", revenue: 114477000000 }] },
      },
      earningsHistory: { history: [{ quarter: "2026-03-31T00:00:00.000Z", epsActual: 2.01, epsEstimate: 1.94 }] },
    });
    expect(q.map((x) => x.period)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30"]);
    expect(q[2]).toEqual({ period: "2026-09-30", epsActual: 2.1, epsEstimate: 1.98, revenueActual: 114477000000, revenueEstimate: null, reportDate: "2026-11-02" });
    expect(q[1].reportDate).toBe("2026-07-30");
    expect(q[0]).toMatchObject({ epsActual: 2.01, revenueActual: null, reportDate: null });
  });
});

describe("fixtureFundamentals", () => {
  it("is deterministic and labelled as sample data", () => {
    const a = fixtureFundamentals("NVDA");
    expect(a.source).toBe("sample");
    expect(fixtureFundamentals("NVDA").valuation).toEqual(a.valuation);
    expect(fundamentalsEmpty(a)).toBe(false);
  });
});

describe("parseChatBody", () => {
  const user = (content = "hi") => ({ role: "user", content });
  const bot = (content = "hello") => ({ role: "assistant", content });
  it("accepts a conversation that starts and ends with the user", () => {
    const r = parseChatBody({ messages: [user(), bot(), user(" why? ")], confirm: true });
    expect(r.confirm).toBe(true);
    expect(r.messages).toHaveLength(3);
    expect(r.messages[2].content).toBe("why?");
  });
  it.each([
    ["no body", null],
    ["no messages", { messages: [] }],
    ["ends with assistant", { messages: [user(), bot()] }],
    ["starts with assistant", { messages: [bot(), user()] }],
    ["unknown role", { messages: [{ role: "system", content: "x" }] }],
    ["non-text content", { messages: [{ role: "user", content: [{ type: "text", text: "x" }] }] }],
    ["blank message", { messages: [user("   ")] }],
    ["message too long", { messages: [user("x".repeat(CHAT_MAX_USER_CHARS + 1))] }],
    ["too many messages", { messages: Array.from({ length: CHAT_MAX_MESSAGES + 1 }, (_, i) => (i % 2 ? bot() : user())) }],
  ])("rejects %s", (_name, body) => {
    expect(() => parseChatBody(body)).toThrow(BadRequestError);
  });
  it("trims long histories to recent turns starting with the user", () => {
    const long = Array.from({ length: 41 }, (_, i) => (i % 2 ? bot(`a${i}`) : user(`u${i}`))) as { role: "user" | "assistant"; content: string }[];
    const t = trimChatHistory(long);
    expect(t.length).toBeLessThanOrEqual(CHAT_MAX_MESSAGES);
    expect(t[0].role).toBe("user");
    expect(t[t.length - 1].content).toBe("u40");
    expect(() => parseChatBody({ messages: t })).not.toThrow();
  });
});
