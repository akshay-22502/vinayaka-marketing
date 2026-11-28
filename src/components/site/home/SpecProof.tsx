import Link from "next/link";
import type { Product } from "@/lib/content/types";
import { SpecTable } from "../SpecTable";
import { SectionHead } from "./SectionHead";

/** One real specification table from the catalogue, to show how every product is specified. */
export function SpecProof({ product, href }: { product: Product | null; href: string }) {
  if (!product || product.specGrid.rows.length === 0) return null;
  return (
    <section aria-labelledby="spec-heading" className="sec">
      <div className="container-page">
        <SectionHead
          id="spec-heading"
          title="Specs your consultant can check."
          lead="Every value names its unit and test method. Here is one of our tables."
        >
          <Link href={href} className="link-site">
            Open the {product.name} page
          </Link>
        </SectionHead>
        <div className="mt-10 sm:mt-12">
          <SpecTable grid={product.specGrid} caption={`${product.name} specifications`} />
        </div>
      </div>
    </section>
  );
}
