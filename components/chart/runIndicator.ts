// Runs a custom indicator's code in a Web Worker: off the page, with network and storage access
// removed, and stopped if it takes too long.
import { codeProblems, WORKER_SOURCE } from "@/lib/chart/customIndicator";
import type { Candle } from "@/lib/chart/types";

const TIMEOUT_MS = 3000;
let workerUrl: string | null = null;

export type RunResult = { ok: true; series: (number | null)[][] } | { ok: false; error: string };

export function runIndicator(code: string, candles: Candle[]): Promise<RunResult> {
  const problems = codeProblems(code);
  if (problems.length) return Promise.resolve({ ok: false, error: problems[0] });
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      workerUrl ??= URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
      worker = new Worker(workerUrl);
    } catch {
      resolve({ ok: false, error: "This browser cannot run custom indicators." });
      return;
    }
    const done = (r: RunResult) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(r);
    };
    const timer = setTimeout(() => done({ ok: false, error: "The code took too long and was stopped. Check it for a loop that never ends." }), TIMEOUT_MS);
    worker.onmessage = (e: MessageEvent<RunResult>) => done(e.data);
    worker.onerror = (e) => {
      e.preventDefault();
      done({ ok: false, error: e.message || "The code could not be run." });
    };
    worker.postMessage({ code, candles: candles.map((c) => ({ date: c.date, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })) });
  });
}
