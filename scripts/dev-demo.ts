// Starts `next dev` on the offline demo database with sample market data. No API keys needed.
import { spawn } from "node:child_process";
import fs from "node:fs";

const env = { ...process.env, DATABASE_URL: "file:./data/demo.db", POSTGRES_URL: "", MARKET_DATA_PROVIDER: "fixture" };
if (!fs.existsSync("data/demo.pglite")) {
  console.log("No demo database yet; creating it with npm run db:demo first.");
  const r = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["tsx", "scripts/demo-data.ts"], { stdio: "inherit", env, shell: process.platform === "win32" });
  await new Promise((res) => r.on("exit", res));
}
const p = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "dev"], { stdio: "inherit", env, shell: process.platform === "win32" });
p.on("exit", (c) => process.exit(c ?? 0));
