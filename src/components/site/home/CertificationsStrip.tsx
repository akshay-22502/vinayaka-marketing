import Link from "next/link";
import type { Certification } from "@/lib/content/types";
import { SectionHeading } from "../SectionHeading";
import { revealProps } from "@/lib/reveal";

/** Certifications held. Rendered only when there are published entries. */
export function CertificationsStrip({ certifications }: { certifications: Certification[] }) {
  if (certifications.length === 0) return null;
  return (
    <section aria-labelledby="certifications-heading" className="sec bg-tint">
      <div className="container-page">
        <div {...revealProps()}>
          <SectionHeading id="certifications-heading" title="Certifications" />
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {certifications.map((certification, index) => (
            <li key={certification.id} {...revealProps(index)} className="border-t-[1.5px] border-navy pt-4">
              <p className="font-semibold text-navy">{certification.name}</p>
              {certification.issuer ? <p className="mt-1 text-sm text-slate-600">{certification.issuer}</p> : null}
            </li>
          ))}
        </ul>
        <p className="mt-6">
          <Link href="/certifications" className="link-site">
            All certifications
          </Link>
        </p>
      </div>
    </section>
  );
}
