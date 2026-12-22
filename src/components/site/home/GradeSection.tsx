import Link from "next/link";
import type { Product } from "@/lib/content/types";
import { GradeButtons, GradeProvider, GradeQuoteLink, RollLabel } from "../GradePicker";

/** One product with its real grades to try: the way every product page works. */
export function GradeSection({ product, href }: { product: Product | null; href: string }) {
  if (!product || product.specGrid.models.length === 0) return null;
  return (
    <section aria-labelledby="grade-heading" className="sec bg-tint">
      <GradeProvider slug={product.slug} name={product.name} grid={product.specGrid}>
        <div className="container-page grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-20">
          <div className="flex flex-col gap-7">
            <h2 id="grade-heading" className="t-h2">
              Ask for the exact grade.
            </h2>
            <p className="t-lead">
              Your consultant specifies a strength, not a brand name. Pick the grade, check its values, and send that one for a quote.
            </p>
            <GradeButtons />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
              <GradeQuoteLink />
              <Link href={href} className="link-site">
                Full {product.name} table
              </Link>
            </div>
          </div>
          <RollLabel />
        </div>
      </GradeProvider>
    </section>
  );
}
