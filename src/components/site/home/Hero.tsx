import Link from "next/link";
import { CrossSection, type LayerProduct } from "../CrossSection";
import { HOME_BUILD_UP } from "@/lib/build-ups";

type Props = {
  title: string;
  text: string;
  products: Record<string, LayerProduct>;
  /** Grade range for each of our layers, by product slug. */
  notes: Record<string, string>;
  /** Published products and product lines, for the caption. */
  counts: { products: number; lines: number };
};

const FALLBACK_TITLE = "The layers that keep the road up.";

// Past this length a full-size headline takes over the first screen, so it steps down a size.
const LONG_TITLE = 34;

/**
 * The home page opening: the headline and actions, then a road drawn as a cross-section with every
 * layer named. The orange layers are ours and link to their product.
 */
export function Hero({ title, text, products, notes, counts }: Props) {
  const headline = title.trim() || FALLBACK_TITLE;
  return (
    <section aria-labelledby="hero-heading" className="pb-10 pt-9 sm:pt-16 lg:pt-[88px]">
      <div className="container-page">
        <div className="mb-7 grid gap-5 sm:mb-10 lg:mb-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-16">
          <div className="flex flex-col gap-7">
            <h1 id="hero-heading" className={headline.length > LONG_TITLE ? "t-display-long" : "t-display"}>
              {headline}
            </h1>
            {/* While these buttons are on screen, the floating quote button stays hidden (QuoteFab). */}
            <div data-hero-cta="" className="flex flex-wrap gap-3">
              <Link href="/quote" className="btn-site btn-site-primary">
                Request a quote
              </Link>
              <Link href="/products" className="btn-site btn-site-outline">
                See products
              </Link>
            </div>
          </div>
          {text.trim() ? <p className="t-lead">{text}</p> : null}
        </div>

        <figure className="m-0 border-t-[1.5px] border-navy pt-3.5">
          <CrossSection
            id="home-road"
            layers={HOME_BUILD_UP}
            products={products}
            notes={notes}
            scale={2.1}
            animate
            title="A road over soft ground in cross-section: asphalt, granular base, geogrid, geotextile and soft subgrade."
          />
          <figcaption className="mt-3.5 flex flex-col gap-1 text-sm text-mute sm:flex-row sm:justify-between sm:gap-6">
            <span>
              A road over soft ground. <strong className="font-semibold text-navy">The orange layers are what we supply.</strong>
            </span>
            {counts.products > 0 ? (
              <span>
                {`${counts.products} products in ${counts.lines} ${counts.lines === 1 ? "line" : "lines"}, each with a full specification table.`}
              </span>
            ) : null}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
