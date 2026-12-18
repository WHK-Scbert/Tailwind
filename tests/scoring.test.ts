import { describe, expect, it } from "vitest";
import { technicalScore, type TechnicalSnapshot } from "@/lib/scoring/technical";
import { marketExposureScore } from "@/lib/scoring/exposure";
import { compositeOutlook, outlookConfidence } from "@/lib/scoring/composite";
import { roundHalfAway, scoreAriaLabel } from "@/lib/scoring/util";

function snap(p: Partial<TechnicalSnapshot>): TechnicalSnapshot {
  return {
    price: 100, sma20: null, sma50: 90, sma200: 80, rsi14: 60, macd: 1, macdSignal: 0.5, macdHist: 0.5,
    bbUpper: null, bbLower: null, high52w: null, low52w: null, pctOf52wRange: null, volume: null,
    avgVolume20: null, support: [], resistance: [], historyDays: 260, ...p,
  };
}

const applied = (r: ReturnType<typeof technicalScore>) => r.rules.filter((x) => x.applied).map((x) => x.rule).sort();

describe("technical rule table (spec 4.5)", () => {
  it("scores a clean uptrend +5", () => {
    const r = technicalScore(snap({}));
    expect(r.raw).toBe(5);
    expect(r.score).toBe(5);
    expect(r.trend).toBe("uptrend");
    expect(applied(r)).toEqual(
      ["MACD line above signal line", "Price above SMA 200", "Price above SMA 50", "RSI between 50 and 70", "SMA 50 above SMA 200"].sort(),
    );
  });

  it("scores a clean downtrend with oversold RSI -5", () => {
    const r = technicalScore(snap({ price: 70, sma50: 80, sma200: 90, rsi14: 25, macd: -1, macdSignal: -0.5 }));
    expect(r.raw).toBe(-5);
    expect(r.score).toBe(-5);
    expect(r.trend).toBe("downtrend");
  });

  it("gives no RSI points between 70 and 75, and -1 above 75", () => {
    expect(technicalScore(snap({ rsi14: 72 })).raw).toBe(4);
    const over = technicalScore(snap({ rsi14: 80 }));
    expect(over.raw).toBe(3);
    expect(applied(over)).toContain("RSI above 75 (overbought)");
  });

  it("treats RSI 50 and 70 as inside the 50 to 70 band", () => {
    expect(technicalScore(snap({ rsi14: 50 })).raw).toBe(5);
    expect(technicalScore(snap({ rsi14: 70 })).raw).toBe(5);
    expect(technicalScore(snap({ rsi14: 49.9 })).raw).toBe(4);
  });

  it("gives no points when price equals a moving average", () => {
    const r = technicalScore(snap({ price: 90 }));
    expect(applied(r)).not.toContain("Price above SMA 50");
    expect(applied(r)).not.toContain("Price below SMA 50");
    expect(r.raw).toBe(4);
  });

  it("mixed signals net out", () => {
    // price above both SMAs (+2), 50 below 200 (-1), MACD below signal (-1), RSI 45 (0)
    const r = technicalScore(snap({ price: 100, sma50: 85, sma200: 95, rsi14: 45, macd: -0.2, macdSignal: 0.1 }));
    expect(r.raw).toBe(0);
    expect(r.trend).toBe("sideways");
  });

  it("skips rules without history and flags missing history", () => {
    const r = technicalScore(snap({ sma200: null }));
    expect(r.missingHistory).toBe(true);
    expect(r.rules.filter((x) => x.skipped).map((x) => x.rule)).toContain("Price above SMA 200");
    expect(r.raw).toBe(3);
  });
});

describe("market exposure", () => {
  it("is the weighted average of factor scores, rounded", () => {
    const r = marketExposureScore(
      [
        { factor: "Semiconductors", weight: 1.0 },
        { factor: "AI", weight: 0.9 },
        { factor: "Tech", weight: 0.7 },
        { factor: "General market", weight: 0.5 },
        { factor: "Rates & Fed", weight: 0.3 },
      ],
      { Semiconductors: -1, AI: -3, Tech: -2, "General market": 1, "Rates & Fed": -2 },
    );
    // (-1 - 2.7 - 1.4 + 0.5 - 0.6) / 3.4 = -5.2 / 3.4 = -1.53
    expect(r.raw).toBeCloseTo(-1.5294, 3);
    expect(r.score).toBe(-2);
  });
  it("ignores zero weights and reports factors without a score", () => {
    const r = marketExposureScore([{ factor: "Energy", weight: 0 }, { factor: "Gold", weight: 1 }, { factor: "Tech", weight: 1 }], { Tech: 3 });
    expect(r.score).toBe(3);
    expect(r.missingFactors).toEqual(["Gold"]);
  });
  it("is 0 when nothing is scored", () => {
    expect(marketExposureScore([], {}).score).toBe(0);
  });
});

describe("composite outlook", () => {
  it("applies the default weights", () => {
    // 0.3*-2 + 0.25*-1 + 0.3*-1 + 0.15*1 = -1.0
    expect(compositeOutlook({ market_exposure: -2, technical: -1, news: -1, earnings: 1 }).outlook).toBe(-1);
    expect(compositeOutlook({ market_exposure: 5, technical: 5, news: 5, earnings: 5 }).outlook).toBe(5);
  });
  it("rounds half away from zero, symmetrically", () => {
    expect(roundHalfAway(2.5)).toBe(3);
    expect(roundHalfAway(-2.5)).toBe(-3);
    expect(roundHalfAway(-0.4)).toBe(0);
  });
  it("clamps to [-5, 5] with custom weights", () => {
    expect(compositeOutlook({ market_exposure: 5, technical: 5, news: 5, earnings: 5 }, { market_exposure: 1, technical: 1, news: 1, earnings: 1 }).outlook).toBe(5);
  });
});

describe("confidence", () => {
  const all = { market_exposure: 2, technical: 1, news: 3, earnings: 1 };
  it("is low with thin news or missing history", () => {
    expect(outlookConfidence(all, { newsCount: 2, missingTechnicalHistory: false })).toBe("low");
    expect(outlookConfidence(all, { newsCount: 5, missingTechnicalHistory: true })).toBe("low");
  });
  it("is high when all four agree in sign", () => {
    expect(outlookConfidence(all, { newsCount: 5, missingTechnicalHistory: false })).toBe("high");
    expect(outlookConfidence({ market_exposure: -1, technical: -2, news: -1, earnings: -3 }, { newsCount: 3, missingTechnicalHistory: false })).toBe("high");
  });
  it("is medium otherwise (zero breaks agreement)", () => {
    expect(outlookConfidence({ ...all, earnings: 0 }, { newsCount: 5, missingTechnicalHistory: false })).toBe("medium");
  });
});

describe("aria labels", () => {
  it("reads the signed number and meaning", () => {
    expect(scoreAriaLabel("Outlook", -2)).toBe("Outlook score minus two, headwind");
    expect(scoreAriaLabel("Outlook", 1)).toBe("Outlook score plus one, slight tailwind");
  });
});
