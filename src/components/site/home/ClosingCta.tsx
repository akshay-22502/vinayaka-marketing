import Link from "next/link";
import { whatsappHref } from "@/lib/contact";
import { WhatsAppIcon } from "../WhatsAppIcon";

/** Navy closing call to action on the home page: quote, or WhatsApp when a number is set. */
export function ClosingCta({ whatsapp }: { whatsapp: string }) {
  const wa = whatsappHref(whatsapp);
  return (
    <section aria-labelledby="quote-cta-heading" className="bg-navy text-[#e6ecf6]">
      <div className="container-page grid gap-8 py-[72px] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end lg:gap-16 lg:py-[120px]">
        <div className="flex flex-col gap-6">
          <h2 id="quote-cta-heading" className="t-h2 text-white">
            Tell us what you&rsquo;re building.
          </h2>
          <p className="max-w-[52ch] text-[1.0625rem] leading-[1.55] text-[#c3cde0] sm:text-xl">
            Send drawings, a bill of quantities or a short note with quantities and the delivery location. We reply with a
            recommended grade and a quotation.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/quote" className="btn-site btn-site-primary">
            Request a quote
          </Link>
          {wa ? (
            <a href={wa} className="btn-site btn-site-outline-dark">
              <WhatsAppIcon />
              WhatsApp us
            </a>
          ) : (
            <Link href="/contact" className="btn-site btn-site-outline-dark">
              Contact us
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
