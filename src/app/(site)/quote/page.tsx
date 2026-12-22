import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { QuoteForm } from "@/components/site/QuoteForm";
import { categoryOptions, getProduct, getProductOptions } from "@/lib/content/queries";
import { env } from "@/lib/env";
import { quoteOpening } from "@/lib/quote/link";
import { pageMetadata } from "@/lib/seo";

// Reading searchParams makes this page render per request. That is intended: the rest of the
// site stays static, and the form needs the visitor's `?product=` or `?category=` choice.

export const metadata = pageMetadata({
  title: "Request a quote",
  description:
    "Tell us about your project and the geosynthetic products you need. We reply with recommendations and a quotation.",
  path: "/quote",
});

type Props = { searchParams: Promise<{ product?: string | string[]; category?: string | string[]; grade?: string | string[] }> };

const list = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : value ? [value] : []);

export default async function QuotePage({ searchParams }: Props) {
  const [{ product, category, grade }, products] = await Promise.all([searchParams, getProductOptions()]);
  const options = categoryOptions(products);

  // The form offers categories. `?product=<slug>` (the quote button on a product page) ticks that
  // product's category, and `?category=<slug>` ticks a category, but only when it is on offer: an
  // unknown, unpublished or hidden slug opens the form with nothing ticked. Repeats tick each one.
  const categoryOf = new Map(products.map((option) => [option.slug, option.category.slug]));
  const offered = new Set(options.map((option) => option.slug));
  const requested = [...list(product).map((slug) => categoryOf.get(slug)), ...list(category)];
  const preselected = [...new Set(requested)].filter((slug): slug is string => slug !== undefined && offered.has(slug));

  // A product page's quote button also names the grade. It opens the message, but only when the
  // product really has that grade, so a made-up link cannot put its own words in the form.
  const [wanted] = list(product);
  const [wantedGrade] = list(grade);
  const wantedProduct = products.find((option) => option.slug === wanted);
  const models =
    wantedProduct && wantedGrade ? (await getProduct(wantedProduct.category.slug, wantedProduct.slug))?.specGrid.models : undefined;
  const opening = wantedProduct && wantedGrade && models?.includes(wantedGrade) ? quoteOpening(wantedProduct.name, wantedGrade) : "";

  return (
    <>
      <PageHead
        title="Request a quote"
        lead="Tell us about your project and what you need. We reply with a recommended grade and a quotation."
      />
      <div className="bg-tint py-12 lg:py-20">
        <div className="container-page">
          {/* A new key remounts the form, so a changed link is not hidden behind what the visitor already chose. */}
          <QuoteForm
            key={`${preselected.join(",")}|${opening}`}
            options={options}
            preselected={preselected}
            opening={opening}
            siteKey={env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          />
          <p className="mt-8 text-lg text-mute">
            Prefer to talk first?{" "}
            <Link href="/contact" className="link-site">
              See our India and UAE numbers
            </Link>
            .
          </p>
        </div>
      </div>
    </>
  );
}
