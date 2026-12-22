import Link from "next/link";
import type { ProductSummary } from "@/lib/content/types";
import { mediaOr, productPlaceholder } from "@/lib/media";
import { CoverImage } from "./CoverImage";

type Props = {
  product: ProductSummary;
  /** "BX1515 to BX5050", when the listing knows the grades. */
  grades?: string;
  headingLevel?: 2 | 3;
};

/** A product in a listing: photo (or its default render), name, grades and summary. The whole card is one link. */
export function ProductCard({ product, grades, headingLevel = 3 }: Props) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const src = mediaOr(product.coverImage, productPlaceholder(product.slug, product.categorySlug));
  return (
    <article className="group relative">
      <div className="relative aspect-[4/3] overflow-hidden bg-tint">
        <CoverImage src={src} alt="" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
      </div>
      <Heading className="t-h4 mt-4 decoration-copper decoration-2 underline-offset-[5px] group-hover:underline">
        <Link href={`/products/${product.categorySlug}/${product.slug}`} className="after:absolute after:inset-0">
          {product.name}
        </Link>
      </Heading>
      {grades ? <p className="mt-1.5 font-semibold text-copper tabular-nums">{grades}</p> : null}
      <p className="mt-2 line-clamp-3 leading-relaxed text-mute">{product.summary}</p>
    </article>
  );
}
