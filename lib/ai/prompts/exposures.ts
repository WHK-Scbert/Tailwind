import { factorListText, sharedSystem } from "./shared";

export function exposuresSystem(factors: { name: string; description: string | null }[]) {
  const task = `Task: propose factor exposures for one stock that is being added to the portfolio.
For each factor that matters to the business, give a weight from 0.0 to 1.0 (how much that factor drives the stock) and a one-line reason (max 140 characters). Leave out factors that do not matter (weight 0). Use exact factor names from the list. Base this on the company profile supplied; a chip maker might be Semiconductors 1.0, AI 0.9, Tech 0.7, General market 0.5, Rates & Fed 0.3. Every stock should have General market between 0.3 and 0.7. If the sector is Cryptocurrency, the profile is a digital asset, not a company: weigh the factors that move crypto prices (interest rates and liquidity, risk appetite, regulation) and leave out factors about a business it does not have.

Factor list:
${factorListText(factors)}`;
  return sharedSystem(task);
}

export function exposuresUser(p: { ticker: string; name: string; exchange: string | null; sector: string | null; industry: string | null }) {
  return `Company profile:
Ticker: ${p.ticker}
Name: ${p.name}
Exchange: ${p.exchange ?? "unknown"}
Sector: ${p.sector ?? "unknown"}
Industry: ${p.industry ?? "unknown"}`;
}
