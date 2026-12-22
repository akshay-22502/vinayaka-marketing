import Link from "next/link";
import { whatsappHref } from "@/lib/contact";
import { WhatsAppIcon } from "../WhatsAppIcon";

/** The page ends in the subgrade: the closing call to action, with a quote or WhatsApp. */
export function ClosingCta({ whatsapp }: { whatsapp: string }) {
  const wa = whatsappHref(whatsapp);
  return (
    <section aria-labelledby="quote-cta-heading" className="on-earth text-white">
      <div className="container-page grid gap-8 py-20 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-end lg:gap-16 lg:py-32">
        <h2 id="quote-cta-heading" className="t-h1 text-white">
          Tell us what you&rsquo;re building.
        </h2>
        <div className="flex flex-col items-start gap-7">
          <p className="max-w-[48ch] text-[1.0625rem] leading-[1.55] text-on-earth sm:text-xl">
            Send drawings, a bill of quantities or a short note with quantities and the delivery location. We reply with a
            recommended grade and a quotation.
          </p>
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
      </div>
    </section>
  );
}
