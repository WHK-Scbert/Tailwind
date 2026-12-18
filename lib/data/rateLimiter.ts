// Token-bucket rate limiter per provider, plus fetch with exponential backoff on HTTP 429 (spec 5.3).
import { ProviderError, RateLimitedError } from "./provider";

export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(
    private capacity: number,
    private refillPerSecond: number,
    private now: () => number = () => Date.now(),
  ) {
    this.tokens = capacity;
    this.last = this.now();
  }

  private refill() {
    const t = this.now();
    const elapsed = (t - this.last) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond);
    this.last = t;
  }

  /** Milliseconds until a token is available (0 if one is available now). */
  waitTime(): number {
    this.refill();
    if (this.tokens >= 1) return 0;
    return Math.ceil(((1 - this.tokens) / this.refillPerSecond) * 1000);
  }

  tryTake(): boolean {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }

  async take(maxWaitMs = 120_000): Promise<void> {
    const start = this.now();
    for (;;) {
      if (this.tryTake()) return;
      const w = this.waitTime();
      if (this.now() - start + w > maxWaitMs) throw new Error("rate limiter wait exceeded");
      await sleep(w);
    }
  }
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Latest rate-limit state per provider, for the UI's rate-limited state. */
export const providerStatus: Record<string, { rateLimitedUntil?: string; lastError?: string; lastOkAt?: string }> = {};

export interface FetchOpts {
  provider: string;
  bucket: TokenBucket;
  headers?: Record<string, string>;
  maxRetries?: number;
  baseDelayMs?: number;
  /** Some APIs (Twelve Data) return HTTP 200 with a 429 code in the body. */
  isRateLimitBody?: (body: unknown) => boolean;
}

export async function fetchJsonWithBackoff(url: string, opts: FetchOpts): Promise<unknown> {
  const maxRetries = opts.maxRetries ?? 4;
  const base = opts.baseDelayMs ?? 1000;
  let attempt = 0;
  for (;;) {
    await opts.bucket.take();
    let res: Response;
    try {
      res = await fetch(url, { headers: opts.headers, cache: "no-store" });
    } catch (e) {
      if (attempt >= maxRetries) {
        providerStatus[opts.provider] = { ...providerStatus[opts.provider], lastError: String(e) };
        throw new ProviderError(opts.provider, `network error: ${(e as Error).message}`);
      }
      await sleep(base * 2 ** attempt++);
      continue;
    }
    let body: unknown = null;
    const text = await res.text();
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    const limited = res.status === 429 || (opts.isRateLimitBody?.(body) ?? false);
    if (limited) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : base * 2 ** attempt;
      if (attempt >= maxRetries) {
        const retryAt = new Date(Date.now() + Math.max(delay, 60_000));
        providerStatus[opts.provider] = { ...providerStatus[opts.provider], rateLimitedUntil: retryAt.toISOString() };
        throw new RateLimitedError(opts.provider, retryAt);
      }
      attempt++;
      await sleep(delay);
      continue;
    }
    if (!res.ok) {
      providerStatus[opts.provider] = { ...providerStatus[opts.provider], lastError: `HTTP ${res.status}` };
      throw new ProviderError(opts.provider, `HTTP ${res.status}: ${String(text).slice(0, 200)}`, res.status);
    }
    providerStatus[opts.provider] = { lastOkAt: new Date().toISOString() };
    return body;
  }
}
