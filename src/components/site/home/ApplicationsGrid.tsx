import Link from "next/link";
import type { Application } from "@/lib/content/types";
import { APPLICATION_BUILD_UPS } from "@/lib/build-ups";
import { applicationPlaceholder, mediaOr } from "@/lib/media";
import { CoverImage } from "../CoverImage";
import { CrossSection, type LayerProduct } from "../CrossSection";
import { SectionHead } from "./SectionHead";

type Props = {
  applications: Application[];
  products: Record<string, LayerProduct>;
};

/**
 * Applications as tiles, each with its build-up drawn small (or its picture when it has no
 * build-up or has an uploaded photo), its summary and the products in it.
 */
export function ApplicationsGrid({ applications, products }: Props) {
  if (applications.length === 0) return null;
  return (
    <section aria-labelledby="applications-heading" className="sec bg-tint">
      <div className="container-page">
        <SectionHead
          id="applications-heading"
          title="Where it goes in the ground."
          lead="Typical build-ups, drawn layer by layer, with the products in each."
        >
          <Link href="/applications" className="link-site">
            All applications
          </Link>
        </SectionHead>
        <ul className="mt-10 grid gap-x-6 gap-y-10 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
          {applications.map((application) => {
            const layers = APPLICATION_BUILD_UPS[application.slug];
            const drawn = layers && !application.imagePath;
            const uses = (layers ?? [])
              .map((layer) => (layer.product ? products[layer.product]?.name : undefined))
              .filter((name): name is string => Boolean(name));
            const names = [...new Set(uses)];
            return (
              <li key={application.slug}>
                <article className="group relative flex h-full flex-col gap-3.5 border-t-[1.5px] border-navy pt-4">
                  <h3 className="t-h4 decoration-orange decoration-2 underline-offset-[5px] group-hover:underline">
                    <Link href={`/applications/${application.slug}`} className="after:absolute after:inset-0">
                      {application.name}
                    </Link>
                  </h3>
                  <div className="overflow-hidden border border-rule bg-white">
                    {drawn ? (
                      <CrossSection
                        id={`app-${application.slug}`}
                        layers={layers}
                        products={products}
                        labels={false}
                        title={`${application.name} build-up`}
                      />
                    ) : (
                      <div className="relative aspect-[16/9]">
                        <CoverImage
                          src={mediaOr(application.imagePath, applicationPlaceholder(application.slug))}
                          alt=""
                          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                        />
                      </div>
                    )}
                  </div>
                  <p className="line-clamp-3 text-[15px] leading-relaxed text-mute">{application.summary}</p>
                  {names.length > 0 ? (
                    <p className="text-[13.5px] font-semibold text-orange-dark">{names.join(", ")}</p>
                  ) : null}
                </article>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
