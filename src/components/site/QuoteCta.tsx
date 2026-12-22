import Link from "next/link";

type Props = {
  heading: string;
  text: string;
  /** Where the button goes; a product page passes `/quote?product=<slug>`. */
  href?: string;
};

/** Closing call to action on inner pages, edge to edge above the footer. */
export function QuoteCta({ heading, text, href = "/quote" }: Props) {
  return (
    <section aria-labelledby="quote-cta-heading" className="on-earth text-white">
      <div className="container-page flex flex-col gap-7 py-16 lg:flex-row lg:items-end lg:justify-between lg:gap-16 lg:py-24">
        <div>
          <h2 id="quote-cta-heading" className="t-h2 max-w-[18ch] text-white">
            {heading}
          </h2>
          <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-on-earth">{text}</p>
        </div>
        <Link href={href} className="btn-site btn-site-primary shrink-0 self-start lg:self-auto">
          Request a quote
        </Link>
      </div>
    </section>
  );
}
