import Link from "next/link";
import type { Category } from "@/lib/content/types";
import { categoryPlaceholder, mediaOr } from "@/lib/media";
import { CoverImage } from "../CoverImage";
import { SectionHead } from "./SectionHead";

type Props = {
  categories: Category[];
  /** Published products in each line, by category slug. */
  productCounts: Record<string, number>;
};

/** The product lines in a ruled two-column list: name, product count, intro and picture. Each row is one link. */
export function ProductLines({ categories, productCounts }: Props) {
  if (categories.length === 0) return null;
  return (
    <section id="product-lines" aria-labelledby="product-lines-heading" className="sec">
      <div className="container-page">
        <SectionHead
          id="product-lines-heading"
          title={categories.length === 4 ? "Four product lines." : "Our product lines."}
          lead="Each line comes in a range of grades, listed with properties, units and test methods in one table."
        />
        <ul className="mt-10 grid border-t-[1.5px] border-navy sm:mt-12 lg:grid-cols-2">
          {categories.map((category) => {
            const count = productCounts[category.slug] ?? 0;
            return (
              <li
                key={category.slug}
                className="border-b border-rule lg:odd:border-r lg:odd:pr-9 lg:even:pl-9"
              >
                <article
                  data-testid="category-tile"
                  className="group relative grid grid-cols-[minmax(0,1fr)_110px] items-center gap-4 py-6 sm:grid-cols-[minmax(0,1fr)_200px] sm:gap-7 sm:py-9"
                >
                  <div className="flex flex-col gap-2.5">
                    <h3 className="t-h3 decoration-orange decoration-2 underline-offset-[6px] group-hover:underline">
                      <Link href={`/products/${category.slug}`} className="after:absolute after:inset-0">
                        {category.name}
                      </Link>
                    </h3>
                    {count > 0 ? (
                      <p className="text-sm font-semibold text-navy tabular-nums">
                        {count} {count === 1 ? "product" : "products"}
                      </p>
                    ) : null}
                    <p className="line-clamp-3 text-[15.5px] leading-relaxed text-mute">{category.intro}</p>
                  </div>
                  <div className="relative aspect-[4/3] overflow-hidden bg-tint">
                    <CoverImage
                      src={mediaOr(category.imagePath, categoryPlaceholder(category.slug))}
                      alt=""
                      sizes="(min-width: 640px) 200px, 110px"
                      className="motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.04]"
                    />
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
