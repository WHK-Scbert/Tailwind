// Next.js calls register() once when the server starts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.ENABLE_SCHEDULER === "true") {
    const { startScheduler } = await import("./lib/jobs/scheduler");
    await startScheduler();
  }
}
