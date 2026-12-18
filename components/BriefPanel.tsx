import type { BriefView } from "@/lib/queries";
import { DriverList } from "./DriverList";
import { FactorBoard } from "./FactorBoard";
import { SectionHead } from "./PageHeader";

/** The two blocks under the hero: what moved the market, and how each factor scored. */
export function BriefPanel({ brief }: { brief: BriefView }) {
  return (
    <>
      {brief.drivers.length > 0 && (
        <section aria-labelledby="drivers-h">
          <SectionHead id="drivers-h" title="Key drivers" hint="What moved the market, and which factors it touches" />
          <DriverList brief={brief} />
        </section>
      )}
      <section aria-labelledby="factors-h">
        <SectionHead id="factors-h" title="Factor scores" hint="−5 strong headwind to +5 strong tailwind" />
        <FactorBoard brief={brief} />
      </section>
    </>
  );
}
