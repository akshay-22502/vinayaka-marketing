import type { SiteSettings } from "@/lib/content/types";
import { OfficeDetails } from "../OfficeDetails";
import { SectionHead } from "./SectionHead";

/** How to reach us from India and from the UAE. A block is an "office" only when it has an address. */
export function Presence({ settings }: { settings: SiteSettings }) {
  return (
    <section aria-labelledby="presence-heading" className="sec pt-0 sm:pt-0 lg:pt-0">
      <div className="container-page">
        <SectionHead id="presence-heading" title="India and the UAE." lead="Call, message or write. Use whichever number is easier for you." />
        <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-16">
          <OfficeDetails
            size="large"
            title={officeTitle("India", settings.indiaAddress)}
            address={settings.indiaAddress}
            phone={settings.indiaPhone}
            whatsapp={settings.indiaWhatsapp}
            email={settings.indiaEmail}
          />
          <OfficeDetails
            size="large"
            title={officeTitle("UAE", settings.uaeAddress)}
            address={settings.uaeAddress}
            phone={settings.uaePhone}
            whatsapp={settings.uaeWhatsapp}
            email={settings.uaeEmail}
          />
        </div>
      </div>
    </section>
  );
}

/** "India office" when there is an address to visit, "UAE contact" when there is only a number. */
export function officeTitle(country: string, address: string): string {
  return `${country} ${address.trim() === "" ? "contact" : "office"}`;
}
