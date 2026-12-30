// What the Market page covers: the 11 S&P sectors (with the SPDR fund that tracks each), a set of
// large US stocks grouped by sector for the heatmap and breadth, and a few headline gauges.
// Pure data, shared with client components.

export interface Sector {
  id: string;
  name: string;
  /** SPDR sector fund used for the sector's performance. */
  etf: string;
}

export const SECTORS: Sector[] = [
  { id: "tech", name: "Technology", etf: "XLK" },
  { id: "comm", name: "Communication", etf: "XLC" },
  { id: "disc", name: "Consumer Discretionary", etf: "XLY" },
  { id: "fin", name: "Financials", etf: "XLF" },
  { id: "health", name: "Health Care", etf: "XLV" },
  { id: "ind", name: "Industrials", etf: "XLI" },
  { id: "staples", name: "Consumer Staples", etf: "XLP" },
  { id: "energy", name: "Energy", etf: "XLE" },
  { id: "util", name: "Utilities", etf: "XLU" },
  { id: "re", name: "Real Estate", etf: "XLRE" },
  { id: "mat", name: "Materials", etf: "XLB" },
];

/** Large US companies by GICS sector. Tile size comes from each one's live market value. */
export const UNIVERSE: Record<string, string[]> = {
  tech: ["AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "AMD", "ADBE", "CSCO", "ACN", "IBM", "QCOM", "TXN", "INTU", "NOW", "AMAT", "MU", "PANW", "LRCX", "ADI", "KLAC"],
  comm: ["GOOGL", "META", "NFLX", "DIS", "TMUS", "VZ", "T", "CMCSA"],
  disc: ["AMZN", "TSLA", "HD", "MCD", "BKNG", "LOW", "TJX", "NKE", "SBUX", "CMG"],
  fin: ["BRK-B", "JPM", "V", "MA", "BAC", "WFC", "GS", "MS", "AXP", "C", "SCHW", "BLK", "SPGI", "PGR"],
  health: ["LLY", "UNH", "JNJ", "ABBV", "MRK", "TMO", "ABT", "ISRG", "AMGN", "PFE", "DHR", "GILD", "BMY", "VRTX"],
  ind: ["GE", "CAT", "RTX", "UNP", "HON", "BA", "DE", "LMT", "UPS", "ETN", "GD"],
  staples: ["WMT", "COST", "PG", "KO", "PEP", "PM", "MO", "MDLZ", "CL"],
  energy: ["XOM", "CVX", "COP", "EOG", "SLB", "OXY"],
  util: ["NEE", "SO", "DUK", "CEG"],
  re: ["PLD", "AMT", "EQIX", "SPG"],
  mat: ["LIN", "SHW", "APD", "FCX", "NEM"],
};

export const UNIVERSE_TICKERS: string[] = SECTORS.flatMap((s) => UNIVERSE[s.id]);

export const SECTOR_OF: Record<string, string> = Object.fromEntries(SECTORS.flatMap((s) => UNIVERSE[s.id].map((t) => [t, s.id])));

export interface Gauge {
  symbol: string;
  label: string;
  /** "yield" values are shown as a percent level, "index" values as points. */
  kind: "index" | "yield" | "fund";
}

export const GAUGES: Gauge[] = [
  { symbol: "^GSPC", label: "S&P 500", kind: "index" },
  { symbol: "^IXIC", label: "Nasdaq", kind: "index" },
  { symbol: "^DJI", label: "Dow Jones", kind: "index" },
  { symbol: "^RUT", label: "Russell 2000", kind: "index" },
  { symbol: "^VIX", label: "VIX", kind: "index" },
  // Yahoo quotes the 10-year yield in percent (4.25 means 4.25%).
  { symbol: "^TNX", label: "10-year yield", kind: "yield" },
];

/** Benchmark for the sector table. */
export const BENCHMARK = "SPY";
