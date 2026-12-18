// Runs the cron jobs in their own process: npm run jobs
import "./env";
import { startScheduler, stopScheduler } from "../lib/jobs/scheduler";

await startScheduler();
console.log("Scheduler running. Press Ctrl+C to stop.");
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    stopScheduler();
    process.exit(0);
  });
}
