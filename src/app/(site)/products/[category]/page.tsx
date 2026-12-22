import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Breadcrumb } from "@/components/site/Breadcrumb";
import { CoverImage } from "@/components/site/CoverImage";
import { Film } from "@/components/site/Film";
import { GroundCut } from "@/components/site/GroundCut";
import { SectionHead } from "@/components/site/home/SectionHead";
import { ProductCard } from "@/components/site/ProductCard";
import { QuoteCta } from "@/components/site/QuoteCta";
import { APPLICATION_BUILD_UPS, buildUpsWith, layerProducts } from "@/lib/build-ups";
import { gradeRange } from "@/lib/content/grades";
import { getApplication, getCategories, getCategoryWithProducts, getProduct, getProductOptions } from "@/lib/content/queries";
import { CATEGORY_FOOTAGE } from "@/lib/footage";
import { categoryPlaceholder } from "@/lib/media";
import { metaDescription, pageMetadata } from "@/lib/seo";
import { publicMediaUrl } from "@/lib/storage";

export const revalidate = 3600;
// Categories published after the build are rendered on first visit, then cached.
export const dynamicParams = true;

type Props = { params: Promise<{ category: string }> };

// Called by both generateMetadata and the page; cache() makes it one query per request.
const loadCategory = cache(getCategoryWithProducts);

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((category) => ({ category: category.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category: slug } = await params;
  const category = await loadCategory(slug);
  if (!category) return {};
  return pageMetadata({
    title: category.name,
    description: metaDescription(category.intro),
    path: `/products/${category.slug}`,
    image: publicMediaUrl(category.imagePath),
  });
}

export default async function CategoryPage({ params }: Props) {
  const { category: slug } = await params;
  const category = await loadCategory(slug);
  if (!category) notFound();

  const [options, details] = await Promise.all([
    getProductOptions(),
    // The listing shows each product's grades, which live with its specification.
    Promise.all(category.products.map((product) => getProduct(category.slug, product.slug))),
  ]);
  const links = layerProducts(options);
  const footage = CATEGORY_FOOTAGE[category.slug];
  const photo = publicMediaUrl(category.imagePath);
  const [example] = buildUpsWith(category.products.map((product) => product.slug));
  const exampleName = example ? (await getApplication(example))?.name : undefined;

  return (
    <>
      <div className="grid lg:grid-cols-2">
        <div className="container-page flex flex-col gap-7 pb-12 pt-7 sm:pt-10 lg:mr-0 lg:max-w-[42rem] lg:justify-between lg:pb-16 lg:pr-14">
          <Breadcrumb
            items={[{ label: "Home", href: "/" }, { label: "Products", href: "/products" }, { label: category.name }]}
          />
          <div className="flex flex-col items-start gap-7">
            <h1 className="t-h1">{category.name}</h1>
            <p className="t-lead">{category.intro}</p>
            <div data-hero-cta="" className="flex flex-wrap gap-3">
              <Link href={`/quote?category=${encodeURIComponent(category.slug)}`} className="btn-site btn-site-primary">
                Request a quote
              </Link>
              <Link href="#range" className="btn-site btn-site-outline">
                See the range
              </Link>
            </div>
          </div>
        </div>
        <div className="relative h-72 bg-tint sm:h-[26rem] lg:h-auto lg:min-h-[36rem]">
          {photo || !footage ? (
            <CoverImage src={photo ?? categoryPlaceholder(category.slug)} alt="" sizes="(min-width: 1024px) 50vw, 100vw" priority />
          ) : (
            <Film footage={footage} sizes="(min-width: 1024px) 50vw, 100vw" priority />
          )}
        </div>
      </div>

      <section id="range" aria-labelledby="range-heading" className="sec">
        <div className="container-page">
          <h2 id="range-heading" className="t-h2">
            The {category.name.toLowerCase()} range.
          </h2>
          {category.products.length > 0 ? (
            <ul className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:mt-14 lg:grid-cols-3">
              {category.products.map((product, index) => (
                <li key={product.slug}>
                  <ProductCard product={product} grades={gradeRange(details[index]?.specGrid.models)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-8 max-w-[60ch] text-lg text-mute">
              Products in this range are being added. Request a quote and we will recommend the right one for your project.
            </p>
          )}
        </div>
      </section>

      {example && exampleName ? (
        <section aria-labelledby="place-heading">
          <div className="container-page pb-10">
            <SectionHead id="place-heading" title="Where it sits." lead={`A typical build-up for ${exampleName.toLowerCase()}, from the top down.`}>
              <Link href={`/applications/${example}`} className="link-site">
                See {exampleName.toLowerCase()}
              </Link>
            </SectionHead>
          </div>
          <GroundCut layers={APPLICATION_BUILD_UPS[example]} products={links} title={`${exampleName}, from the top down`} />
        </section>
      ) : null}

      <QuoteCta
        heading={`Need ${category.name.toLowerCase()} for a project?`}
        text="Tell us about the project and we will recommend products and send a quotation."
        href={`/quote?category=${encodeURIComponent(category.slug)}`}
      />
    </>
  );
}
