import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Breadcrumb } from "@/components/site/Breadcrumb";
import { Markdown } from "@/components/site/Markdown";
import { ProductGallery } from "@/components/site/ProductGallery";
import { ProductJsonLd } from "@/components/site/ProductJsonLd";
import { QuoteCta } from "@/components/site/QuoteCta";
import { GradeButtons, GradeProvider, GradeQuoteLink, GradeTable, RollLabel } from "@/components/site/GradePicker";
import { GroundCut } from "@/components/site/GroundCut";
import { APPLICATION_BUILD_UPS, buildUpsWith, layerProducts } from "@/lib/build-ups";
import {
  getCategories,
  getCategoryWithProducts,
  getProduct,
  getProductOptions,
} from "@/lib/content/queries";
import { productPlaceholder } from "@/lib/media";
import { quoteHref } from "@/lib/quote/link";
import { metaDescription, pageMetadata } from "@/lib/seo";
import { publicMediaUrl } from "@/lib/storage";

export const revalidate = 3600;
// Products published after the build are rendered on first visit, then cached.
export const dynamicParams = true;

type Props = { params: Promise<{ category: string; product: string }> };

// Called by both generateMetadata and the page; cache() makes it one query per request.
const loadProduct = cache(getProduct);

export async function generateStaticParams() {
  const categories = await getCategories();
  const perCategory = await Promise.all(
    categories.map(async (category) => {
      const withProducts = await getCategoryWithProducts(category.slug);
      return (withProducts?.products ?? []).map((product) => ({
        category: category.slug,
        product: product.slug,
      }));
    }),
  );
  return perCategory.flat();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, product: slug } = await params;
  const product = await loadProduct(category, slug);
  if (!product) return {};
  return pageMetadata({
    title: product.name,
    description: metaDescription(product.summary),
    path: `/products/${product.categorySlug}/${product.slug}`,
    image: publicMediaUrl(product.coverImage),
  });
}

export default async function ProductPage({ params }: Props) {
  const { category: categorySlug, product: productSlug } = await params;
  const product = await loadProduct(categorySlug, productSlug);
  if (!product) notFound();

  // The product only knows its category's slug; the breadcrumb shows the name.
  const [categories, options] = await Promise.all([getCategories(), getProductOptions()]);
  const categoryName =
    categories.find((category) => category.slug === product.categorySlug)?.name ?? product.categorySlug;

  const images = product.images.flatMap((path) => publicMediaUrl(path) ?? []);
  const datasheetUrl = publicMediaUrl(product.datasheetPath);
  const hasSpecs = product.specGrid.rows.length > 0;

  const links = layerProducts(options);
  // The build-ups this product appears in come first; the rest stay as links.
  const [shown] = buildUpsWith([product.slug]).filter((slug) => product.applications.some((item) => item.slug === slug));
  const shownName = product.applications.find((item) => item.slug === shown)?.name;

  return (
    <GradeProvider slug={product.slug} name={product.name} grid={product.specGrid}>
      <ProductJsonLd product={product} categoryName={categoryName} />
      <div className="container-page pb-16 pt-7 sm:pt-10 lg:pb-24">
        <Breadcrumb
          items={[
            { label: "Home", href: "/" },
            { label: "Products", href: "/products" },
            { label: categoryName, href: `/products/${product.categorySlug}` },
            { label: product.name },
          ]}
        />

        {/* grid-cols-1 is minmax(0, 1fr), and min-w-0 lets each item shrink below its content,
            so a long unbroken URL in the Markdown wraps instead of widening the page. */}
        <div className="mt-8 grid grid-cols-1 gap-10 lg:mt-10 lg:grid-cols-2 lg:gap-16">
          <div className="min-w-0">
            <h1 className="t-h2 lg:text-[4rem]">{product.name}</h1>
            {product.summary ? <p className="t-lead mt-5">{product.summary}</p> : null}
            <div className="mt-8">
              <GradeButtons />
            </div>
            <div data-hero-cta="" className="mt-8 flex flex-wrap gap-3">
              <GradeQuoteLink />
              {datasheetUrl ? (
                <a href={datasheetUrl} target="_blank" rel="noopener noreferrer" className="btn-site btn-site-outline">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" />
                  </svg>
                  Download datasheet (PDF)
                </a>
              ) : null}
            </div>
          </div>
          <div className="min-w-0">
            <ProductGallery
              productName={product.name}
              images={images}
              placeholder={productPlaceholder(product.slug, product.categorySlug)}
            />
          </div>
        </div>
      </div>

      <div className="bg-tint">
        <div className="container-page grid grid-cols-1 gap-12 py-16 lg:grid-cols-2 lg:gap-16 lg:py-24">
          <div className="min-w-0">
            <section aria-labelledby="overview-heading">
              <h2 id="overview-heading" className="t-h3">
                Overview
              </h2>
              <Markdown className="mt-4 max-w-[64ch]">{product.overview}</Markdown>
            </section>
            {product.features.length > 0 ? (
              <section aria-labelledby="features-heading" className="mt-12">
                <h2 id="features-heading" className="t-h3">
                  Features
                </h2>
                <ul className="mt-5 max-w-[64ch] list-disc space-y-2 pl-5 leading-relaxed marker:text-copper">
                  {product.features.map((feature, index) => (
                    <li key={`${index}-${feature}`}>{feature}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
          <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
            <RollLabel />
          </div>
        </div>
      </div>

      <section aria-labelledby="specs-heading" className="sec">
        <div className="container-page">
          <h2 id="specs-heading" className="t-h2">
            Specifications
          </h2>
          {hasSpecs ? (
            <>
              <div className="mt-8 lg:mt-10">
                <GradeTable />
              </div>
              <p className="mt-3 text-[15px] text-mute">Typical values. Contact us to confirm the specification for your project.</p>
            </>
          ) : (
            <p className="mt-5 max-w-[60ch] text-lg text-mute">
              The specification table for this product is being prepared. Request a quote and we will send the details.
            </p>
          )}
        </div>
      </section>

      {product.applications.length > 0 ? (
        <section aria-labelledby="applications-heading">
          <div className="container-page pb-10">
            <h2 id="applications-heading" className="t-h2">
              Applications
            </h2>
            <ul className="mt-6 flex flex-wrap gap-x-7 gap-y-3 text-lg">
              {product.applications.map((application) => (
                <li key={application.slug}>
                  <Link href={`/applications/${application.slug}`} className="link-site">
                    {application.name}
                  </Link>
                </li>
              ))}
            </ul>
            {shown && shownName ? <p className="mt-8 text-mute">A typical build-up for {shownName.toLowerCase()}, from the top down:</p> : null}
          </div>
          {shown && shownName ? (
            <GroundCut layers={APPLICATION_BUILD_UPS[shown]} products={links} title={`${shownName}, from the top down`} />
          ) : null}
        </section>
      ) : null}

      <QuoteCta
        heading={`Need ${product.name} for your project?`}
        text="Tell us the quantity and delivery location. We reply with a quotation and, where useful, the technical datasheet."
        href={quoteHref(product.slug)}
      />
    </GradeProvider>
  );
}
