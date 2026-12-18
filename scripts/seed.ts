// Seeds the default factor list and settings (idempotent; never overwrites edits).
import "./env";
import { getDbHandle } from "../lib/db";
import { allFactors } from "../lib/queries";
import { getSettings } from "../lib/settings";

const f = await allFactors();
console.log(`${f.length} factors: ${f.map((x) => x.name).join(", ")}`);
console.log(`Monthly Claude budget: $${(await getSettings()).monthlyBudgetUsd}`);
await (await getDbHandle()).close();
