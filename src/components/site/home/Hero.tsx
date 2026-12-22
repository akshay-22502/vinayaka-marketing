import Link from "next/link";
import { HOME_BUILD_UP } from "@/lib/build-ups";
import { HOME_FOOTAGE } from "@/lib/footage";
import { Film } from "../Film";
import { GroundCut, type LayerProduct } from "../GroundCut";

type Props = {
  title: string;
  text: string;
  products: Record<string, LayerProduct>;
};

const FALLBACK_TITLE = "The layers that keep the road up.";

// Past this length a full-size headline takes over the first screen, so it steps down a size.
const LONG_TITLE = 34;

/**
 * The home page opening: a road being built, and directly under it the same road cut open. The film
 * ends where the asphalt starts, so the first screen already shows what is underneath.
 */
export function Hero({ title, text, products }: Props) {
  const headline = title.trim() || FALLBACK_TITLE;
  return (
    <section aria-labelledby="hero-heading">
      <div className="relative flex min-h-[34rem] flex-col justify-end bg-navy-deep sm:h-[calc(100svh-18.5rem)] sm:min-h-[31rem] sm:max-h-[56rem]">
        {HOME_FOOTAGE ? <Film footage={HOME_FOOTAGE} sizes="100vw" priority decorative /> : null}
        <div aria-hidden="true" className="film-shade absolute inset-0" />
        <div className="container-page relative grid gap-6 pb-9 pt-24 text-white sm:pb-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-end lg:gap-16">
          <h1 id="hero-heading" className={headline.length > LONG_TITLE ? "t-display-long" : "t-display"}>
            {headline}
          </h1>
          <div className="flex flex-col gap-6">
            {text.trim() ? <p className="max-w-[46ch] text-[1.0625rem] leading-[1.55] text-white/90 sm:text-lg">{text}</p> : null}
            {/* While these buttons are on screen, the floating quote button stays hidden (QuoteFab). */}
            <div data-hero-cta="" className="flex flex-wrap gap-3">
              <Link href="/quote" className="btn-site btn-site-primary">
                Request a quote
              </Link>
              <Link href="/products" className="btn-site btn-site-outline-dark">
                See products
              </Link>
            </div>
          </div>
        </div>
      </div>
      <GroundCut
        layers={HOME_BUILD_UP}
        products={products}
        animate
        opening
        title="A road over soft ground, from the top down. The copper layers are what we supply."
      />
    </section>
  );
}
