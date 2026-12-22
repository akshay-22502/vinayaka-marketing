import Link from "next/link";
import type { Category } from "@/lib/content/types";
import { CATEGORY_FOOTAGE } from "@/lib/footage";
import { categoryPlaceholder, mediaOr } from "@/lib/media";
import { CoverImage } from "../CoverImage";
import { SectionHead } from "./SectionHead";

type Props = {
  categories: Category[];
  /** Published products in each line, by category slug. */
  productCounts: Record<string, number>;
  /** "home" adds its own section heading; "page" sits under the Products page's heading. */
  heading?: "home" | "page";
};

// Two rows that mirror each other: wide then narrow, narrow then wide.
const SPANS = ["lg:col-span-7", "lg:col-span-5", "lg:col-span-5", "lg:col-span-7"];

/** The product lines as large pictures of the material in place, each one a link. */
export function ProductLines({ categories, productCounts, heading = "home" }: Props) {
  if (categories.length === 0) return null;
  const Name = heading === "home" ? "h3" : "h2";
  const list = (
    <ul className="grid gap-x-5 gap-y-10 lg:grid-cols-12 lg:gap-y-14">
      {categories.map((category, index) => {
        const count = productCounts[category.slug] ?? 0;
        const footage = CATEGORY_FOOTAGE[category.slug];
        const src = mediaOr(category.imagePath, footage?.image ?? categoryPlaceholder(category.slug));
        return (
          <li key={category.slug} className={categories.length === 4 ? SPANS[index] : "lg:col-span-6"}>
            <article data-testid="category-tile" className="group relative">
              <div className="relative h-64 overflow-hidden bg-tint sm:h-96 lg:h-[27rem]">
                <CoverImage src={src} alt="" sizes="(min-width: 1024px) 55vw, 100vw" />
              </div>
              <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-8">
                <Name className="t-h3 decoration-copper decoration-[3px] underline-offset-[7px] group-hover:underline">
                  <Link href={`/products/${category.slug}`} className="after:absolute after:inset-0">
                    {category.name}
                  </Link>
                </Name>
                {count > 0 ? (
                  <p className="font-semibold text-navy tabular-nums sm:self-center">
                    {count} {count === 1 ? "product" : "products"}
                  </p>
                ) : null}
                <p className="line-clamp-3 max-w-[60ch] leading-relaxed text-mute sm:col-span-2">{category.intro}</p>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
  if (heading === "page") return <div className="container-page">{list}</div>;
  return (
    <section id="product-lines" aria-labelledby="product-lines-heading" className="sec">
      <div className="container-page">
        <SectionHead
          id="product-lines-heading"
          title={categories.length === 4 ? "Four materials do the work." : "What we supply."}
          lead="Each line comes in a range of grades, with every property, unit and test method in one table."
        />
        <div className="mt-12 lg:mt-16">{list}</div>
      </div>
    </section>
  );
}
