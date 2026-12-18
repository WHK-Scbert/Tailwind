// Holdings: the shares you own, what they are worth, where the money is concentrated.
import { HoldingsView } from "@/components/HoldingsView";
import { PageHeader } from "@/components/PageHeader";
import { aiConfigured } from "@/lib/ai/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Holdings" };

export default function HoldingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Your positions" title="Holdings">
        Enter the shares you own to see value, gain, sector mix and estimated dividend income. Claude can then review the portfolio as a whole.
      </PageHeader>
      <HoldingsView claudeConfigured={aiConfigured()} />
    </div>
  );
}
