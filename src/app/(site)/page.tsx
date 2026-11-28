import type { Metadata } from "next";
import { cache } from "react";
import { JsonLd } from "@/components/site/JsonLd";
import { ApplicationsGrid } from "@/components/site/home/ApplicationsGrid";
import { CertificationsStrip } from "@/components/site/home/CertificationsStrip";
import { ClosingCta } from "@/components/site/home/ClosingCta";
import { Hero } from "@/components/site/home/Hero";
import { Ordering } from "@/components/site/home/Ordering";
import { Presence } from "@/components/site/home/Presence";
import { ProductLines } from "@/components/site/home/ProductLines";
import { ProjectsStrip } from "@/components/site/home/ProjectsStrip";
import { SpecProof } from "@/components/site/home/SpecProof";
import { HOME_BUILD_UP, layerProducts } from "@/lib/build-ups";
import {
  getApplications,
  getCategories,
  getCertifications,
  getProduct,
  getProductOptions,
  getProjects,
  getSiteSettings,
} from "@/lib/content/queries";
import type { Product } from "@/lib/content/types";
import { metaDescription, organizationJsonLd, pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

const FALLBACK_TAGLINE = "Geosynthetic solutions for India and the UAE";

/** The product whose specification table the home page shows. */
const SPEC_PROOF_PRODUCT = "polyester-biaxial-geogrid";

// Called by both generateMetadata and the page; cache() makes it one query per request.
const loadSettings = cache(getSiteSettings);

export async function generateMetadata(): Promise<Metadata> {
  const settings = await loadSettings();
  const tagline = settings.tagline.trim() || FALLBACK_TAGLINE;
  return pageMetadata({
    title: { absolute: `TerraTechBharat | ${tagline}` },
    description: metaDescription(settings.heroText) ?? metaDescription(tagline),
    path: "/",
  });
}

/** "12 grades, PX3030 to PX20050" from a product's spec models. */
function gradeNote(product: Product | null): string | undefined {
  const models = product?.specGrid.models ?? [];
  if (models.length === 0) return undefined;
  if (models.length === 1) return `Grade ${models[0]}`;
  return `${models.length} grades, ${models[0]} to ${models.at(-1)}`;
}

export default async function HomePage() {
  const [settings, categories, applications, certifications, projects, options] = await Promise.all([
    loadSettings(),
    getCategories(),
    getApplications(),
    getCertifications(),
    getProjects(),
    getProductOptions(),
  ]);

  const products = layerProducts(options);
  const categoryOf = (slug: string) => options.find((option) => option.slug === slug)?.category.slug;
  const fetchProduct = (slug: string) => {
    const category = categoryOf(slug);
    return category ? getProduct(category, slug) : Promise.resolve(null);
  };

  // Our layers in the hero drawing, and the product for the spec section.
  const heroSlugs = [...new Set(HOME_BUILD_UP.flatMap((layer) => (layer.product ? [layer.product] : [])))];
  const fetched = await Promise.all([...heroSlugs, SPEC_PROOF_PRODUCT].map((slug) => fetchProduct(slug)));
  const notes: Record<string, string> = {};
  heroSlugs.forEach((slug, index) => {
    const note = gradeNote(fetched[index]);
    if (note) notes[slug] = note;
  });
  const specProduct = fetched.at(-1) ?? null;

  const productCounts: Record<string, number> = {};
  for (const option of options) productCounts[option.category.slug] = (productCounts[option.category.slug] ?? 0) + 1;

  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <Hero
        title={settings.heroTitle}
        text={settings.heroText}
        products={products}
        notes={notes}
        counts={{ products: options.length, lines: categories.length }}
      />
      <ProductLines categories={categories} productCounts={productCounts} />
      <ApplicationsGrid applications={applications} products={products} />
      <SpecProof product={specProduct} href={products[SPEC_PROOF_PRODUCT]?.href ?? "/products"} />
      <Ordering />
      <CertificationsStrip certifications={certifications} />
      <ProjectsStrip projects={projects} />
      <Presence settings={settings} />
      <ClosingCta whatsapp={settings.indiaWhatsapp} />
    </>
  );
}
