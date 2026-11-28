import type { SiteSettings } from "@/lib/content/types";
import { OfficeDetails } from "../OfficeDetails";

/** Both offices side by side, each under a navy rule. */
export function Presence({ settings }: { settings: SiteSettings }) {
  return (
    <section aria-labelledby="presence-heading" className="sec">
      <div className="container-page">
        <h2 id="presence-heading" className="t-h2">
          India and the UAE.
        </h2>
        <p className="t-lead mt-5">Talk to the office closest to your project.</p>
        <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-12">
          <div className="border-t-[1.5px] border-navy pt-5">
            <OfficeDetails
              title="India"
              address={settings.indiaAddress}
              phone={settings.indiaPhone}
              whatsapp={settings.indiaWhatsapp}
              email={settings.indiaEmail}
            />
          </div>
          <div className="border-t-[1.5px] border-navy pt-5">
            <OfficeDetails
              title="UAE"
              address={settings.uaeAddress}
              phone={settings.uaePhone}
              whatsapp={settings.uaeWhatsapp}
              email={settings.uaeEmail}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
