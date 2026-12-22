import type { Metadata } from "next";
import { cache } from "react";
import { JsonLd } from "@/components/site/JsonLd";
import { ApplicationExplorer, type ExplorerItem } from "@/components/site/home/ApplicationExplorer";
import { CertificationsStrip } from "@/components/site/home/CertificationsStrip";
import { ClosingCta } from "@/components/site/home/ClosingCta";
import { GradeSection } from "@/components/site/home/GradeSection";
import { Hero } from "@/components/site/home/Hero";
import { Ordering } from "@/components/site/home/Ordering";
import { Presence } from "@/components/site/home/Presence";
import { ProductLines } from "@/components/site/home/ProductLines";
import { ProjectsStrip } from "@/components/site/home/ProjectsStrip";
import { SectionHead } from "@/components/site/home/SectionHead";
import { APPLICATION_BUILD_UPS, layerProducts } from "@/lib/build-ups";
import {
  getApplications,
  getCategories,
  getCertifications,
  getProduct,
  getProductOptions,
  getProjects,
  getSiteSettings,
} from "@/lib/content/queries";
import { APPLICATION_FOOTAGE } from "@/lib/footage";
import { applicationPlaceholder } from "@/lib/media";
import { metaDescription, organizationJsonLd, pageMetadata } from "@/lib/seo";
import { publicMediaUrl } from "@/lib/storage";

export const revalidate = 3600;

const FALLBACK_TAGLINE = "Geosynthetic solutions for India and the UAE";

/** The product whose grades the home page lets a visitor try. */
const GRADE_PRODUCT = "pp-biaxial-geogrid";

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
  const gradeCategory = options.find((option) => option.slug === GRADE_PRODUCT)?.category.slug;
  const gradeProduct = gradeCategory ? await getProduct(gradeCategory, GRADE_PRODUCT) : null;

  const productCounts: Record<string, number> = {};
  for (const option of options) productCounts[option.category.slug] = (productCounts[option.category.slug] ?? 0) + 1;

  const explorer: ExplorerItem[] = applications.map((application) => ({
    slug: application.slug,
    name: application.name,
    summary: application.summary,
    photo: publicMediaUrl(application.imagePath),
    footage: APPLICATION_FOOTAGE[application.slug] ?? null,
    placeholder: applicationPlaceholder(application.slug),
    layers: APPLICATION_BUILD_UPS[application.slug] ?? [],
  }));

  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <Hero title={settings.heroTitle} text={settings.heroText} products={products} />
      <ProductLines categories={categories} productCounts={productCounts} />
      {explorer.length > 0 ? (
        <section aria-labelledby="applications-heading" className="sec pt-0 sm:pt-0 lg:pt-0">
          <div className="container-page">
            <SectionHead
              id="applications-heading"
              title="What you see, and what holds it up."
              lead="Pick a job. Above the line is the site; below it is a typical build-up with our layers in copper."
            />
            <div className="mt-10 lg:mt-16">
              <ApplicationExplorer items={explorer} products={products} />
            </div>
          </div>
        </section>
      ) : null}
      <GradeSection product={gradeProduct} href={products[GRADE_PRODUCT]?.href ?? "/products"} />
      <Ordering />
      <CertificationsStrip certifications={certifications} />
      <ProjectsStrip projects={projects} />
      <Presence settings={settings} />
      <ClosingCta whatsapp={settings.indiaWhatsapp} />
    </>
  );
}
