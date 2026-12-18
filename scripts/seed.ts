// Seeds the default factor list and settings (idempotent; never overwrites edits).
import "./env";
import { allFactors } from "../lib/queries";
import { getSettings } from "../lib/settings";

const f = allFactors();
console.log(`${f.length} factors: ${f.map((x) => x.name).join(", ")}`);
console.log(`Monthly Claude budget: $${getSettings().monthlyBudgetUsd}`);
