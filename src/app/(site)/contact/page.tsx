import { OfficeDetails } from "@/components/site/OfficeDetails";
import { QuoteForm } from "@/components/site/QuoteForm";
import { PageHead } from "@/components/site/PageHead";
import { officeTitle } from "@/components/site/home/Presence";
import { SectionHead } from "@/components/site/home/SectionHead";
import { categoryOptions, getProductOptions, getSiteSettings } from "@/lib/content/queries";
import { env } from "@/lib/env";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "Contact",
  description:
    "Contact TerraTechBharat about projects in India and the UAE, or request a quote online.",
  path: "/contact",
});

export default async function ContactPage() {
  const [settings, products] = await Promise.all([getSiteSettings(), getProductOptions()]);
  const options = categoryOptions(products);

  return (
    <>
      <PageHead title="Contact us" lead="Call, message or write to us, or send the details of your project and we will reply with a quotation." />
      <div className="container-page grid grid-cols-1 gap-12 md:grid-cols-2 md:gap-16">
        <section aria-labelledby="india-office-heading" className="min-w-0 border-t-2 border-navy pt-6">
          <OfficeDetails
            size="large"
            title={officeTitle("India", settings.indiaAddress)}
            headingLevel={2}
            headingId="india-office-heading"
            address={settings.indiaAddress}
            phone={settings.indiaPhone}
            whatsapp={settings.indiaWhatsapp}
            email={settings.indiaEmail}
          />
        </section>
        <section aria-labelledby="uae-office-heading" className="min-w-0 border-t-2 border-navy pt-6">
          <OfficeDetails
            size="large"
            title={officeTitle("UAE", settings.uaeAddress)}
            headingLevel={2}
            headingId="uae-office-heading"
            address={settings.uaeAddress}
            phone={settings.uaePhone}
            whatsapp={settings.uaeWhatsapp}
            email={settings.uaeEmail}
          />
        </section>
      </div>

      <section aria-labelledby="contact-quote-heading" className="mt-16 bg-tint py-16 lg:mt-24 lg:py-24">
        <div className="container-page">
          <SectionHead
            id="contact-quote-heading"
            title="Request a quote"
            lead="Send your product needs, quantities and delivery location. We reply with recommendations and a quotation."
          />
          <div className="mt-10">
            <QuoteForm options={options} preselected={[]} siteKey={env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
          </div>
        </div>
      </section>
    </>
  );
}
