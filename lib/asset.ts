// What kind of thing a ticker is. Pure: shared by server and client code.
// A cryptocurrency is written the way the data provider writes it, priced in US dollars: BTC-USD, ETH-USD.

export const STOCK_TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;
export const CRYPTO_TICKER_RE = /^[A-Z0-9]{1,8}-USD$/;

export function isCrypto(ticker: string): boolean {
  return CRYPTO_TICKER_RE.test(ticker);
}

/** A ticker the app accepts: a stock or fund symbol, or a cryptocurrency pair in US dollars. */
export function validTicker(ticker: string): boolean {
  return STOCK_TICKER_RE.test(ticker) || CRYPTO_TICKER_RE.test(ticker);
}

/** Profile fields stored for every cryptocurrency, so pages and prompts can tell it from a company. */
export const CRYPTO_PROFILE = { exchange: "Crypto", sector: "Cryptocurrency", industry: "Digital asset" } as const;
