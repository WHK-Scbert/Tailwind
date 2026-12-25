import { describe, expect, it } from "vitest";
import { CRYPTO_PROFILE, isCrypto, validTicker } from "../lib/asset";
import { CryptoAwareProvider } from "../lib/data/composite";
import { FixtureProvider } from "../lib/data/fixture";
import { compositeOutlook, DEFAULT_WEIGHTS, weightsFor } from "../lib/scoring/composite";

describe("crypto tickers", () => {
  it("tells a cryptocurrency pair from a stock", () => {
    expect(isCrypto("BTC-USD")).toBe(true);
    expect(isCrypto("1INCH-USD")).toBe(true);
    expect(isCrypto("AAPL")).toBe(false);
    expect(isCrypto("BRK-B")).toBe(false);
    expect(isCrypto("BTC-EUR")).toBe(false);
  });

  it("accepts stocks and crypto pairs, rejects the rest", () => {
    for (const t of ["AAPL", "BRK.B", "BRK-B", "BTC-USD", "1INCH-USD"]) expect(validTicker(t)).toBe(true);
    for (const t of ["", "aapl", "1ABC", "BTC/USD", "TOOLONGTICKER"]) expect(validTicker(t)).toBe(false);
  });
});

describe("crypto data", () => {
  const fx = new FixtureProvider();
  const p = new CryptoAwareProvider(fx, fx);

  it("marks the profile as a cryptocurrency", async () => {
    const profile = await p.getCompanyProfile("BTC-USD");
    expect(profile).toMatchObject(CRYPTO_PROFILE);
    expect((await p.getCompanyProfile("AAPL")).sector).not.toBe(CRYPTO_PROFILE.sector);
  });

  it("returns no earnings for a cryptocurrency", async () => {
    expect(await p.getEarningsHistory("BTC-USD")).toEqual([]);
    expect(await p.getEarningsCalendar("BTC-USD")).toBeNull();
    expect((await p.getEarningsHistory("AAPL")).length).toBeGreaterThan(0);
  });

  it("finds a coin by name", async () => {
    const hits = await p.searchSymbols("bitcoin");
    expect(hits.find((h) => h.ticker === "BTC-USD")?.type).toBe("Crypto");
  });

  it("adds crypto matches from the crypto provider when another provider serves stocks", async () => {
    const stocksOnly = Object.assign(new FixtureProvider(), { searchSymbols: async () => [{ ticker: "ETHE", name: "Some fund", type: "ETF" }] });
    const hits = await new CryptoAwareProvider(stocksOnly, fx).searchSymbols("eth");
    expect(hits.map((h) => h.ticker)).toEqual(["ETHE", "ETH-USD"]);
  });
});

describe("crypto score weights", () => {
  it("shares the earnings weight among the other three", () => {
    const w = weightsFor(true);
    expect(w.earnings).toBe(0);
    expect(w.market_exposure + w.technical + w.news).toBeCloseTo(1);
    expect(weightsFor(false)).toBe(DEFAULT_WEIGHTS);
  });

  it("ignores the earnings sub-score for a cryptocurrency", () => {
    const sub = { market_exposure: 4, technical: 4, news: 4, earnings: -5 };
    expect(compositeOutlook(sub, weightsFor(true)).outlook).toBe(4);
  });
});
