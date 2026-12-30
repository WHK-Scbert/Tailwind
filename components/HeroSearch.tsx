"use client";
// Ticker search box in the landing hero. It opens the stock page for whatever ticker is typed.
// Suggestions are the stocks already stored (passed in from lib/landing.ts), so typing makes no network calls.
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { validTicker } from "@/lib/asset";

export function HeroSearch({ tickers, examples }: { tickers: { ticker: string; name: string }[]; examples: string[] }) {
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const open = (raw: string) => {
    const q = raw.trim();
    if (!q) return setError("Type a ticker, like AAPL or BTC-USD.");
    // A company name typed in full: use its stored ticker.
    const byName = tickers.find((t) => t.name.toLowerCase() === q.toLowerCase());
    const ticker = (byName?.ticker ?? q).toUpperCase();
    if (!validTicker(ticker)) return setError(`“${q}” is not a ticker. Try one like NVDA, or BTC-USD for bitcoin.`);
    setError("");
    router.push(`/stock/${encodeURIComponent(ticker)}`);
  };

  return (
    <div className="hs">
      <form
        role="search"
        className="hs-form"
        onSubmit={(e) => {
          e.preventDefault();
          open(value);
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden className="hs-icon">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <label htmlFor={`${listId}-q`} className="sr-only">
          Stock or crypto ticker
        </label>
        <input
          id={`${listId}-q`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError("");
          }}
          list={listId}
          placeholder="Ticker, like NVDA"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${listId}-err` : undefined}
        />
        <datalist id={listId}>
          {tickers.map((t) => (
            <option key={t.ticker} value={t.ticker}>
              {t.name}
            </option>
          ))}
        </datalist>
        <button type="submit">See its score</button>
      </form>
      {error ? (
        <p id={`${listId}-err`} role="alert" className="hs-error">
          {error}
        </p>
      ) : (
        examples.length > 0 && (
          <p className="hs-try">
            <span>Try</span>
            {examples.map((t) => (
              <button key={t} type="button" onClick={() => open(t)}>
                {t}
              </button>
            ))}
          </p>
        )
      )}
    </div>
  );
}
