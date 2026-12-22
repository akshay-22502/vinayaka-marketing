import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CoverImage } from "@/components/site/CoverImage";
import { Film } from "@/components/site/Film";
import { GroundCut } from "@/components/site/GroundCut";
import { Markdown } from "@/components/site/Markdown";
import { PageHead } from "@/components/site/PageHead";
import { ProductCard } from "@/components/site/ProductCard";
import { QuoteCta } from "@/components/site/QuoteCta";
import { APPLICATION_BUILD_UPS, layerProducts } from "@/lib/build-ups";
import { getApplication, getApplications, getProductOptions } from "@/lib/content/queries";
import { APPLICATION_FOOTAGE } from "@/lib/footage";
import { applicationPlaceholder } from "@/lib/media";
import { metaDescription, pageMetadata } from "@/lib/seo";
import { publicMediaUrl } from "@/lib/storage";

export const revalidate = 3600;
// Applications published after the build are rendered on first visit, then cached.
export const dynamicParams = true;

type Props = { params: Promise<{ slug: string }> };

// Called by both generateMetadata and the page; cache() makes it one query per request.
const loadApplication = cache(getApplication);

export async function generateStaticParams() {
  const applications = await getApplications();
  return applications.map((application) => ({ slug: application.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const application = await loadApplication(slug);
  if (!application) return {};
  return pageMetadata({
    title: application.name,
    description: metaDescription(application.summary),
    path: `/applications/${application.slug}`,
    image: publicMediaUrl(application.imagePath),
  });
}

export default async function ApplicationPage({ params }: Props) {
  const { slug } = await params;
  const application = await loadApplication(slug);
  if (!application) notFound();

  const photo = publicMediaUrl(application.imagePath);
  const footage = APPLICATION_FOOTAGE[application.slug];
  const layers = APPLICATION_BUILD_UPS[application.slug] ?? [];
  const links = layerProducts(await getProductOptions());
  // Products drawn in the build-up lead, each with the job it does there; the others follow as a short list.
  const roles = new Map(layers.flatMap((layer) => (layer.product ? [[layer.product, layer.label] as const] : [])));
  const main = application.products.filter((product) => roles.has(product.slug));
  const others = application.products.filter((product) => !roles.has(product.slug));
  const lead = main.length > 0 ? main : others;
  const rest = main.length > 0 ? others : [];

  return (
    <>
      <PageHead
        title={application.name}
        lead={application.summary}
        crumbs={[{ label: "Home", href: "/" }, { label: "Applications", href: "/applications" }, { label: application.name }]}
      />

      <div className="relative h-72 overflow-hidden bg-navy-deep sm:h-[30rem] lg:h-[36rem]">
        {photo || !footage ? (
          <CoverImage
            src={photo ?? applicationPlaceholder(application.slug)}
            alt={photo ? application.name : ""}
            sizes="100vw"
            priority
          />
        ) : (
          <Film footage={footage} sizes="100vw" priority />
        )}
      </div>
      <GroundCut layers={layers} products={links} animate title={`${application.name}, from the top down. The copper layers are what we supply.`} />

      {application.body.trim() !== "" ? (
        <div className="container-page grid gap-6 pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16 lg:pt-28">
          <p className="t-h3 max-w-[20ch]">Why the layers are there</p>
          <div className="min-w-0 max-w-[68ch] text-lg">
            <Markdown topHeading={2}>{application.body}</Markdown>
          </div>
        </div>
      ) : null}

      <section aria-labelledby="products-used-heading" className="sec">
        <div className="container-page">
          <h2 id="products-used-heading" className="t-h2">
            Products used
          </h2>
          {lead.length > 0 ? (
            <ul className="mt-10 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
              {lead.map((product) => (
                <li key={product.slug} className="min-w-0">
                  <ProductCard product={product} grades={roles.get(product.slug)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-lg text-mute">
              Products for this application are being added. Request a quote and we will recommend the right ones.
            </p>
          )}
          {rest.length > 0 ? (
            <div className="mt-14 border-t border-rule pt-7">
              <h3 className="t-h4">Also used, depending on the design</h3>
              <ul className="mt-4 flex flex-wrap gap-x-7 gap-y-3">
                {rest.map((product) => (
                  <li key={product.slug}>
                    <Link href={`/products/${product.categorySlug}/${product.slug}`} className="link-site">
                      {product.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      <QuoteCta
        heading="Planning a project like this?"
        text="Tell us the location, quantities and ground conditions. We recommend the right products and send a quotation."
      />
    </>
  );
}
