import { PageHead } from "@/components/site/PageHead";
import { ProductLines } from "@/components/site/home/ProductLines";
import { QuoteCta } from "@/components/site/QuoteCta";
import { getCategories, getProductOptions } from "@/lib/content/queries";
import { BROCHURE_HREF } from "@/lib/nav";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "Products",
  description:
    "Geogrids, geomembranes, geotextiles and geocells with full specification tables, for projects in India and the UAE.",
  path: "/products",
});

export default async function ProductsPage() {
  const [categories, options] = await Promise.all([getCategories(), getProductOptions()]);
  const counts: Record<string, number> = {};
  for (const option of options) counts[option.category.slug] = (counts[option.category.slug] ?? 0) + 1;

  return (
    <>
      <PageHead title="Products" lead="Choose a product line to see its range, its grades and the full specification table.">
        <a href={BROCHURE_HREF} target="_blank" rel="noopener noreferrer" className="link-site">
          Company brochure (PDF)
        </a>
      </PageHead>
      {categories.length > 0 ? (
        <ProductLines categories={categories} productCounts={counts} heading="page" />
      ) : (
        <p className="container-page text-mute">Our product catalogue is being prepared. Please check back soon.</p>
      )}
      <div className="mt-20 lg:mt-28">
        <QuoteCta
          heading="Not sure which product you need?"
          text="Tell us about the project and we will recommend the right products."
        />
      </div>
    </>
  );
}
