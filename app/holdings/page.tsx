// Holdings: the shares you own, what they are worth, where the money is concentrated.
import { HoldingsView } from "@/components/HoldingsView";
import { PageHeader } from "@/components/PageHeader";
import { aiConfigured } from "@/lib/ai/client";
import { getI18n } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Holdings" };

export default async function HoldingsPage() {
  const { d } = await getI18n();
  const t = d.pages.holdings;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t.eyebrow} title={t.title}>
        {t.intro}
      </PageHeader>
      <HoldingsView claudeConfigured={aiConfigured()} />
    </div>
  );
}
